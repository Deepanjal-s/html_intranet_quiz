# Creating quizzes from the question bank and Supabase schema

This document describes the repository implementation. See [question bank](QUESTION_BANK.md) for question fields and [student submissions](STUDENT_QUIZ_SUBMISSION.md) for attempt storage.

## Teacher workflow

`create.html` and `js/create.js` support creating and editing quizzes after teacher authentication. The page loads the teacher's questions, provides filters and selection controls, and collects a title, duration, access code, randomization settings, and optional offline OTP settings.

Two modes use different persistence models:

| Mode | Question source | Save operation |
| --- | --- | --- |
| Regular | Live bank records linked through `quiz_questions` | Browser inserts/updates quiz, then replaces/inserts links |
| Choice: two or three papers | Ordered snapshots of selected bank records per paper | Transactional `save_choice_quiz` RPC |

## Regular quiz behavior

1. Select at least one bank question.
2. Set how many questions each student should see. Blank means all selected questions; a supplied count must be an integer from 1 to the selected count.
3. Enter a title and access code. The browser checks whether the code is already used; the database unique constraint is the final enforcement.
4. Save the quiz settings and create one link per selected question.
5. Return to the dashboard on success.

When editing, the browser updates quiz metadata, deletes old links, and inserts the replacement links. These are separate requests, so a failed link write can leave a partial update. Questions are not copied: the student reads the linked bank records at attempt time. The junction table stores no explicit order.

The UI writes the question-randomization checkbox to both `is_random` and `randomize_questions`. Students also randomize a question pool when the selected pool exceeds `question_count`, then take the requested count. MCQ option randomization is controlled separately by `randomize_options`. `rounds` is stored as metadata; the student flow limits questions using `question_count`.

Offline mode generates start/submit OTPs and enables the corresponding student gates. It still requires Supabase connectivity to load and upload; it is not a complete disconnected delivery system.

For older databases, the browser retries some schema errors without offline and randomization fields. This compatibility path can omit requested settings and is not equivalent to applying the schema updates.

## Supabase schema

Reference definitions from `supabase_schema.sql` and `supabase_choice_quizzes.sql`; use the source SQL files for full policies and RPC bodies.

```sql
create table public.quizzes (
  id uuid default uuid_generate_v4() primary key,
  teacher_id uuid references public.profiles(id) on delete cascade not null,
  title text not null,
  rounds integer default 1 not null,
  question_count integer not null,
  duration_minutes integer not null,
  is_random boolean default false not null,
  randomize_questions boolean default false not null,
  randomize_options boolean default true not null,
  access_code varchar(10) unique not null,
  offline_mode boolean default false,
  start_otp text,
  submit_otp text,
  created_at timestamptz default timezone('utc'::text, now()) not null
);

create table public.quiz_questions (
  id uuid default uuid_generate_v4() primary key,
  quiz_id uuid references public.quizzes(id) on delete cascade not null,
  question_bank_id uuid references public.question_bank(id) on delete cascade not null
);

alter table public.quizzes add column if not exists choice_set_count integer
  check (choice_set_count in (2, 3));

create table if not exists public.choice_papers (
  quiz_id uuid primary key references public.quizzes on delete cascade,
  papers jsonb not null,
  start_otp text,
  submit_otp text,
  released_at timestamptz
);
```

`choice_set_count = NULL` identifies regular quizzes; 2 or 3 identifies choice quizzes. `papers` is a JSON array of paper arrays, each containing complete bank-question snapshots excluding `teacher_id`, including IDs, options, and model answers. OTPs for choice quizzes are stored in `choice_papers`.

There is no unique `(quiz_id, question_bank_id)` constraint on regular links. Deleting a quiz cascades to links, regular results/responses, choice papers, and their dependent attempts.

## Choice quiz save contract

```javascript
await supabase.rpc('save_choice_quiz', {
  p_quiz: null, // Existing quiz UUID when editing
  p_settings: {
    title: 'Practice quiz', access_code: 'PRACTICE', duration_minutes: 30,
    randomize_options: true, offline_mode: false,
    start_otp: null, submit_otp: null
  },
  p_papers: [[questionId1, questionId2], [questionId3]]
});
```

The RPC requires an authenticated teacher, two or three nonempty papers, a duration of 1–180 minutes, and distinct supported question IDs within each paper owned by that teacher. The same question can appear in different papers. EXCEL is currently outside the SQL allowlist.

It preserves selection order in JSON, sets `question_count` to the largest paper size, and saves quiz metadata and snapshots in one database operation. Students receive all questions from their assigned paper rather than the regular count-limited pool.

Editing is rejected once there is a choice attempt, a regular result, or a release timestamp. Conversion of an eligible existing regular quiz removes its junction links. Choice quiz teacher controls use `choice_teacher_action(p_quiz, p_action, p_payload)` for `papers`, `load`, `close`, `open`, `release`, `mark`, and `vote`.

## Access policies

RLS is enabled on quizzes and links. Teacher management checks quiz ownership. The quiz SELECT policy named `Anon can look up quizzes by access_code` actually uses `USING (true)` without a role or code restriction. Public link SELECT is also unrestricted. Dashboard teacher filters are application filters, not a confidentiality boundary enforced by these SELECT policies.

Choice tables have direct access revoked from `public`, `anon`, and `authenticated`. Security-definer RPCs enforce ownership for teacher operations; `save_choice_quiz` and `choice_teacher_action` are executable by authenticated users only.

## Source files

- [Creation UI](../create.html), [creation logic](../js/create.js)
- [Student question selection](../js/quiz.js)
- [Base schema](../supabase_schema.sql), [choice schema and RPCs](../supabase_choice_quizzes.sql)
