# Existing deployment specifics and login fallbacks

This companion to [the generic login flow](STUDENT_LOGIN_INTEGRATION.md) records deployment-specific configuration, roster mappings, and compatibility behavior already present in the repository. It does not introduce any implementation changes. The live database has not been queried for this documentation.

## Deployment connection and configuration lookup

The configured project URL in `config.js` is:

```text
https://kvwjpzowmqhwlehrbxwx.supabase.co
```

`config.js` also contains `DEFAULT_SUPABASE_ANON_KEY`, the public browser key for this project. Refer to that file for the key. When the defaults are set, the file synchronizes them to local storage and exposes `window.SUPABASE_URL` and `window.SUPABASE_ANON_KEY`.

`js/auth.js` creates `window.supabaseClient` using the bundled Supabase library:

```js
window.supabaseClient = window.supabase.createClient(url, key);
```

The connection helpers are:

| Existing helper | Purpose |
| --- | --- |
| `initSupabaseFromStorage()` | Reads connection settings and initializes the client; removes API path suffixes from the URL. |
| `ensureSupabaseClient()` | Returns the existing client or waits for configuration initialization. |
| `fetchSupabaseConfig(pin)` | Retrieves connection settings through the existing nameserver configuration service. |

The nameserver request, response fields, configuration storage keys, and shared-project connection flow are documented in [the generic connection guide](STUDENT_LOGIN_INTEGRATION.md#fetching-supabase-configuration).

## Roster search and database details

The definition of `public.choice_student_identity(p_admission text, p_phone text)` is in `supabase_choice_quizzes.sql`. It returns a JSONB student identity and runs as a security-definer function with an empty search path.

It searches existing roster tables in this order, skipping tables that do not exist:

| Roster table | Admission column | Phone column |
| --- | --- | --- |
| `public.class_7_2026_27` | `admission_number` | `phone_number` |
| `public.hostel_9_class_2026_27` | `ADMIN` | `PH-1` |
| `public.students` | `admission_number` | `phone_number` |

Admission comparison trims whitespace and ignores case. Phone comparison removes non-digits and compares the last ten digits. The function rejects empty admission or digitless phone input. A successful match returns:

```json
{
  "admission_number": "<matched admission number>",
  "name": "<matched student name>",
  "grade_or_class": "<matched class>"
}
```

Names are read from `name`, `student_name`, or `STUDENT NAME`, with `Student` as the fallback. Class is read from `grade_or_class` or `CLASS`, with an empty-string fallback. Invalid credentials raise `Admission number or phone number is incorrect.` with SQLSTATE `42501`.

These details describe the SQL checked into this repository; the live database was not queried for this document. As both apps already share the project, this is a reference to the existing function, not an instruction to create another database or student directory.

## Existing legacy fallback

If the RPC is unavailable specifically with `PGRST202` or `42883`, `verifyStudentCredentials` falls back to reading `hostel_9_class_2026_27`, then `students`, with `select('*')`. This fallback does not search `class_7_2026_27`.

The fallback supports these admission aliases: `ADMIN`, `admin`, `admission_number`, `admission_no`, and `roll_no`. Phone matching reads `PH-1`, `ph-1`, `PH_1`, `phone_number`, `phone`, or `mobile`. Admission matching ignores case; phone matching accepts an exact string match, equal digits, or equal last ten digits when both normalized values have at least ten digits.

It reports mismatched phone or missing admission separately. If the tables cannot supply accessible records, the helper returns its existing schema/setup error. The SQL file also revokes public/anonymous SELECT access on the hostel roster and `students` when present, so direct fallback reads may be unavailable. The RPC is the primary existing verification path.

## Additional identity and session compatibility

The RPC name is `public.choice_student_identity(p_admission text, p_phone text)`; its SQL definition is in `supabase_choice_quizzes.sql`. The function is executable by `anon` and `authenticated` according to that file.

`verifyStudentCredentials` appends the submitted, trimmed phone as `phone_number` to the RPC identity. The RPC does not return an ID; `setStudentSession` stores `id: null` unless an ID was supplied by another path.

`setStudentSession` accepts name aliases `name`, `student_name`, and `full_name`; admission aliases `admission_number` and `admission_no`; phone aliases `phone_number`, `phone`, and `mobile`; and class aliases `grade_or_class` and `class`. The normalized session includes both `name`/`student_name` and `admission_number`/`admission_no`.

Besides `studentSession`, it writes `studentName` and `studentAdmissionNo` in both session storage and local storage. `clearStudentSession` removes these three keys from both stores. `getStudentSession` reads session storage first, then local storage, and accepts a parsed object with either admission alias. These helpers do not check expiry.

## Page-specific behavior

`login.html` and `js/login.js` provide the student form; admission input is uppercased in the UI. After successful verification and session storage, login redirects to `index.html` or the supplied redirect parameter. `index.html` also verifies credentials when there is no stored student session.

Teacher login is separate, using Supabase Auth email/password or Google OAuth. Quiz OTP behavior is separate from student phone matching.
