-- Four tags per question: Subject / Chapter / Topic / Subtopic.
-- For a LevelUp database set up from supabase_schema.sql before the four tags (teacher-only schools).
-- Schools on the student sign-in (SSO) server get the same columns from its migration 012 (running both is harmless).
-- Safe to run twice. Paste into the Supabase SQL Editor and run.
-- The subject stays in syllabus_tag. Old rows and old CSV imports leave the new columns empty (null).
begin;

alter table public.question_bank add column if not exists chapter text;
alter table public.question_bank add column if not exists topic text;
alter table public.question_bank add column if not exists subtopic text;

commit;

notify pgrst, 'reload schema';
