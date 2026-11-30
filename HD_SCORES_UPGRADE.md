# HD SCORES — Upgrade, Cleanup and Deployment Guide

This document records the current state of the in-place upgrade to **HD SCORES**. No new project, duplicate authentication, duplicate navigation, role rewrite or architecture change was introduced.

## 1. Current feature set

- Every visible product name is **HD SCORES** in the login/auth pages, browser title, header, footer, loading screen and generated exports.
- The existing login page has a **Forgot password** flow and a reset page inside the same auth card. Tokens are unique, single-use, time-limited (30 minutes), stored only as SHA-256 hashes, and passwords are re-hashed with the existing `scrypt` helper.
- Email delivery is configured through SMTP environment variables. Responses never disclose whether an email is registered.
- **Disable Question Copying** is now a **per-test** option on the Create/Edit Test page only. When enabled, it applies only to that test's question list during a student attempt. Other tests, pages, inputs, navigation and exam controls are unchanged.

The former system-wide copy restriction and administrator capability have been removed. Roles remain only `teacher` and `student`.

## 2. Cleanup of the previous implementation

The following belonged exclusively to the earlier global copy-restriction feature and were removed:

| Removed | Reason |
|---|---|
| `backend/models/SystemSettings.js` | Stored the global copy-restriction setting. |
| `backend/api/settings.js` | Public read/admin write API for that setting. |
| `backend/scripts/set-admin.js` and both `set-admin` npm scripts | Granted the admin capability used only by that settings API. |
| `isAdmin` in `backend/models/User.js`, `backend/lib/auth.js` and `backend/api/auth.js` | Exposed/carried the removed capability. |
| `/api/settings` mount in `backend/server.js` | Route for the removed API. |
| Global copy effect and settings polling in `frontend/src/main.jsx` | Applied the old body-wide restriction. |
| Administrator panel in `frontend/src/TeacherProfile.jsx` | UI for the removed global setting. |
| `body.copy-restricted`, `.tp-admin-*`, `.tp-switch*` CSS | Styling for the removed global setting. |

Existing MongoDB user documents were not deleted or rewritten; any old `isAdmin` value is now ignored. No test, attempt, score, monitoring or reset-token data was removed.

## 3. New files

No new source file was required for the per-test question-copying rule. The existing files were extended where the test form, test storage and student attempt already lived.

## 4. Modified files

| File | Change |
|---|---|
| `backend/models/Test.js` | Added optional `disableQuestionCopying` boolean, default `false`. |
| `backend/api/tests.js` | Sanitises and saves the boolean on create/update; student test responses include it through the normal test object. |
| `frontend/src/CreateTest.jsx` | Added the **Disable Question Copying** toggle and included the value in new/edited test drafts. |
| `frontend/src/main.jsx` | Preserves the value when opening an existing test for editing; old global copy code removed. |
| `frontend/src/TakeExam.jsx` | Scopes copy/context-menu/selection blocking to the question list only when this test has the flag enabled. |
| `frontend/src/styles.css` | Added a scoped rule for the disabled question list; old global/admin copy CSS removed. |
| `frontend/src/TeacherProfile.jsx` | Reverted to the original school/classes profile settings only. |
| `backend/server.js`, `backend/api/auth.js`, `backend/lib/auth.js`, `backend/models/User.js`, both `package.json` files | Removed the old admin/settings capability. |
| `CODE.md`, `frontend/public/dev-view.html`, `frontend/dist/dev-view.html`, `frontend/dist/index.html` | Regenerated with the existing scripts and `npm run build`; not hand-edited. |

Unrelated auth, forgot-password, SMTP, leaderboard, export, monitoring, profile, scoring and dashboard code was left intact.

## 5. Environment variables

MongoDB has exactly one configuration source: `MONGO_URL` in `backend/.env`. There is no separate `MONGO_PASSWORD` variable and no URI-building helper. The working Atlas database user is `smarttest`; the template below keeps `YOUR_ATLAS_PASSWORD` as a placeholder, which must never be copied into source code, logs or git.

```env
PORT=3000
MONGO_URL=mongodb+srv://smarttest:YOUR_ATLAS_PASSWORD@cluster0.lo3yzxk.mongodb.net/exam-system?retryWrites=true&w=majority
SESSION_SECRET=<long-random-production-secret>
```

The backend loads this file with an explicit path (`path.join(__dirname, ".env")`) and connects with `mongoose.connect(process.env.MONGO_URL)`. The SRV host has no port. The development launcher still starts the Express API on `3001` and Vite on `3000`; those ports are never part of `MONGO_URL`. Keep `backend/.env` out of git; `backend/.env.example` is the safe template.

Password reset email configuration in `backend/.env`:

```env
APP_BASE_URL=https://scores.example.edu
SMTP_HOST=smtp.example.edu
SMTP_PORT=587
SMTP_USER=<smtp-username>
SMTP_PASS=<smtp-password>
SMTP_FROM=HD SCORES <no-reply@example.edu>
```

`APP_BASE_URL` sets the public reset-link host. If empty, the request host is used. `SMTP_PORT=465` uses implicit TLS; `587` uses STARTTLS. Without `SMTP_HOST` and `SMTP_FROM`, forgot-password emails cannot be delivered.

## 6. Database updates

No destructive migration is required.

1. **`tests`**: new optional `disableQuestionCopying` boolean, default `false`. Existing tests keep their current behaviour because the field is absent or false.
2. No new global settings collection and no new admin field are used. Old `systemsettings` documents, if any, are simply unused and can be left untouched.

## 7. Forgot Password test steps

1. Open the login page and click **Forgot password?**
2. Submit `abc`; confirm **Enter a valid email address.**
3. Submit a registered address; confirm the generic message **If the email is registered, a password reset link has been sent.**
4. Confirm an **HD SCORES** reset email arrives with a one-time link.
5. Submit an unknown address; confirm the identical generic message and no email.
6. Open the link; confirm **Reset link verified**.
7. Reject a weak password and a mismatched confirmation.
8. Set a password of at least 8 characters with upper case, lower case and a number; confirm success.
9. Confirm the old password fails and the new password logs in.
10. Reopen the same link; confirm it is expired/used. Request a new link and confirm a different token.
11. Send six requests in one hour from the same address/client; confirm the sixth is rate limited.

## 8. Disable Question Copying test steps

### Create/Edit Test

1. Open **Create test** or **Edit** an existing test.
2. In **Anti-Cheating Settings**, toggle **Disable Question Copying** and save/publish.
3. Reopen the test; confirm the toggle is still ON.
4. Create or edit a second test with the toggle OFF; confirm the two tests store different values.

### Student examination

1. Sign in as a student and open a published test with the flag ON.
2. Confirm question text cannot be selected, copied with Ctrl+C, or opened with the right-click menu.
3. Confirm radio answers, timer, submit/cancel buttons and page navigation still work.
4. Confirm copying still works outside the question list on that same page.
5. Open a published test with the flag OFF; confirm question text can be selected and copied normally.
6. Confirm no restriction appears on any other page, including dashboards, leaderboard, monitoring and profile.

**Caveat:** this is a UI deterrent, not a security boundary. Screenshots and browser developer tools can still expose content. Do not describe it as making copying impossible.

## 9. Verification already performed

- A Git checkpoint branch `audit/hdscore-preserve` was created at `HEAD` before the audit; no live port (`3000`/`3001`) was stopped or rebound.
- All 58 tracked source files in `HEAD` are still present. The only new working-tree source file is the safe `backend/.env.example`; no module, model, page, component or collection was deleted.
- Route declarations are byte-for-byte identical to `HEAD` in `server.js`, `api/auth.js`, `api/tests.js`, `api/results.js` and `api/monitoring.js` (4 + 7 + 13 + 4 + 2 mounts respectively). The committed baseline has no separate administrator role/API; administrative management is the teacher workspace.
- API regression on an isolated temporary database (`3037`/`3025`): 41 checks passed, 0 failed. Covered existing teacher/student login, signup, password-reset token, profile save, test create/edit/publish/delete, per-test copy flag, hidden correct answers, submission and grading, score history, results overview and CSV export, monitoring session/heartbeat/incident, teacher/student permissions and logout.
- File-upload regression on another isolated database (`3013`): all 8 checks passed for TXT, DOCX, XLSX, PDF, JSON, many-question TXT, invalid extension rejection and student denial.
- Browser UI regression on the same temporary stack: teacher sections (My tests, Create test, Leaderboard, Monitoring, My school & classes) and student sections (Available tests, My scores) all opened. A locked exam showed the `no-question-copy` container with `user-select: none`; answer review showed the saved result.
- MongoDB configuration was checked without printing its value: only `backend/.env` and `backend/.env.example` exist, `MONGO_URL` is present with user `smarttest`, host `cluster0.lo3yzxk.mongodb.net`, database `exam-system`, no port, no template placeholder, and no separate `MONGO_PASSWORD` variable.
- The earlier `bad auth` was resolved by the user updating the Atlas credentials in the local `.env`. A direct `mongoose.connect(process.env.MONGO_URL)` now returns `connected`.
- The backend was started on a temporary port `3040` only: `/api/health` returned `{"ok":true,"mongo":"connected"}` and stdout printed `MongoDB connected`. Port `3040` was cleared afterwards; live ports `3000` and `3001` were not touched. No URI or credential value is printed in source, logs, docs or git.
- `npm run build` passes, and `CODE.md`, `frontend/public/dev-view.html`, `frontend/dist/dev-view.html` and `frontend/dist/index.html` were regenerated after the final source/doc state rather than hand-edited.

## 10. Deployment

Development:

```bash
npm run dev
```

Production:

```bash
npm install
npm --prefix backend install
npm run build
npm start
```

`npm start` serves `frontend/dist` and the API from Express. Keep MongoDB running, set a strong `SESSION_SECRET`, and configure SMTP before advertising Forgot Password.

## 11. Security notes

- The per-test flag is validated on the backend; a crafted student request cannot enable it.
- Reset tokens are random 32-byte values; only their SHA-256 hashes are stored.
- A successful reset consumes the token atomically and invalidates the user's other active links.
- Forgot Password uses a generic response and is rate-limited by a hash of email plus client address.
- Password hashes are never returned by any API.
