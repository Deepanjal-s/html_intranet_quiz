# Student quiz attempts, response submission, and Supabase schema

This document describes the checked-in application and SQL, without asserting that a connected database has these migrations applied. See [question bank](QUESTION_BANK.md) and [quiz creation](QUIZ_CREATION.md).

## Identity and joining

Student login uses admission number and phone number, rather than a Supabase Auth student account. `js/auth.js` first calls `choice_student_identity(p_admission, p_phone)`. The security-definer RPC searches available rosters in order: `class_7_2026_27`, `hostel_9_class_2026_27`, then `students`. Admission comparison trims and ignores case; phone comparison strips nondigits and compares the last ten digits. The hostel roster uses `ADMIN`, `PH-1`, `STUDENT NAME`, and `CLASS` columns.

The frontend retains a student session, including credentials used for choice RPC calls, in session/local storage. The auth helper also contains a legacy direct-table verification fallback. The choice migration revokes anonymous SELECT on `students` and the hostel roster, so deployments using that migration should use the RPC path.

A quiz access code leads to `quiz.html`; `js/quiz.js` looks up `quizzes` case-insensitively. Choice quizzes require a student session. Regular quizzes derive the name from URL/session/local storage and the admission number from browser storage.

## Regular quiz attempt

1. Check `student_results` for an existing submission matching quiz ID and case-insensitive student name. This is a browser check, with no database uniqueness constraint enforcing one attempt.
2. Fetch `quiz_questions` joined with `question_bank(*)`.
3. Order questions by sections, apply configured/pool randomization, and limit to `question_count`. Option shuffling keeps the original MCQ answer-letter mapping.
4. In offline mode, verify the start OTP in the browser before revealing the quiz and starting the timer. Otherwise start immediately.
5. Render the input/editor appropriate to the question type. Answers persist locally; attachment metadata is retained in session storage. Supported practical interfaces include code, HTML, spreadsheet, and block coding tools.
6. Save the current answer on submission. Timer expiry also triggers submission. Offline mode requires a submit OTP and provides upload retry controls.

The regular timer starts from the configured duration when loaded; it is not a persisted server deadline. Local answer recovery does not provide authoritative timing or enforce one attempt.

### Scoring and writes

The browser awards one point per answer accepted by `isAnswerCorrect`. MCQs compare the first uppercase answer letter. Other automatically checked answers are trimmed, lowercased, stripped of selected punctuation, and whitespace-normalized. HTML, EXCEL, and Block Coding return false for automatic scoring and retain their answers for teacher review.

The submission flow:

1. Build a response snapshot for every displayed question, including blanks.
2. Insert `student_results` with score, total, optional admission number, and the JSON snapshot; require the returned database UUID.
3. Save a local response-snapshot backup keyed by result ID and latest quiz/name, retaining up to 150 entries.
4. Insert one `student_responses` row per snapshot item, linked to the result UUID. Marks and AI reasoning start as null.
5. Cache review data and navigate to `result.html`.

The result insert and response inserts are separate operations. A response-table insert failure is logged and does not stop completion; the result JSON snapshot is the fallback. Older-schema retries omit missing admission/snapshot fields. If both snapshot storage and response rows are unavailable, the full answers may exist only in browser storage. A result write followed by a later failure/retry is not protected by an idempotency key.

### Supabase regular result schema

These reference definitions combine the base tables with the later admission-number addition from `supabase_schema.sql`.

```sql
create table public.student_results (
  id uuid default uuid_generate_v4() primary key,
  quiz_id uuid references public.quizzes(id) on delete cascade not null,
  student_name text not null,
  score integer not null,
  total_questions integer not null,
  response_snapshot jsonb not null default '[]'::jsonb,
  completed_at timestamptz default timezone('utc'::text, now()) not null
);
alter table public.student_results add column if not exists admission_number text;

create table public.student_responses (
  id uuid default uuid_generate_v4() primary key,
  quiz_id uuid references public.quizzes(id) on delete cascade not null,
  student_result_id uuid references public.student_results(id) on delete cascade,
  student_name text not null,
  question_text text not null,
  question_bank_id uuid references public.question_bank(id) on delete cascade,
  student_answer text not null,
  question_type text not null default 'MCQ',
  marks_assigned integer,
  ai_reasoning text,
  created_at timestamptz default timezone('utc'::text, now()) not null
);
```

Snapshot item shape:

```json
{
  "quiz_id": "quiz-uuid",
  "question_bank_id": "question-uuid",
  "question_text": "What is 2 + 2?",
  "student_answer": "B",
  "attachments": [],
  "question_type": "MCQ",
  "question_order": 1
}
```

`question_order` and `attachments` are in the JSON snapshot, not columns in the checked-in `student_responses` table. The per-response insert does not send them. Attachments use the `quiz-attachments` storage bucket; the base SQL supplies object policies but does not create the bucket.

## Choice quiz attempt and submission

Choice quizzes use `choice_student_action(p_action, p_admission, p_phone, p_payload)`. Credentials are checked inside the RPC on every call. They do not write regular `student_results` or `student_responses`.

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

## Identity schema and setup caveat

The base SQL defines the following standard roster:

```sql
create table if not exists public.students (
  id uuid default uuid_generate_v4() primary key,
  admission_number text not null unique,
  phone_number text not null,
  name text not null,
  email text,
  grade_or_class text,
  created_at timestamptz default timezone('utc'::text, now()) not null
);
create index if not exists idx_students_admission_phone
  on public.students (admission_number, phone_number);
```

The same base file later attempts to create `public.students` as a view over `hostel_9_class_2026_27`, after creating it as a table. These are alternative roster models and cannot both occupy the same relation name. The hostel table is assumed to exist; its DDL is not included. `class_7_2026_27` is referenced by the identity RPC but likewise has no table definition in these schema files. Resolve the roster choice before treating the base SQL as an executable fresh-install script.

## RLS and data-access boundaries

- Regular results allow public INSERT and SELECT. Teachers can UPDATE results for their own quizzes.
- Regular responses allow public INSERT; the authenticated `FOR ALL` policy permits all authenticated users to manage response rows, without teacher ownership scoping.
- Regular scores, OTP validation, and duplicate-attempt checks are browser-controlled. The public question read path includes model answers. These are current implementation limits, not server-enforced assessment guarantees.
- Choice tables and aggregate views have direct access revoked from public/anonymous/authenticated roles. RLS is enabled on choice tables. Student RPCs are granted to anon and authenticated roles; teacher RPCs require authentication and verify quiz ownership.
- Storage policies allow public INSERT, SELECT, and UPDATE in `quiz-attachments`; no DELETE policy is supplied in the base file.

## Source files

- [Student authentication/session helpers](../js/auth.js), [login](../js/login.js)
- [Quiz UI and submission logic](../js/quiz.js), [choice review helpers](../js/choice-quizzes.js)
- [Result UI logic](../js/result.js), [history page](../student-history.html)
- [Base schema](../supabase_schema.sql), [choice schema, RPCs, and grade views](../supabase_choice_quizzes.sql)
