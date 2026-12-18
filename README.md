# 📚 Intranet Quiz Platform

A lightweight, browser-based quiz platform for classrooms. Built with vanilla HTML, CSS, and JavaScript, with [Supabase](https://supabase.com) as the backend. Supports both **Online** and **Offline (OTP-secured)** quiz modes, designed to run entirely over a local network — no internet required during a quiz.

---

## ✨ Features

### 👩‍🏫 Teacher Portal
- **Create & Edit Quizzes** — Set title, number of rounds, duration, active question count, and randomization settings.
- **Sectioned Question Delivery** — Student quizzes are always presented in MCQ, FIB, then Short Answer order. Teachers can optionally randomize question order within each section.
- **MCQ Option Randomization** — Multiple-choice options are randomized per student by default, while scoring still uses the original correct answer key.
- **Question Bank** — Add MCQ and fill-in-the-blank questions, tagged by syllabus topic.
- **Online Mode** — Share an access code; students join and submit results instantly to the database.
- **Offline (OTP) Mode** — Two-OTP system for anti-cheating in intranet/exam environments:
  - **Start OTP** — Given to students before the quiz begins (after Wi-Fi is turned off).
  - **Submit OTP** — Given after the quiz to authorize uploading results (when Wi-Fi is turned back on).
- **Quiz Settings Modal** — View access code and OTPs for any created quiz directly from the dashboard.
- **Analytics** — See per-student scores and average performance for each quiz.

### 👨‍🎓 Student Portal
- Join a quiz using a **Full Name** and **Access Code**.
- Navigate questions with Previous / Next buttons.
- Answer sectioned quizzes in the order **MCQ → FIB → Short Answer**. If enabled by the teacher, questions inside each section and MCQ options may appear in a personalized randomized order.
- In offline mode:
  - Answers are stored **locally in the browser** during the quiz.
  - A **Submit OTP** is required to upload results, preventing early or unauthorized submission.
- Results are locked after submission — no editing allowed.

---

## 🗂️ Project Structure

```
html_intranet_quiz/
├── index.html          # Student join page
├── quiz.html           # Student quiz-taking page
├── dashboard.html      # Teacher quiz dashboard
├── create.html         # Teacher quiz creation & editing
├── questions.html      # Teacher question bank management
├── login.html          # Teacher authentication page
├── config.js           # Supabase URL and Anon Key
├── css/
│   └── style.css       # Global styles
├── js/
│   ├── auth.js         # Supabase auth helper (shared)
│   ├── quiz.js         # Student quiz logic (OTP, timer, submission)
│   ├── dashboard.js    # Teacher dashboard (quiz list, analytics, settings)
│   ├── create.js       # Quiz creation & editing logic
│   └── ...
└── supabase_schema.sql # Full database schema with RLS policies
```

---

## 🚀 Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (for running the local server)
- A [Supabase](https://supabase.com) project

### 1. Clone the repository
```bash
git clone https://github.com/LokeshRagishetty/html_intranet_quiz.git
cd html_intranet_quiz
```

### 2. Set up Supabase
1. Create a new project on [supabase.com](https://supabase.com).
2. Go to **SQL Editor** and run the full contents of `supabase_schema.sql` to create all tables and RLS policies.
3. Go to **Project Settings → API** and copy your **Project URL** and **anon public key**.

### 3. Configure the app
Edit `config.js` and fill in your credentials:
```js
window.SUPABASE_URL = "https://your-project-id.supabase.co";
window.SUPABASE_ANON_KEY = "your-anon-public-key";
```

### Admin access

Run these steps in the Supabase project used by your LevelUp site.

#### Install or update admin access

For a new database, run [supabase_schema.sql](supabase_schema.sql) first. In **SQL Editor ? New query**, paste and run the entire [supabase_admin_access.sql](supabase_admin_access.sql) script. For an existing database, run only the admin script. You can rerun it to add the Teachers table support while keeping existing admin grants.

The install script returns no rows on success. This optional check should show both function names.

```sql
select
  to_regprocedure('public.admin_quiz_records(uuid,uuid,integer)') as quiz_records,
  to_regprocedure('public.admin_teacher_records(uuid,integer)') as teacher_records;
```

#### Grant admin access

In **Authentication ? Users**, create an email/password account or choose an existing account. Copy its **User UID**, replace `NEW_ADMIN_USER_UID` below, and run the query. Confirm that it returns the intended email.

```sql
update auth.users
set raw_app_meta_data =
  coalesce(raw_app_meta_data, '{}'::jsonb) || '{"quiz_admin": true}'::jsonb
where id = 'NEW_ADMIN_USER_UID'::uuid
returning id, email;
```

Admins may also use **Continue with Google** if the Google provider is enabled and their Google Auth account has the admin grant. In Supabase **Authentication ? URL Configuration**, add the exact admin page address (for example, `https://levelup.technikh.com/admin.html`) to **Redirect URLs**.

#### List current admins

```sql
select id, email
from auth.users
where raw_app_meta_data -> 'quiz_admin' = 'true'::jsonb
order by email;
```

#### Remove an old admin

If you are replacing the only admin, grant the new account access and test its login first. Use the list query above to identify the old account. Replace `OLD_ADMIN_USER_UID` with that account?s ID.

```sql
update auth.users
set raw_app_meta_data = raw_app_meta_data - 'quiz_admin'
where id = 'OLD_ADMIN_USER_UID'::uuid
  and raw_app_meta_data -> 'quiz_admin' = 'true'::jsonb
returning id, email;
```

Confirm the result shows the old admin?s email. If zero rows are returned, check the UID against the current admin list. This removes admin access immediately and keeps the user account.

Open the shield button on the sign-in page to use **Admin login**. Choose **Teachers** to browse quizzes by teacher or **All quizzes** to review submissions across teachers.

### 4. Student sign-in (SSO)
Students sign in with school PIN + admission number + phone through the school SSO ([STUDENT_LOGIN_INTEGRATION.md](STUDENT_LOGIN_INTEGRATION.md)). The school's Supabase needs the Ledger (`public.students`) and the SSO backend's migrations, including `005_levelup_quiz.sql`, run **after** the SQL files above. Teachers keep Supabase Auth and pick the school with **DB Config** (PIN).

### 5. Run locally
1. Start the SSO backend (`expressjs_api_erp_supabase`, `npm run dev`, port 3001) with `LEVELUP_RPC=levelup_student_action` and `http://localhost:5600` in `ALLOWED_ORIGINS`.
2. For HTML questions, serve HTML Studio on port 5500 (its `quiz-embed.html` answers only LevelUp origins).
3. Serve this folder on port 5600:
```bash
python3 -m http.server 5600
```
Then open [http://localhost:5600](http://localhost:5600). `config.js` points to the local SSO and HTML Studio when the page runs on localhost.

---

## 🔐 Offline OTP Mode — How It Works

This mode is designed for exam environments where internet access should be blocked during the quiz.

| Step | Who | Action |
|------|-----|--------|
| 1 | Teacher | Creates a quiz with **Offline Mode** enabled. OTPs are auto-generated. |
| 2 | Teacher | Views the **Start OTP** and **Submit OTP** from the dashboard Settings modal. |
| 3 | Student | Opens the app, enters name + access code, clicks **Start Quiz** (Wi-Fi still ON). |
| 4 | Teacher | Turns off the Wi-Fi/router. Writes the **Start OTP** on the board. |
| 5 | Student | Enters the Start OTP → quiz begins. Answers are saved locally. |
| 6 | Teacher | After quiz ends, turns Wi-Fi back on. Writes the **Submit OTP** on the board. |
| 7 | Student | Enters the Submit OTP → results are uploaded to Supabase. |

---

## 🎲 Quiz Randomization & Question Count

Teachers can select a larger pool of questions and set **Questions to Ask** to use only a subset. Leaving the field blank uses all selected questions.

During the student attempt:
- Questions are grouped as **MCQ**, then **FIB**, then **Short Answer**.
- When **Randomize Questions** is enabled, questions are shuffled only inside their own section.
- When **Randomize MCQ Options** is enabled, choices are shuffled per student by default.
- Scoring remains stable because shuffled options keep their original answer keys internally.

For existing Supabase projects, rerun the migration helpers in `supabase_schema.sql` so the `randomize_questions` and `randomize_options` columns are available.

## Student Choice quizzes

Run [supabase_choice_quizzes.sql](supabase_choice_quizzes.sql) in the Supabase SQL editor for the app database. It adds the choice quiz tables and moves student roster verification into a database function.

In **Create Quiz**, choose **Student choice** with two or three papers. Assign at least one question to each paper. Students sign in with their admission number and phone number and receive one paper. Filled answers count automatically. Students can uncheck individual answers or skip the entire paper.

The highest answer score counts. For the automatic offline grade, submitted code must match the stored solution after trimming surrounding whitespace. Peer review awards a point when an answer gets more thumbs up than thumbs down. For each answer, a teacher mark takes priority over peer and automatic marks.

Teachers open and close quizzes in **Review & Bonus**. While a quiz is open, each student gets the full quiz duration from when they start, plus 90 seconds to upload, including in OTP mode. Closing blocks new starts and submissions. After submitting, students can immediately view and vote on anonymous answers already submitted by classmates. Students who missed the exam can enter its access code under **Submissions** after the teacher closes the quiz. Each like adds one bonus point and each dislike subtracts one. The student lobby shows the counts and net bonus for each quiz.

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | HTML5, Vanilla CSS, Vanilla JavaScript |
| Icons | [Lucide Icons](https://lucide.dev/) |
| Backend / Database | [Supabase](https://supabase.com) (PostgreSQL + RLS) |
| Auth | Supabase Auth (Email/Password for teachers) |
| Local Server | `npx serve` |

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).
