# Question bank functionality and Supabase schema

This document describes the checked-in implementation, not a verified live Supabase database. Related documents: [quiz creation](QUIZ_CREATION.md) and [student attempts and submissions](STUDENT_QUIZ_SUBMISSION.md).

## Entry points and ownership

Teachers manage questions in `questions.html`, implemented by `js/questions.js`. The page requires a teacher session and fetches `question_bank` records filtered by `teacher_id = user.id`, newest first. Teacher identities are Supabase Auth users with corresponding `public.profiles` rows.

## Functional flow

1. View the bank and filter by syllabus tag and normalized question type.
2. Add a question manually: choose a type, enter a syllabus tag and question text, then provide four options and a correct option for MCQ or a model answer for other types.
3. Alternatively, import a CSV file or paste CSV text. PapaParse reads headers case-insensitively after trimming; pasted Markdown code fences are removed.
4. The browser inserts records with the signed-in teacher's ID, reloads the bank, and updates the filters.
5. Delete a question after confirmation. The delete query includes both the question ID and teacher ID. There is no question-edit flow in this page.

Supported normalization includes MCQ, FIB, Short Answer, CODE, HTML, CSS, JavaScript, Java, Block Coding, and EXCEL. Aliases include JS → JavaScript, CodeStudio → HTML, and XLSX/TABLE → EXCEL. Unknown CSV types become MCQ. These are application conventions: the database has no type enumeration/check constraint.

### CSV contract

| Input header | Stored field | Behavior |
| --- | --- | --- |
| `type` | `type` | Defaults to MCQ; aliases normalized |
| `question` or `question_text` | `question_text` | Required |
| `option1` … `option4` | `option_a` … `option_d` | Empty strings when omitted |
| `correct_option` | `correct_option` | Required; MCQ must be A, B, C, or D |
| `subject` or `syllabus_tag` | `syllabus_tag` | Defaults to General |

Rows without question text or a correct answer are filtered out before validation. CSV validation checks MCQ answer letters but does not enforce four nonempty MCQ options; manual entry does enforce all four options. Imports insert new rows rather than updating or deduplicating existing questions.

```csv
type,question,option1,option2,option3,option4,correct_option,subject
MCQ,What is 2 + 2?,3,4,5,6,B,Mathematics
FIB,The capital of France is _____.,,,,,Paris,Geography
```

## Supabase schema

The following definition is reproduced from `supabase_schema.sql` for reference, not as a separate migration to run over existing tables.

```sql
create extension if not exists "uuid-ossp";

create table public.profiles (
  id uuid references auth.users on delete cascade primary key,
  email text not null,
  full_name text,
  created_at timestamptz default timezone('utc'::text, now()) not null
);

create table public.question_bank (
  id uuid default uuid_generate_v4() primary key,
  teacher_id uuid references public.profiles(id) on delete cascade not null,
  type text not null default 'MCQ',
  syllabus_tag text not null,
  question_text text not null,
  option_a text,
  option_b text,
  option_c text,
  option_d text,
  correct_option text not null,
  created_at timestamptz default timezone('utc'::text, now()) not null
);
```

`correct_option` contains an MCQ letter or a model answer for other types. Only the primary key is indexed explicitly by this table definition; there is no explicit teacher/tag index or question uniqueness constraint.

## RLS and downstream use

RLS is enabled. The teacher `FOR ALL` policy uses `auth.uid() = teacher_id`. Profiles similarly use `auth.uid() = id`.

The base schema permits all users to select all question-bank rows. `supabase_choice_quizzes.sql` replaces that public SELECT policy with:

```sql
create policy "Public read access to question bank"
on public.question_bank for select
using (exists (
  select 1 from public.quiz_questions link
  where link.question_bank_id = question_bank.id
));
```

Together with the teacher policy, this allows teachers to read their own bank and public users to read questions linked to regular quizzes. It still exposes those questions' `correct_option` values; it does not restrict reads to a supplied access code.

Regular quizzes link through `quiz_questions.question_bank_id`. Deleting a question cascades to these links and to linked `student_responses` rows. Existing JSON response snapshots in `student_results` are not foreign-key-linked and remain intact. Choice quizzes copy question records into private `choice_papers.papers` JSONB, so later bank deletion does not remove the snapshot.

Choice paper creation currently accepts the code/text types listed in its SQL allowlist but excludes EXCEL, even though the question bank supports it.

## Source files

- [Question UI](../questions.html), [question logic](../js/questions.js)
- [Base schema and policies](../supabase_schema.sql)
- [Choice snapshot creation and revised public policy](../supabase_choice_quizzes.sql)
