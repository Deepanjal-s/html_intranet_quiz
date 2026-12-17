# Deployment specifics: teachers, DB Config and what was removed

## Teachers: Supabase Auth + DB Config PIN

Teacher pages (`dashboard`, `questions`, `create`, `reports`, `admin`) keep Supabase Auth (email/password or Google). The **DB Config** button in the header asks for a PIN and looks up the school's Supabase URL and publishable key at the intranet nameserver (`fetchSupabaseConfig`, `POST /api/config/get`). The choice is stored in localStorage (`SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_CONFIG_PIN`, `SUPABASE_CONFIG_NAME`). `config.js` only falls back to its built-in defaults when nothing has been chosen; it no longer overwrites the teacher's choice on every load.

Students never see DB Config: the SSO finds their school from the school PIN they type at sign-in.

The nameserver lookup gives up after 3 seconds. A free-tier nameserver that is asleep can take longer to answer; press Fetch again.

## Database access by role

- Teachers read and change only their own quizzes, questions, results and responses (RLS on `auth.uid()` = quiz owner). They can update marks; they cannot insert result or response rows (every response row is created by the server at submit time).
- Students have no Supabase access at all. They cannot read `question_bank`, `quizzes` (OTPs) or `quiz_questions`, cannot insert into `student_results` / `student_responses`, and cannot call `choice_student_action` / `choice_student_identity`.
- Admins keep `admin_quiz_records` / `admin_teacher_records` (`quiz_admin` in app metadata).

## Removed

- `verifyStudentCredentials` and its roster search (`class_7_2026_27`, `hostel_9_class_2026_27`, direct reads of `students`), and the browser call to `choice_student_identity`.
- Storing the student's phone, name or admission number in session/local storage.
- Browser-side OTP checks, scoring and result inserts for regular quizzes.

## Not changed yet (known gaps)

- File attachments for practical questions are still uploaded by the browser to the `quiz-attachments` storage bucket with the anon key (storage policies from `supabase_schema.sql`). Moving uploads behind the SSO is a later step.
- `supabase_schema.sql` and `supabase_choice_quizzes.sql` still contain the old student policies and RPC grants. A database set up with LevelUp SSO must also run the backend's migration 005 after them (005 revokes and replaces those parts).
