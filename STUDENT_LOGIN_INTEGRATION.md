# Student login: the school SSO

Students sign in to LevelUp through the one TechNikh student sign-in service (SSO), the same one Slide Studio and HTML Studio use. The SSO backend is [`expressjs_api_erp_supabase`](https://github.com/Pragament/expressjs_api_erp_supabase); LevelUp's database part is its migration `sql/005_levelup_quiz.sql`.

Teachers do **not** use this: they keep Supabase Auth and the DB Config PIN (see [STUDENT_LOGIN_SPECIFICS.md](STUDENT_LOGIN_SPECIFICS.md)).

## What the student types

On `login.html` (Student tab) or in the lobby (`index.html`):

1. **School PIN**: the PIN the school gives out. The app looks it up in the PIN service once per device and keeps the answer (the school's public address) with no expiry. The field is masked; the PIN is remembered on the device (`levelup-school-pin` in localStorage) to pre-fill next time.
2. **Admission number**.
3. **Registered phone number**: checked by the SSO against the Ledger's `public.students` (`phone_e164`). It is never stored in the browser.

With the SSO on for LevelUp, the browser sends these to `POST {SSO}/api/auth/login` as `{admission, phone, pin, school}` (`js/studentSso.js`). The SSO sets an HttpOnly session cookie. The browser never sees a token, the student UUID or the phone again.

## When the SSO is off (the default)

The SSO is on only if the PIN record's config JSON holds `"sso": true` (every app) or `"sso": {"levelup": true}` (LevelUp). Missing means off. If the SSO is on but down, LevelUp shows an error; it does not switch to direct sign-in.

- The student uses the same form, but LevelUp signs in directly to the school's own Supabase with its public key. The database still checks the details, limits wrong tries and ends sessions.
- The session belongs to this browser tab (`sessionStorage`). A new tab, or another app, needs its own sign-in.
- Actions, results and history work the same way through `window.levelupAction`.
- "Share with parent" is hidden, because parent links are opened by the SSO. "Stop sharing" stays for older links.
- A changed setting reaches a device that already saved the PIN only when the school gives out a new PIN. Teachers connect again with it in DB Config.

## Session flow

- `js/auth.js` loads `js/studentSso.js` (a copy of the backend's `client/student-sso.js`, app id `levelup`) and asks the SSO who is signed in on every page load and again when the window gets focus. A student who signed in on Slide Studio or HTML Studio is already signed in here; a sign-out in another app is noticed on focus.
- The signed-in student (name, admission number, class/section from the `profile` action) lives in memory only (`window.getStudentSession()`). Nothing about the student is kept in browser storage; keys from older builds (`studentSession`, `studentName`, `studentAdmissionNo`) are deleted on load.
- **Sign out** (header button or "Switch Account") calls `POST {SSO}/api/auth/logout`, which signs the student out of every connected app.

## Every student read and write

All student data goes through `window.levelupAction(action, payload)` → `POST {SSO}/api/apps/levelup/action` → `student_sso_private.levelup_student_action(school, student, action, payload)`. The school and student come from the session, never from the payload.

| Action | Payload | Returns |
| --- | --- | --- |
| `profile` | — | name, admission number, class, section |
| `open` | `access_code` | quiz id, title, mode (regular/choice), duration, rounds, whether OTPs are needed, whether already submitted. No answers, no OTP values. |
| `start` | `quiz_id`, `otp?` | questions without `correct_option`, server deadline and server time (regular and choice) |
| `submit` | `quiz_id`, `answers`, `otp?`, `attachments?` | score (regular), marks; repeating it returns the saved result |
| `history` | — | the student's regular results and choice grades |
| `review`, `vote` | `quiz_id` / `answer_id`, `vote` | choice-quiz peer review |

Rule errors (wrong OTP, deadline passed, unknown code) come back as HTTP 400 `QUIZ_RULE` with a message for the student. A signed-out or inactive student gets 401.

## Configuration

`config.js` sets one value for the SSO: `window.LEVELUP_SSO_URL` (`http://localhost:3001` on localhost, `https://sso.dev.technikh.com` on `*.dev.technikh.com`, `https://sso.technikh.com` otherwise), and `window.LEVELUP_HTMLSTUDIO_ORIGIN` for the HTML question editor. The SSO must list LevelUp's origin in `ALLOWED_ORIGINS` (`https://levelup.technikh.com` is a default; add `http://localhost:5600` for local work) and have `LEVELUP_RPC=levelup_student_action`.

## Source locations

- `js/studentSso.js`: SSO client (copy; keep in step with the backend's `client/student-sso.js`).
- `js/auth.js`: session restore, sign-in, sign-out, `levelupAction`, header.
- `js/login.js`, `login.html`, `index.html`: sign-in forms.
- `js/quiz.js`, `js/result.js`, `js/choice-quizzes.js`, `student-history.html`: quiz, result and history through `levelupAction`.
