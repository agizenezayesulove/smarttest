<<<<<<< HEAD
# 🎓 HD SCORES

A system that helps **teachers create tests**, lets **students take them on a computer, touch screen or phone**, grades them automatically, gives each student their own scores, and gives teachers a **leaderboard of their students' scores**. The sign-in page uses a clean, light-gray SaaS surface with navy and royal-blue accents; the form card is white with soft shadows and lifts gently on hover or keyboard focus. The `HD SCORES` title sits to the left of the card in large navy-to-blue gradient letters, while the card shows `Login form`, `Signup form`, `Forgot password` or `Set a new password` depending on the active step. Every button has a short sliding highlight that works with a mouse, keyboard or finger. Every page also has a black footer with role-based quick links and a list of all system features. On **Create test**, a teacher can require a camera, a microphone, or allow a camera-only device before a student starts; those choices are saved with the test. A separate **Exam Security & Camera Monitoring Settings** panel adds optional AI face monitoring, warnings, incidents and automatic submission rules — it stays off until a teacher turns it on for one test. The teacher **Monitoring** tab is a premium, responsive SaaS dashboard with real-time statistic cards, searchable/filterable student sessions, an incident timeline, test policy rules and a detailed student modal.

**Stack:** React + **Vite** (`frontend/`) + Express + MongoDB/Mongoose (`backend/`).

The frontend was recreated with `npm create vite@latest exam-vite --template react` and moved into `frontend/`. In development, **Vite serves the app on http://localhost:3000** and proxies `/api` to **Express on http://localhost:3001**. For production, `npm run build` creates `frontend/dist`, and Express serves that build on **http://localhost:3000**.

## 📁 Project structure

```
exam-system/
├── backend/
│   ├── .env                    # PORT=3000 (production), MONGO_URL, SESSION_SECRET
│   ├── package.json
│   ├── server.js               # Express API; serves frontend/dist after a build
│   ├── seed.js                 # Demo accounts + sample tests
│   ├── scripts/                # fix-student-code-index.js (one-time migration)
│   ├── lib/                    # auth, upload (multer), parse-test-file, audience
│   │   └── auth.js
│   ├── models/                 # User, Test, Attempt, MonitoringSession, MonitoringIncident
│   └── api/                    # auth, tests, results, monitoring
│       ├── auth.js
│       ├── tests.js
│       ├── results.js
│       └── monitoring.js
└── frontend/
    ├── index.html              # Vite entry (#root)
    ├── vite.config.js          # Port 3000 + /api proxy to 3001
    ├── package.json
    ├── public/
    │   ├── dev-view.html       # Source code + live app
    │   ├── models/             # MediaPipe face detector model (local)
    │   └── mediapipe-wasm/     # MediaPipe wasm runtime (local)
    ├── scripts/
    │   └── dev.js              # Starts API (3001) + Vite (3000)
    └── src/                    # React source
        ├── main.jsx
        ├── api.js
        ├── input.js               # mouse / pen / touch events
        ├── monitoring.js          # teacher's camera rules, shared helpers
        ├── styles.css
        └── ... components (CreateTest, TakeExam, TeacherMonitoring, ...)
```

## 🚀 Start (development)

Run this from the project root (works in the VS Code terminal):

```bat
cd C:\Users\GISHIHE\Desktop\exam-system
npm install --prefix frontend
npm run dev
```

It also works if your terminal is already in `frontend/`:

```bat
cd C:\Users\GISHIHE\Desktop\exam-system\frontend
npm install
npm run dev
```

Both start the same two processes:

| Process | URL | Job |
|---|---|---|
| Vite | `http://localhost:3000` | React app and live reload |
| Express API | `http://localhost:3001` | `/api/...` (Vite forwards requests here) |

Open **http://localhost:3000**. Press **Ctrl+C** to stop.

> If port 3001 is already in use, `dev.js` reuses that API. Port 3000 must be free for Vite.
>
> If PowerShell says `npm.ps1 cannot be loaded because running scripts is disabled`, use **`npm.cmd`** instead of `npm`:
>
> ```bat
> npm.cmd run dev
> ```
>
> `npm.cmd` is the same npm command but does not use the blocked `npm.ps1` script. You can also open a **Command Prompt** terminal in VS Code (`Ctrl+Shift+` ` → select Command Prompt`) and run `npm run dev` there.
>
> Optional permanent fix for your user account only (ask before running if you are not sure):
>
> ```powershell
> Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
> ```
>
> ✅ This has already been applied on this machine (`CurrentUser = RemoteSigned`), so plain `npm run dev` now works.
>

If a desktop start shortcut is present, it runs the same dev command and opens the app.

## 🏗️ Production build

```bat
cd C:\Users\GISHIHE\Desktop\exam-system
npm run build
npm start
```

`npm run build` runs Vite and writes `frontend/dist/`. `npm start` runs `backend/server.js`, which serves the built app at **http://localhost:3000**.

> MongoDB must be running (the `MongoDB` service is installed). Database: `exam_system`.

## ⚛️ Frontend (React + Vite)

Source code lives in **`frontend/src/`**:

| File | Purpose |
|---|---|
| `frontend/index.html` | Vite HTML entry with `<div id="root">` |
| `frontend/vite.config.js` | React plugin, port 3000, `/api` proxy to 3001 |
| `frontend/src/main.jsx` | Root `App`, session boot, navigation, state, toast |
| `frontend/src/Auth.jsx` | Log in / Sign up |
| `frontend/src/TeacherProfile.jsx` | Teacher: edit school and classes taught |
| `frontend/src/Shell.jsx` | Top bar and role-based tabs |
| `frontend/src/TeacherTests.jsx` | Teacher's test list, publish / edit / delete |
| `frontend/src/CreateTest.jsx` | Test editor with questions, options, correct answer, points, audience classes and teacher-only anti-cheating settings |
| `frontend/src/StudentTests.jsx` | Available tests for students |
| `frontend/src/TakeExam.jsx` | Exam view with teacher's camera/microphone gate, live preview, face/voice auto-cancel, timer and auto-submit |
| `frontend/src/proctor.js` | Auto-cancel thresholds and sound-level helper |
| `frontend/src/Result.jsx` | Score and answer review |
| `frontend/src/MyScores.jsx` | Student's score history |
| `frontend/src/Leaderboard.jsx` | Teacher-only leaderboard (overall and per test) |
| `frontend/src/api.js` | `fetch` helper and formatting utilities |
| `frontend/src/input.js` | Universal input: mouse, pen, touch screen and phone use the same actions |
| `frontend/src/styles.css` | All styles |
| `frontend/scripts/dev.js` | `npm run dev`: starts API + Vite |

## 👤 Demo accounts (created by `npm run seed` in `backend/`)

| Role | Email | Password |
|---|---|---|
| Teacher | `teacher@exam.local` | `teacher123` (school `Demo School`, classes `3A`) |
| Student | `student@exam.local` | `student123` |
| Student | `student2@exam.local` | `student123` |

## 🧑‍🏫 Teacher

1. Log in (or **Sign up** as a teacher — enter **Your school** and the **Classes you teach**, separated by commas, e.g. `L5SOD, Senior 3`; both are required) → **Create test**
2. Enter the name, subject and duration (minutes)
3. Under **Publish to classes**, tick the classes that may take the test. No class is selected by default — choose them yourself. Only students of your school in those classes will see it.
4. Add questions: question text, options, **select the correct answer** (radio button), and points per question
5. Save:
   - **Save (draft only)** — stored but not visible to students
   - **Save & publish** — immediately visible to the selected classes only
6. In **My tests**: `Publish / Unpublish / Edit / Leaderboard / Delete`
7. In **My tests**: each test shows its attempt count, average score and best score
8. In **Leaderboard**: ranking of students who actually took **your own tests**, restricted by the class checkboxes on each test (plus ranking per test). Scores already earned on older tests without checkboxes are still shown to the teacher. The **My tests leaderboard** card also lists the students allowed to take the test selected in the test dropdown, based on that test's class checkboxes — this list shows names only, never scores. Changing the selected test updates the list automatically; the **Leaderboard by test** ranking table is unchanged.
9. Instead of typing every question, use **Prepare from a file** in Create test: upload a PDF, Word (`.docx`), Excel (`.xlsx`), TXT or JSON file and **only the questions** are filled automatically. PDF reading uses `pdf-parse` v2, so modern PDFs such as `react_simple_multiple_choice_test.pdf` are read correctly. Test name, subject, instructions and duration are always set in the system form.
10. Use **+ Add option** (or the × button) to have as many options as you need — there is no four-option limit (minimum 2).
11. **Save (draft only)** stays disabled until every required field is filled: test name, subject, duration, and — for each question — text, all shown options, a selected correct answer and at least 1 point. **Save & publish** also needs at least one class ticked under **Publish to classes**. The same checks run on the server, so an incomplete test can never be stored.
12. Use **My school & classes** to set your school and the classes available to pick from. It no longer pre-selects them, and it does not hide scores your students already earned.
13. Under **Anti-cheating settings (teacher only)**, choose what students must allow before the timer starts. All three boxes start unchecked:
    - **Require camera** — the student must allow the camera.
    - **Require microphone** — available only after the camera is required; both devices must be allowed.
    - **Allow camera-only devices** — available only after camera + microphone are required. If the device has no microphone, the student may continue with the camera alone. Without this tick, both devices are mandatory.
    With camera + microphone required and camera-only not allowed, the test is **cancelled automatically** if the student's face leaves the camera for about half a second **or** many voices are heard. There is no `Leave test` button in such an exam. No score is saved, so the student can start the test again.
    Students never see this panel or get to change it. Saving a draft or publishing keeps the choices with the test.
14. Under **Exam Security & Camera Monitoring Settings**, optionally tick **Enable Camera Monitoring** for this test only. It is off by default, so older tests behave exactly as before. Choose the camera permission, face detection, one-face rule, multiple-face detection, timeout (default **5 seconds**), automatic submission, reconnection and your own warning message. Open the **Monitoring** tab to see who is taking a monitored test, who was warned, who was auto-submitted, and every incident with its reason.

## 🧑‍🎓 Student

1. Log in (or **Sign up** as a student — enter **School**, **Class** and **Student code**; they identify you in results and in the teacher's leaderboard)
2. **Available tests** shows only published tests whose class checkboxes include **your class** and whose school is **your school** → `Start` (only once per test; after that the test shows `Completed`). A test with no class selected is shown to nobody.
3. If the teacher enabled a device check, allow the requested camera/microphone first. A live preview appears during the test; the timer starts only after the check passes. If the teacher allowed camera-only devices and no microphone is found, the message says the microphone was skipped. With camera + microphone required, leaving your face out of the camera **or** having many voices heard cancels the test automatically; no score is saved, there is no `Leave test` button, and you can start again. The preview is not recorded or uploaded.
4. If the teacher enabled **camera monitoring**, allow the camera before the timer starts. A small live preview, camera status and face status are shown. When no face is detected, more than one face appears, or the camera disconnects, the teacher's warning message appears with a countdown using the teacher's timeout. The warning and incident are cancelled if the face returns in time. If the teacher chose automatic submission, the answers saved so far are submitted when the countdown ends; otherwise the incident is recorded and the test continues. There is no `Cancel` button in this mode.
5. Answer the questions; when time runs out the test is **submitted automatically**
6. `Submit & grade` → the score appears immediately with the correct answer for each question
7. **My scores** → all of the student's scores, with an option to review answers

Students do **not** have a Leaderboard tab. Rankings are private to teachers; a student only sees their own results.

## 📱 Touch devices

The same actions work with a **mouse, a pen, a touch screen computer and a smartphone**. Taps, clicks and selects go through one shared input path (`frontend/src/input.js`): a tap is turned into the same action as a click, and only when the browser fails to do it itself, so nothing runs twice. Scrolling a page never activates a control by accident.

Buttons, tabs, radio buttons and checkboxes have finger-sized targets (at least 44 px, 48 px on touch screens), visible selected/active states and keyboard focus outlines. Nothing important is hidden inside a hover tooltip — the correct answer and option removal are written in plain text. Tables scroll sideways with momentum on small screens.

## ⚙️ Grading

Each question has its own points. `score = Σ(points of correctly answered questions)`, `percentage = score / total × 100`.

A student takes each test **only once**. There is no retake or practice mode: `Start` disappears after the first submit, and the server rejects a second submit with `403 You have already taken this test`. My scores and the teacher's leaderboard use that single score.

A teacher sees scores from **their own tests only**, for students who actually took them and whose sign-up school and class match the checkboxes on the test. Older tests without checkboxes keep showing all students who took them, so no earned score is lost. Overall leaderboard and per-test cards show attempt count, average and best score. Matching is case-insensitive (`l5sod` = `L5SOD`). Students cannot open any leaderboard page or API; they only see their own scores.

### Anti-cheating device check

The **Anti-cheating settings (teacher only)** panel on **Create test** belongs to the test, not to the user account. Only a teacher can save or change it through the teacher-only API routes; students cannot set it and never see the panel. The three choices are stored as `test.antiCheating` (`requireCamera`, `requireMicrophone`, `allowCameraOnly`) and are all `false` by default, including for older tests.

When a student opens a test with a check enabled, the questions and timer stay hidden until `getUserMedia` succeeds. A clear English message explains denials, missing devices, busy devices and insecure pages (camera/microphone access requires `localhost` or HTTPS). The live camera preview stays on the student's device; no video or audio is recorded or uploaded, and the tracks stop when the exam view is left.

When camera + microphone are required without the camera-only exception, the exam view also watches for suspicious activity using the local camera and microphone. MediaPipe's face detector is loaded from `frontend/public/mediapipe-wasm` with the model in `frontend/public/models`; audio level is read with the Web Audio API. The test is cancelled automatically when **either** rule is met: no face in front of the camera for about half a second, or sound above the threshold for about 1.4 seconds (treated as many voices). The media tracks stop, a clear English message is shown, and no attempt is saved — the student can click `Start` again. There is no `Leave test` button in this mode. The system detects *a lot of sound*; it does not identify who is speaking. If the face model cannot load, the face rule is off but the voice rule still works, and the message says so.

`allowCameraOnly` is the teacher's explicit exception: if camera + microphone are required and the combined request fails because no microphone is available, the system asks for the camera again and lets the student continue with a clear "camera-only" label. If the teacher did not tick it, the student cannot start without both devices. This is a browser access check chosen by the teacher, not continuous surveillance.

### Configurable camera monitoring

**Exam Security & Camera Monitoring Settings** is a separate, opt-in mode stored on the test as `cameraMonitoring`. Its defaults are `enabled: false`, `requireCamera: true`, `faceDetectionEnabled: true`, `allowSingleFace: true`, `faceMissingTimeout: 5`, `multipleFaceDetection: true`, `autoSubmitOnFaceMissing: false`, `allowCameraReconnection: false` and `warningMessage: "Please stay in front of your camera."`. An enabled `cameraMonitoring` config takes precedence over `antiCheating` for that test, so the two rule sets never fight each other. Tests with monitoring off keep the exact behaviour they had before.

The student view fetches `/api/tests/:id/monitoring`, requests the webcam before starting when the teacher requires permission, then runs MediaPipe face detection locally. The small preview, camera status and face status stay on the device; **no video or audio is recorded or uploaded**. Face rules require `faceDetectionEnabled`; the multiple-face rule also requires `multipleFaceDetection` and `allowSingleFace`.

A face missing, extra faces or a disconnected camera shows the teacher's warning message and a countdown using `faceMissingTimeout` (also the grace period for the other rules). If the face returns before the countdown ends, the warning is cancelled and no incident is saved. When the countdown ends, the server creates a `MonitoringIncident` with `studentId`, `testId`, `incidentType`, `incidentDescription`, `timestamp` and `examinationStatus`. With `autoSubmitOnFaceMissing` on, the server marks the session `auto_submit_required`; only then will it accept an `autoSubmitted: true` submit. The saved answers and the attempt are written together. A student cannot turn monitoring on, change a timeout, rewrite the warning message, or submit automatically by hand.

`allowCameraReconnection` gives the student a **Reconnect camera** button and retries once automatically when a track ends or is revoked. If reconnection is not allowed or does not succeed before the countdown ends, the configured policy is applied. The **Monitoring** tab is teacher-only and shows live/warned students, camera and face states, remaining time, session/exam status, a detail modal with progress and warning history, plus the full incident timeline. Live sessions are responsive status cards, so the examination status stays visible without horizontal scrolling. Statistic cards use real counts from `/api/monitoring/overview`; no mocked data or fake camera preview is shown. Sessions and incidents live in `MonitoringSession` and `MonitoringIncident`; `Attempt` keeps `autoSubmitted`, `autoSubmitReason` and incident references.

### Who can see a test

When creating or editing a test, the teacher picks the classes it is published to (`Publish to classes`); the school is always the teacher's own school. A student only sees, opens and submits tests whose school and selected class match their sign-up details (case-insensitive, so `L5SOD` and `l5sod` match). A test with no class selected is shown to no student, even if it is published. Teachers cannot target classes they do not teach. The teacher's leaderboard uses the same checkboxes on their own tests, so scores are never hidden because of a missing profile setting. Tests created before this rule have no audience set, so they are hidden from students; a teacher can edit them or publish them again to assign their school and classes. Scores already earned on those tests remain in the teacher's leaderboard.

### Student codes

A student code is unique **inside one school and class only**, not across the whole system. `S001` can be used by one student in `School A / 3A` and by another student in `School B / 3A`, but two students in `School A / 3A` cannot both use `S001`. School and class are required at sign up; codes are stored in uppercase, and matching ignores letter case for school and class.

## 📄 Preparing a test file

Upload works from **Create test → Prepare from a file**. The backend uses **multer** to receive the file, extracts text from **PDF** (`pdf-parse`), **Word .docx** (`mammoth`) and **Excel** (`xlsx`), then returns **questions only** to fill the question list. TXT and JSON are also accepted. Test name, subject, instructions and duration are never read from the file — the teacher sets them in the form. No test is saved by the upload itself.

The simplest format (also in `frontend/public/test-template.txt`, downloadable from the form):

```text
Q1. What is the powerhouse of the cell?
A) Mitochondria
B) Ribosome
C) Nucleus
D) Golgi body
E) Cytoplasm
F) Cell wall
Answer: A
Points: 2

Q2. How many chromosomes do humans have?
A) 23
B) 46
C) 44
D) 48
Answer: B
Points: 1
```

An Excel sheet can use columns instead: `question | A | B | C | D | E | F | correct | points`. Use as many option columns as needed (`A` … `Z`, `AA`, `AB`, ...); empty cells are ignored. The correct answer may also be marked with `*` before an option (for example `* A) Mitochondria`). `Points` defaults to 1. In the form, **+ Add option** adds another option and × removes one; the minimum is 2. Old `.doc` files are not supported; save as `.docx`.

## 🔌 Backend API (all under `/api`)

Implemented in `backend/api/` and mounted by `backend/server.js`.

| Method | Endpoint | Description |
|---|---|---|
| POST | `/auth/register` | Register: student sends school + class + code (unique per school + class); teacher sends school + classes taught (both required) |
| PUT | `/auth/profile` | Teacher: update school and classes taught; the leaderboard scope changes immediately |
| POST | `/auth/login` | Log in |
| POST | `/auth/logout` | Log out |
| GET | `/me` | Current user |
| GET | `/health` | Health check |
| POST | `/tests/upload` | Teacher: upload a file (multer); returns **questions only** for the form; nothing is saved |
| POST | `/tests` | Teacher: create test with `audienceSchool` + `audienceClasses` (only own classes allowed) |
| GET | `/tests` | Teacher: own tests · Student: published tests for their school and class |
| GET | `/tests/:id` | One test (students cannot see correct answers) |
| GET | `/tests/:id/monitoring` | Read the teacher's camera monitoring rules; no questions or answers |
| POST | `/tests/:id/monitoring/session` | Student: start or refresh one monitoring session |
| POST | `/tests/:id/monitoring/heartbeat` | Student: refresh `lastSeen` and warning status |
| POST | `/tests/:id/monitoring/incident` | Student: report a sustained incident; server applies the teacher's policy |
| PUT / DELETE | `/tests/:id` | Update / delete |
| PATCH | `/tests/:id/publish` | Publish / unpublish |
| POST | `/tests/:id/submit` | Student: submit once; a second submit is rejected |
| GET | `/tests/mine/all` | Student's scores |
| GET | `/results/:testId` | Teacher only: leaderboard for one test |
| GET | `/results/overview` | Teacher only: own tests and their students |
| GET | `/monitoring/overview` | Teacher only: monitored tests, live students/sessions, warning/auto-submit/camera/completion counts |
| GET | `/monitoring/:testId` | Teacher only: sessions, incident history with reasons, auto-submitted students |

## 🛠️ Extras

- `CODE.md` — all project source code in one file
- `dev-view.html` — screen showing **React source** (left) and **live app** (right): `http://localhost:3000/dev-view.html`
- To add many students, extend `backend/seed.js` or use **Sign up** in the interface.
- After updating an older database, run `npm run fix-code-index` once from the project root. It removes the old global `code_1` unique index, fills the new keys for existing students, and creates the `studentCodePerSchoolClass` index. Restart the API afterwards.
- The login form disables browser autofill for email and password. To erase credentials already saved by the browser, remove them in the browser's password manager (for example `chrome://password-manager/passwords`).
=======
# smarttest
that is smart test project contained
>>>>>>> d4edecc76c307430e85296d69dbfd9bbc97d8995
