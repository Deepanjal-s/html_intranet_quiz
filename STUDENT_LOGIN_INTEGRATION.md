# Supabase connection and student login flow

Both apps connect to the same Supabase project and use existing student records. This document summarizes the generic structure of the working login. It describes existing behavior without adding tables, endpoints, or authentication features. Deployment details, roster-specific mappings, and fallbacks are documented in [Student login specifics](STUDENT_LOGIN_SPECIFICS.md).

## Connection structure

The app loads the Supabase browser library and public connection configuration, then creates a client with the project URL and public anon key. `config.js` supplies the configuration; `js/auth.js` initializes `window.supabaseClient`.

### Fetching Supabase configuration

The existing `fetchSupabaseConfig(pin)` helper in `js/auth.js` retrieves the connection configuration from:

```text
https://expressjs-api-intranet-nameserver.onrender.com/api/config/get
```

It sends a POST request with `Content-Type: application/json` and this body:

```json
{ "uuid": "", "pin": "<PIN>" }
```

The code reads `success`, `config`, and `name` from the response. The connection values are read from `config.url` and `config.anonKey` (with supported aliases handled by the existing helper). It stores the resulting configuration in local storage:

| Storage key | Value |
| --- | --- |
| `SUPABASE_URL` | Supabase project URL. |
| `SUPABASE_ANON_KEY` | Public browser anon key. |
| `SUPABASE_CONFIG_NAME` | Configuration display name. |
| `SUPABASE_CONFIG_PIN` | Submitted configuration PIN. |

The helper updates `window.SUPABASE_URL` and `window.SUPABASE_ANON_KEY`, then creates `window.supabaseClient` with the fetched URL and key. The PIN selects the Supabase connection configuration; student verification follows after the connection is ready.

`ensureSupabaseClient()` ensures the client is ready before student verification. Both apps point to the same project, so they use the same database function and student data. Browser storage belongs to each app origin, so a shared database does not automatically share browser login state.

## Student record structure

The generic student record is represented by `public.students`:

| Field | Purpose |
| --- | --- |
| `admission_number` | Student admission identifier used for login. |
| `phone_number` | Registered phone number checked with the admission number. |
| `name` | Student display name. |
| `grade_or_class` | Student class information. |

This is the generic field mapping used by the existing flow, not a new table definition or a claim that it is the only roster queried. Actual roster selection and alternate column names are in the companion document.

## Login sequence

1. The student enters an admission number and registered phone number.
2. The app trims the inputs and requires both values.
3. `verifyStudentCredentials(admissionNumber, phoneNumber)` ensures the Supabase client is ready.
4. The app calls the existing database function through Supabase RPC (Remote Procedure Call).
5. The database checks the credentials against existing student records and returns the student identity, or an error.
6. On success, `setStudentSession(student)` saves the identity in browser storage.
7. The app continues to its student page. On failure, it displays the verification error.

The existing RPC call is:

```js
const { data: verifiedStudent, error: verificationError } = await window.supabaseClient.rpc(
  'choice_student_identity', { p_admission: cleanAdm, p_phone: cleanPhone }
);
```

The database function trims and compares admission numbers without case sensitivity. For phone comparison, it removes non-digits and compares the last ten digits. It rejects empty admission or digitless phone input. These are the existing matching rules.

The identity returned on success has this structure:

```json
{
  "admission_number": "<matched admission number>",
  "name": "<student name>",
  "grade_or_class": "<class>"
}
```

The client verification helper adds the submitted phone number to the identity. Its result is `{ success: true, student: ... }` on success or `{ success: false, error: ... }` on failure.

## Session flow

| Existing helper | Role |
| --- | --- |
| `setStudentSession(student)` | Saves the student identity under `studentSession` in session storage and local storage. |
| `getStudentSession()` | Reads the stored student identity for subsequent page use. |
| `clearStudentSession()` | Removes stored student identity when signing out or switching students. |

The stored identity includes admission number, name, phone number, and class. This flow uses browser-stored student identity; it does not create a Supabase Auth JWT. Phone matching does not include SMS OTP verification.

## Existing source locations

- `config.js`: Supabase connection configuration.
- `js/auth.js`: connection, student verification, and session helpers.
- `login.html` and `js/login.js`: login form and verification handling.
- `index.html`: student lobby and stored identity usage.
- `supabase_choice_quizzes.sql`: database identity function.

See [Student login specifics](STUDENT_LOGIN_SPECIFICS.md) for deployment settings, named rosters, legacy reads, aliases, and page-specific behavior.
