# Student quiz attempts, response submission, and Supabase schema

This document describes the checked-in application and SQL, without asserting that a connected database has these migrations applied. See [question bank](QUESTION_BANK.md) and [quiz creation](QUIZ_CREATION.md).

## Identity and joining

Students sign in through the school SSO with school PIN, admission number and phone ([STUDENT_LOGIN_INTEGRATION.md](../STUDENT_LOGIN_INTEGRATION.md)). The SSO session identifies the Ledger student (`public.students.id`) in one school; the browser keeps no credentials. Every student call goes to `student_sso_private.levelup_student_action` through the SSO (`window.levelupAction`).

The lobby calls `open` with the access code to check it and to see whether the student already submitted. `quiz.html` requires a signed-in student for regular and choice quizzes (demo codes such as `DEMO` still run locally without sign-in).

## Regular quiz attempt

1. `open` returns the quiz settings without answers or OTP values. If the student already submitted, the quiz page says so.
2. `start` (with the start OTP in offline mode, checked on the server) picks the questions once per student: all linked questions, or a random `question_count` of them when the quiz is a pool or randomized. The chosen question ids and the deadline (now + duration) are stored in the private table `student_sso_private.levelup_attempts`. Starting again (reload, another device) returns the same questions and deadline. Questions come back without `correct_option`.
3. The browser keeps the section grouping and per-student shuffle, renders each question type, keeps drafts locally and counts down to the server deadline.
4. Timer expiry or the last "Next" submits.

### Scoring and writes

`submit` sends question-id → answer (and attachment metadata). On the server, in one transaction:

1. Check the attempt exists, the submit OTP (offline mode) and the deadline with 90 seconds' grace.
2. Score one point per answer accepted by `levelup_is_correct`, a port of `isAnswerCorrect`: MCQs compare the first letter; other automatically checked answers are trimmed, lowercased, stripped of selected punctuation and whitespace-normalized. HTML, EXCEL and Block Coding score 0 and wait for teacher marks.
3. Insert `student_results` (name and admission number from `public.students`, `school_id`, `student_id`, score, total, JSON snapshot) and one `student_responses` row per question.
4. Return the score and per-question marks (with the correct option) for the result page.

`student_results` is unique on `(quiz_id, student_id)`: a second submit returns the saved result and stores nothing. The browser keeps a local copy of the answers until the upload succeeds.

## Choice quiz attempt and submission

Choice quizzes use the same `levelup_student_action` (`start`, `submit`, `review`, `vote`, `history`) with the logic of the older `choice_student_action`, keyed by the session's `student_id` instead of admission + phone sent by the browser. They do not write regular `student_results` or `student_responses`.

- `start`: validate any start OTP, create or resume one attempt per quiz/admission, randomly assign a zero-based paper index, and set a server deadline. Return a one-based paper number, deadline, server time, and questions with `correct_option` removed. Submitted, closed, and expired attempts return corresponding state.
- The browser restores answers/skips locally and uses the returned deadline for its countdown.
- `submit`: send question-ID-to-answer entries, excluding skipped answers. The database validates the attempt, release state, submit OTP where required, and the deadline with a 90-second grace window. It rejects answers longer than 250,000 characters and ignores blank answers.
- The RPC scores and inserts answers, then sets `submitted_at` within the database operation. A repeated submit on an already-submitted attempt returns success without inserting again. Local choice draft keys are cleared after success, and the student is redirected to history.
- `review`, `vote`, and `history`: provide own answers, peer review, reactions, and grades. Peer review opens after the student submits or the teacher closes/releases the quiz. Votes cannot target the voter's own answer.

Choice automatic scoring differs from regular scoring: MCQs compare trimmed uppercase strings; FIB/Short Answer compare lowercase whitespace-normalized strings; other types compare trimmed exact text. These practical answers can subsequently receive teacher marks.

### Supabase choice submission schema

See [quiz creation](QUIZ_CREATION.md) for `quizzes` and `choice_papers`.

```sql
create table if not exists public.choice_attempts (
  id uuid primary key default gen_random_uuid(),
  quiz_id uuid not null references public.choice_papers on delete cascade,
  admission text not null,
  student_name text not null,
  paper integer not null,
  deadline timestamptz,
  submitted_at timestamptz,
  unique (quiz_id, admission)
);

create table if not exists public.choice_answers (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null references public.choice_attempts on delete cascade,
  question_id uuid not null,
  answer text not null,
  offline_mark integer not null check (offline_mark in (0, 1)),
  teacher_mark integer check (teacher_mark in (0, 1)),
  unique (attempt_id, question_id)
);

create table if not exists public.choice_votes (
  answer_id uuid references public.choice_answers on delete cascade,
  voter_admission text not null,
  vote integer not null check (vote in (-1, 1)),
  primary key (answer_id, voter_admission)
);

create table if not exists public.choice_teacher_votes (
  answer_id uuid primary key references public.choice_answers on delete cascade,
  vote integer not null check (vote in (-1, 1))
);
```

`question_id` intentionally has no question-bank foreign key in this schema; question details come from private paper snapshots. `deadline` is nullable to support reopening an unfinished attempt. Admission keys are normalized to lowercase/trimmed strings by the RPC.

`choice_answer_counts` aggregates peer/teacher reactions. `choice_grades` calculates attempted count and binary grades. Each answer uses teacher mark first, then a peer-majority mark if peer votes exist, then automatic `offline_mark`. The attempt grade is the maximum of these effective answer marks, not a sum or percentage. Peer ties produce 0. Bonus is the sum of upvotes minus downvotes, with teacher reactions included. Teacher reactions and teacher marks are separate operations.

## Identity schema

Students are the Ledger's `public.students` (`school_id`, `id`, `admission_number`, `phone_e164`, `name`, `status`, class/section). The quiz repo's own `students` table/view and the `class_7_2026_27` / hostel rosters are not used with SSO; migration 005 does not create them. `student_results`, `student_responses` and `choice_attempts` carry `school_id` and `student_id` (references `public.students(id)`), named so later activities can join on them.

## RLS and data-access boundaries

- Browsers cannot insert into `student_results` or `student_responses`; only `levelup_student_action` writes them.
- Teachers read, mark and delete results and responses of quizzes they own; questions, quizzes and OTPs are readable by their owner only.
- `levelup_student_action` is executable only by the SSO's runtime role (`technikh_sso_runtime`); it rechecks on every call that the student is active in that school.
- Choice tables and views stay closed to browser roles; `choice_student_action` is revoked from public, anon and authenticated.
- Storage policies still allow public INSERT, SELECT and UPDATE in `quiz-attachments` (known gap).

## Source files

- [Student authentication/session helpers](../js/auth.js), [login](../js/login.js)
- [Quiz UI and submission logic](../js/quiz.js), [choice review helpers](../js/choice-quizzes.js)
- [Result UI logic](../js/result.js), [history page](../student-history.html)
- [Base schema](../supabase_schema.sql), [choice schema, RPCs, and grade views](../supabase_choice_quizzes.sql)
- SSO side: `sql/005_levelup_quiz.sql` in [expressjs_api_erp_supabase](https://github.com/Pragament/expressjs_api_erp_supabase)
