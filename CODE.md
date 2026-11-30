# HD SCORES - Source code

> Frontend: React + Vite (frontend/src, served on port 3000). Backend: Express + MongoDB in backend/ (API on port 3001 during development).

---

## package.json

```js
{
  "name": "exam-system",
  "version": "1.0.0",
  "private": true,
  "description": "Root launcher: Vite app on 3000, Express API on 3001 (dev). npm start serves built frontend/dist on 3000.",
  "scripts": {
    "dev": "npm --prefix frontend run dev",
    "build": "npm --prefix frontend run build",
    "start": "npm --prefix backend start",
    "seed": "npm --prefix backend run seed",
    "fix-code-index": "npm --prefix backend run fix-code-index"
  }
}
```

---

## backend\package.json

```js
{
  "name": "exam-system-backend",
  "version": "1.0.0",
  "description": "Express API and MongoDB backend for HD SCORES",
  "main": "server.js",
  "scripts": {
    "start": "node server.js",
    "dev": "node --watch server.js",
    "seed": "node seed.js",
    "fix-code-index": "node scripts/fix-student-code-index.js"
  },
  "type": "commonjs",
  "dependencies": {
    "dotenv": "^18.0.10",
    "express": "^5.3.0",
    "mammoth": "^1.9.1",
    "mongoose": "^9.12.3",
    "multer": "^2.0.2",
    "nodemailer": "^10.6.1",
    "pdf-parse": "^2.4.5",
    "pdfkit": "^0.21.0",
    "xlsx": "^0.18.5"
  }
}
```

---

## backend\.env.example

```js
# Express API port in development is supplied by frontend/scripts/dev.js as 3001.
# Production can serve the built frontend/API on 3000; neither port belongs in MONGO_URL.
PORT=3000

# MongoDB has one configuration source only: this MONGO_URL.
# Atlas SRV connection: hostname only, no :27017 and no :3001.
MONGO_URL=mongodb+srv://smarttest:YOUR_ATLAS_PASSWORD@cluster0.lo3yzxk.mongodb.net/exam-system?retryWrites=true&w=majority

SESSION_SECRET=

# Password reset email (optional until Forgot Password is configured)
APP_BASE_URL=
SMTP_HOST=
SMTP_PORT=587
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
```

---

## backend\server.js

```js
const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const express = require("express");
const mongoose = require("mongoose");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "2mb" }));

// Read cookies without any extra package.
app.use((req, res, next) => {
  req.cookies = {};
  const parts = (req.headers.cookie || "").split(";");
  for (const part of parts) {
    const equal = part.indexOf("=");
    if (equal > 0) req.cookies[part.slice(0, equal).trim()] = part.slice(equal + 1).trim();
  }
  next();
});

app.use("/api/auth", require("./api/auth"));
app.use("/api/tests", require("./api/tests"));
app.use("/api/results", require("./api/results"));
app.use("/api/monitoring", require("./api/monitoring"));

app.get("/api/me", require("./lib/auth").requireAuth, (req, res) => res.json(req.user));
app.get("/api/health", (req, res) => {
  res.json({ ok: true, mongo: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
});

// Development: Vite serves the app on 3000 and proxies /api here (3001).
// Production: npm run build creates frontend/dist, served by this server on 3000.
const distFolder = path.join(__dirname, "..", "frontend", "dist");
const publicFolder = path.join(__dirname, "..", "frontend", "public");
app.use(express.static(distFolder));
app.use(express.static(publicFolder));
app.use((req, res) => {
  const built = path.join(distFolder, "index.html");
  const source = path.join(publicFolder, "index.html");
  res.sendFile(fs.existsSync(built) ? built : source);
});

app.use((err, req, res, next) => {
  console.error("ERROR:", err.message);
  res.status(500).json({ message: err.message });
});

if (!process.env.MONGO_URL) {
  console.error("MongoDB configuration error: MONGO_URL is missing in backend/.env");
} else {
  // The Atlas URI is read only from backend/.env. Never log its secret value.
  mongoose.connect(process.env.MONGO_URL)
    .then(() => console.log("MongoDB connected"))
    .catch(err => console.error("MongoDB connection error:", err.message));
}

app.listen(PORT, () => console.log(`HD SCORES running on http://localhost:${PORT}`));
```

---

## backend\seed.js

```js
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const mongoose = require("mongoose");
const User = require("./models/User");
const Test = require("./models/Test");
const { hashPassword } = require("./lib/auth");

(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URL);
    console.log("MongoDB connected");

    let teacher = await User.findOne({ email: "teacher@exam.local" });
    if (!teacher) {
      teacher = await User.create({
        name: "Test Teacher",
        email: "teacher@exam.local",
        passwordHash: hashPassword("teacher123"),
        role: "teacher",
        // The demo teacher teaches Demo School / 3A, so the leaderboard is not empty.
        school: "Demo School",
        classes: ["3A"]
      });
      console.log("Created teacher: teacher@exam.local / teacher123");
    } else if (!teacher.school || !(teacher.classes || []).length) {
      // Older demo databases predate these fields. Only the demo account is repaired;
      // other teachers with no school/classes intentionally see an empty leaderboard.
      teacher.school = teacher.school || "Demo School";
      teacher.classes = (teacher.classes || []).length ? teacher.classes : ["3A"];
      await teacher.save();
      console.log("Updated demo teacher school/classes");
    }

    const students = [
      { name: "Alice Umutoni", email: "student@exam.local", code: "S001", school: "Demo School" },
      { name: "Jean Mugabo", email: "student2@exam.local", code: "S002", school: "Demo School" }
    ];
    for (const s of students) {
      if (!(await User.findOne({ email: s.email }))) {
        await User.create({ ...s, passwordHash: hashPassword("student123"), role: "student", className: "3A" });
        console.log("Created student:", s.email, "/ student123");
      }
    }

    const title = "Sample Test";
    if (!(await Test.findOne({ title, teacherId: teacher._id }))) {
      await Test.create({
        title,
        subject: "General Knowledge",
        description: "A short test to try the system. 3 questions.",
        teacherId: teacher._id,
        durationMinutes: 10,
        published: true,
        audienceSchool: teacher.school || "Demo School",
        audienceClasses: (teacher.classes || []).length ? teacher.classes : ["3A"],
        questions: [
          {
            text: "Which country is Kigali the capital of?",
            options: ["Rwanda", "Uganda", "Kenya", "Tanzania"],
            correctIndex: 0,
            points: 2
          },
          { text: "2 + 3 = ?", options: ["4", "5", "6", "7"], correctIndex: 1, points: 1 },
          {
            text: "What is the color of the sky on a clear day?",
            options: ["Blue", "Black", "Red", "Yellow"],
            correctIndex: 0,
            points: 2
          }
        ]
      });
      console.log("Created sample test:", title);
    }

    console.log("Seed done.");
    await mongoose.disconnect();
  } catch (e) {
    console.error("SEED ERROR:", e.message);
    process.exit(1);
  }
})();
```

---

## backend\scripts\fix-student-code-index.js

```js
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, "..", ".env") });
const mongoose = require("mongoose");
const User = require("../models/User");

// One-time migration:
// - removes the old global unique index on `code`
// - fills schoolKey / classKey for existing students
// - creates the unique index on (schoolKey, classKey, code)
(async () => {
  try {
    await mongoose.connect(process.env.MONGO_URL);
    console.log("MongoDB connected");

    const indexes = await User.collection.indexes();
    if (indexes.some((i) => i.name === "code_1")) {
      await User.collection.dropIndex("code_1");
      console.log("Dropped old global unique index: code_1");
    } else {
      console.log("Old global index code_1 was not present");
    }

    const students = await User.find({ role: "student" });
    for (const student of students) {
      student.school = String(student.school || "").trim();
      student.className = String(student.className || "").trim();
      student.code = student.code ? String(student.code).trim().toUpperCase() : undefined;
      await student.save();
    }
    console.log("Normalized", students.length, "student(s)");

    const duplicates = await User.aggregate([
      { $match: { role: "student", code: { $type: "string" } } },
      {
        $group: {
          _id: { schoolKey: "$schoolKey", classKey: "$classKey", code: "$code" },
          count: { $sum: 1 },
          names: { $push: "$name" }
        }
      },
      { $match: { count: { $gt: 1 } } }
    ]);
    if (duplicates.length) {
      console.error("Duplicate codes in the same school and class:");
      console.error(JSON.stringify(duplicates, null, 2));
      throw new Error("Resolve the duplicates above before creating the new index");
    }

    await User.syncIndexes();
    console.log("Indexes now:", (await User.collection.indexes()).map((i) => i.name).join(", "));
    console.log("Done. Student codes are unique per school + class.");
  } catch (e) {
    console.error("MIGRATION ERROR:", e.message);
    process.exitCode = 1;
  } finally {
    await mongoose.disconnect();
  }
})();
```

---

## backend\models\User.js

```js
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema({
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true },
  role: { type: String, enum: ["teacher", "student"], required: true },
  // A student code is unique only inside one school + class.
  // The old global `unique: true` index was removed by scripts/fix-student-code-index.js.
  code: { type: String, trim: true, uppercase: true, default: undefined },
  // School: the student's school, or the teacher's school.
  school: { type: String, trim: true, default: "" },
  // Student: the class they are in. Teacher: the classes they teach.
  className: { type: String, trim: true, default: "" },
  classes: { type: [String], default: [] },
  // Lowercase keys make matching case-insensitive.
  schoolKey: { type: String, default: "" },
  classKey: { type: String, default: "" },
  classKeys: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now }
});

userSchema.pre("validate", function () {
  if (!this.code) this.code = undefined;
  this.schoolKey = String(this.school || "").trim().toLowerCase();
  this.classKey = String(this.className || "").trim().toLowerCase();
  this.classKeys = (Array.isArray(this.classes) ? this.classes : [])
    .map((value) => String(value || "").trim().toLowerCase())
    .filter(Boolean);
});

userSchema.index(
  { schoolKey: 1, classKey: 1, code: 1 },
  {
    name: "studentCodePerSchoolClass",
    unique: true,
    partialFilterExpression: { role: "student", code: { $type: "string" } }
  }
);

module.exports = mongoose.model("User", userSchema);
```

---

## backend\models\Test.js

```js
const mongoose = require("mongoose");

const questionSchema = new mongoose.Schema({
  text: { type: String, required: true },
  options: { type: [String], required: true, validate: v => v.length >= 2 },
  correctIndex: { type: Number, required: true, min: 0 },
  points: { type: Number, required: true, min: 1, default: 1 }
}, { _id: true });

// Only a teacher can set these when creating or editing a test. A microphone
// check is only meaningful when the camera is also required, and a camera-only
// device is only accepted when the teacher explicitly allows it.
const antiCheatingSchema = new mongoose.Schema({
  requireCamera: { type: Boolean, default: false },
  requireMicrophone: { type: Boolean, default: false },
  allowCameraOnly: { type: Boolean, default: false }
}, { _id: false });

// Configurable, per-test camera monitoring. It is off by default so older
// tests keep behaving exactly as before. The same timeout is the grace period
// for a missing face, extra faces and a disconnected camera.
const cameraMonitoringSchema = new mongoose.Schema({
  enabled: { type: Boolean, default: false },
  requireCamera: { type: Boolean, default: true },
  faceDetectionEnabled: { type: Boolean, default: true },
  allowSingleFace: { type: Boolean, default: true },
  faceMissingTimeout: { type: Number, default: 5, min: 1, max: 120 },
  multipleFaceDetection: { type: Boolean, default: true },
  autoSubmitOnFaceMissing: { type: Boolean, default: false },
  allowCameraReconnection: { type: Boolean, default: false },
  warningMessage: {
    type: String,
    default: "Please stay in front of your camera.",
    trim: true,
    maxlength: 300
  }
}, { _id: false });

const testSchema = new mongoose.Schema({
  title: { type: String, required: true },
  subject: { type: String, default: "" },
  description: { type: String, default: "" },
  teacherId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  // Students who may see this test: the teacher's school and selected classes.
  // Empty values mean an older test that stays visible to every student.
  audienceSchool: { type: String, default: "" },
  audienceClasses: { type: [String], default: [] },
  questions: { type: [questionSchema], default: [] },
  durationMinutes: { type: Number, default: 30, min: 1 },
  antiCheating: { type: antiCheatingSchema, default: () => ({}) },
  cameraMonitoring: { type: cameraMonitoringSchema, default: () => ({}) },
  // Per-test question rule. Older tests keep allowing copying.
  disableQuestionCopying: { type: Boolean, default: false },
  published: { type: Boolean, default: false },
  createdAt: { type: Date, default: Date.now }
});

module.exports = mongoose.model("Test", testSchema);
```

---

## backend\models\Attempt.js

```js
const mongoose = require("mongoose");

const attemptSchema = new mongoose.Schema({
  testId: { type: mongoose.Schema.Types.ObjectId, ref: "Test", required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  answers: { type: [Number], default: [] },
  score: { type: Number, required: true },
  totalPoints: { type: Number, required: true },
  correctCount: { type: Number, required: true },
  percentage: { type: Number, required: true },
  durationSeconds: { type: Number, default: 0 },
  review: { type: [Object], default: [] },
  // Filled only when the teacher configured camera monitoring and the policy
  // submitted the saved answers automatically. Old attempts keep the defaults.
  autoSubmitted: { type: Boolean, default: false },
  autoSubmitReason: { type: String, default: "" },
  monitoringIncidents: [{ type: mongoose.Schema.Types.ObjectId, ref: "MonitoringIncident", default: [] }],
  submittedAt: { type: Date, default: Date.now }
});

// A separate named index avoids clashing with the old non-unique index that
// already exists in older databases. New writes still allow one attempt only.
attemptSchema.index({ testId: 1, studentId: 1 }, { unique: true, name: "oneAttemptPerStudent" });

module.exports = mongoose.model("Attempt", attemptSchema);
```

---

## backend\models\MonitoringSession.js

```js
const mongoose = require("mongoose");

// One live exam session per student and test. The browser refreshes lastSeen
// while the exam is open, which is what the teacher dashboard uses to show
// who is currently taking a monitored test.
const monitoringSessionSchema = new mongoose.Schema({
  testId: { type: mongoose.Schema.Types.ObjectId, ref: "Test", required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  startedAt: { type: Date, default: Date.now },
  lastSeen: { type: Date, default: Date.now },
  status: {
    type: String,
    enum: ["in_progress", "warning", "auto_submit_required", "auto_submitted", "completed", "abandoned"],
    default: "in_progress"
  },
  warningCount: { type: Number, default: 0 },
  warningMessage: { type: String, default: "" },
  autoSubmitReason: { type: String, default: "" },
  endedAt: { type: Date, default: null }
});

monitoringSessionSchema.index({ testId: 1, studentId: 1 }, { unique: true });
monitoringSessionSchema.index({ lastSeen: -1 });

module.exports = mongoose.model("MonitoringSession", monitoringSessionSchema);
```

---

## backend\models\MonitoringIncident.js

```js
const mongoose = require("mongoose");

// Events reported by the browser during a monitored exam. They are stored on
// their own so the teacher can review a history without changing an Attempt.
const monitoringIncidentSchema = new mongoose.Schema({
  testId: { type: mongoose.Schema.Types.ObjectId, ref: "Test", required: true },
  studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  sessionId: { type: mongoose.Schema.Types.ObjectId, ref: "MonitoringSession", default: null },
  incidentType: {
    type: String,
    enum: ["face_missing", "multiple_faces", "camera_disconnected", "auto_submitted"],
    required: true
  },
  incidentDescription: { type: String, required: true, trim: true, maxlength: 500 },
  timestamp: { type: Date, default: Date.now },
  examinationStatus: {
    type: String,
    enum: ["in_progress", "warning", "auto_submit_required", "auto_submitted", "completed"],
    default: "warning"
  },
  durationSeconds: { type: Number, default: 0, min: 0 }
});

monitoringIncidentSchema.index({ testId: 1, studentId: 1, timestamp: -1 });
monitoringIncidentSchema.index({ sessionId: 1 });

module.exports = mongoose.model("MonitoringIncident", monitoringIncidentSchema);
```

---

## backend\models\PasswordResetToken.js

```js
const mongoose = require("mongoose");

// Only the SHA-256 hash of the raw token is stored. The raw token exists in
// the email link only, so a database read cannot be used to reset a password.
const passwordResetTokenSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  // Hash of email + client address, used only for abuse rate limiting.
  requestKey: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now, index: true }
});

// MongoDB removes expired links naturally; validation still checks the date
// so an expired token is rejected even before the TTL cleanup runs.
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
passwordResetTokenSchema.index({ requestKey: 1, createdAt: -1 });

module.exports = mongoose.model("PasswordResetToken", passwordResetTokenSchema);
```

---

## backend\lib\auth.js

```js
const crypto = require("crypto");
const User = require("../models/User");

const SECRET = process.env.SESSION_SECRET || "change-this-secret-in-production";
const COOKIE = "exam_session";
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  try {
    const [salt, hash] = String(stored).split(":");
    const test = crypto.scryptSync(String(password), salt, 64);
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), test);
  } catch {
    return false;
  }
}

function signToken(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken(token) {
  try {
    const [body, sig] = String(token).split(".");
    const expected = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
    if (sig !== expected) return null;
    const data = JSON.parse(Buffer.from(body, "base64url").toString());
    if (Date.now() - data.iat > MAX_AGE) return null;
    return data;
  } catch {
    return null;
  }
}

function setSession(res, user) {
  res.cookie(COOKIE, signToken({ id: user._id.toString(), role: user.role }), {
    httpOnly: true,
    sameSite: "lax",
    secure: false,
    maxAge: MAX_AGE
  });
}

function clearSession(res) {
  res.clearCookie(COOKIE, { httpOnly: true, sameSite: "lax" });
}

function readSession(req) {
  const raw = req.cookies && req.cookies[COOKIE];
  return raw ? verifyToken(raw) : null;
}

async function requireAuth(req, res, next) {
  const session = readSession(req);
  if (!session) return res.status(401).json({ message: "You must log in first" });
  try {
    const user = await User.findById(session.id);
    if (!user) return res.status(401).json({ message: "Account not found" });
    req.user = {
      id: session.id,
      role: user.role,
      name: user.name,
      email: user.email,
      code: user.code || "",
      school: user.school || "",
      schoolKey: user.schoolKey || "",
      className: user.className || "",
      classes: user.classes || [],
      classKeys: user.classKeys || []
    };
    next();
  } catch (e) {
    res.status(401).json({ message: "Invalid session" });
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) return res.status(403).json({ message: "You do not have permission to do this" });
    next();
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  setSession,
  clearSession,
  readSession,
  requireAuth,
  requireRole
};
```

---

## backend\lib\mail.js

```js
const nodemailer = require("nodemailer");

let cachedTransporter = null;

function mailEnabled() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function transporter() {
  if (cachedTransporter) return cachedTransporter;
  const port = Number(process.env.SMTP_PORT || 587);
  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: port,
    secure: port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" }
      : undefined
  });
  return cachedTransporter;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

async function sendPasswordResetEmail(to, resetUrl) {
  if (!mailEnabled()) return;
  await transporter().sendMail({
    from: process.env.SMTP_FROM,
    to: to,
    subject: "HD SCORES â€” reset your password",
    text: `Use this link to reset your HD SCORES password. It expires in 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this message.`,
    html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:auto;color:#172033">
      <h1 style="font-size:22px;color:#1e3a8a;margin:0 0 16px">HD SCORES</h1>
      <p>Use the button below to reset your password. This link expires in 30 minutes.</p>
      <p style="margin:24px 0"><a href="${escapeHtml(resetUrl)}" style="background:#2563eb;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Reset password</a></p>
      <p style="color:#64748b;font-size:13px">If you did not request a password reset, you can ignore this message.</p>
    </div>`
  });
}

module.exports = { mailEnabled, sendPasswordResetEmail };
```

---

## backend\lib\upload.js

```js
const multer = require("multer");
const path = require("path");

const allowed = /\.(pdf|docx|xlsx|xls|txt|json)$/i;

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (!allowed.test(ext)) {
      return cb(new Error("Use a PDF, Word (.docx), Excel (.xlsx/.xls), TXT or JSON file"));
    }
    cb(null, true);
  }
});

module.exports = upload;
```

---

## backend\lib\parse-test-file.js

```js
const path = require("path");
const XLSX = require("xlsx");

// pdf-parse and mammoth are loaded lazily so a broken upload does not crash the API.
// pdf-parse v2 exports a PDFParse class; v1 exported a callable function. Keep
// both shapes working so older installations can still read uploaded PDFs.
async function readPdf(buffer) {
  const pdfParse = require("pdf-parse");
  if (pdfParse && typeof pdfParse.PDFParse === "function") {
    const parser = new pdfParse.PDFParse({ data: buffer });
    try {
      const result = await parser.getText();
      return String((result && result.text) || "");
    } finally {
      if (typeof parser.destroy === "function") await parser.destroy();
    }
  }
  const parse = typeof pdfParse === "function" ? pdfParse : pdfParse.default;
  if (typeof parse !== "function") throw new Error("PDF reader is not available");
  const data = await parse(buffer);
  return String((data && data.text) || "");
}

function readWord(buffer) {
  return require("mammoth").extractRawText({ buffer: buffer }).then((data) => data.value || "");
}

function readExcel(buffer) {
  const workbook = XLSX.read(buffer, { type: "buffer" });
  const rows = [];
  for (const sheet of workbook.SheetNames) {
    const sheetRows = XLSX.utils.sheet_to_json(workbook.Sheets[sheet], { header: 1, defval: "" });
    for (const row of sheetRows) rows.push(row.map((cell) => String(cell == null ? "" : cell).trim()));
  }
  return { rows: rows, text: rows.map((row) => row.filter(Boolean).join("\n")).join("\n") };
}

async function extract(file) {
  const ext = path.extname(file.originalname || "").toLowerCase();
  if (ext === ".txt") return { rows: null, text: file.buffer.toString("utf8") };
  if (ext === ".json") return { rows: null, text: "", json: JSON.parse(file.buffer.toString("utf8")) };
  if (ext === ".pdf") return { rows: null, text: await readPdf(file.buffer) };
  if (ext === ".docx") return { rows: null, text: await readWord(file.buffer) };
  if (ext === ".xlsx" || ext === ".xls") return readExcel(file.buffer);
  throw new Error("Unsupported file type");
}

// A, B, ..., Z, AA, AB ... -> 0, 1, ..., 25, 26, 27 ...
function letterIndex(value) {
  const text = String(value || "").trim().toUpperCase();
  if (!/^[A-Z]+$/.test(text)) return -1;
  let index = 0;
  for (const char of text) index = index * 26 + (char.charCodeAt(0) - 64);
  return index - 1;
}

function optionIndex(value, options) {
  const index = letterIndex(value);
  if (index >= 0 && index < options.length) return index;
  const found = options.findIndex((option) => option.toLowerCase() === String(value || "").trim().toLowerCase());
  return found >= 0 ? found : 0;
}

function parseQuestions(lines) {
  const questions = [];
  let current = null;

  function close() {
    if (current) questions.push(current);
    current = null;
  }

  for (const raw of lines) {
    const line = String(raw || "").trim();
    if (!line) continue;

    const question = line.match(/^\s*(?:Q\s*)?(\d+)[.)]\s+(.+)$/i);
    if (question) {
      close();
      current = { text: question[2].trim(), options: [], correctIndex: 0, points: 1, star: -1 };
      continue;
    }

    const option = line.match(/^\s*(\*?\s*)([A-Za-z]+)[.)]\s+(.+)$/);
    if (option && current) {
      const index = letterIndex(option[2]);
      if (index >= 0 && index < 100) {
        current.options[index] = option[3].trim();
        if (option[1].includes("*")) current.star = index;
      }
      continue;
    }

    const answer = line.match(/^\s*(?:answer|correct(?:\s+answer)?)\s*[:\-]\s*(.+)$/i);
    if (answer && current) {
      current.correctIndex = optionIndex(answer[1], current.options);
      continue;
    }

    const points = line.match(/^\s*(?:points?|marks?)\s*[:\-]\s*(\d+)\s*$/i);
    if (points && current) current.points = Math.max(1, parseInt(points[1], 10));
  }
  close();
  return questions;
}

function columnForOption(header) {
  const text = String(header || "").trim().toLowerCase().replace(/^option\s*/, "");
  return letterIndex(text);
}

function parseTable(rows) {
  for (let r = 0; r < rows.length; r++) {
    const headers = rows[r].map((cell) => String(cell || "").trim().toLowerCase());
    const questionColumn = headers.findIndex((h) => /^(question|questions|q)$/.test(h));
    if (questionColumn < 0) continue;

    const optionPairs = [];
    headers.forEach((header, column) => {
      const optionNumber = columnForOption(header);
      if (optionNumber >= 0 && optionNumber < 100) optionPairs.push({ optionNumber: optionNumber, column: column });
    });
    optionPairs.sort((a, b) => a.optionNumber - b.optionNumber);
    if (optionPairs.length < 2) continue;

    const answerColumn = headers.findIndex((h) => /^(answer|correct|correct answer)$/.test(h));
    const pointsColumn = headers.findIndex((h) => /^(points?|marks?)$/.test(h));

    const questions = [];
    for (const row of rows.slice(r + 1)) {
      const text = String(row[questionColumn] || "").trim();
      if (!text) continue;
      const options = optionPairs.map((pair) => String(row[pair.column] || "").trim());
      const answer = answerColumn >= 0 ? String(row[answerColumn] || "").trim() : "";
      const rawPoints = pointsColumn >= 0 ? parseInt(row[pointsColumn], 10) : 1;
      questions.push({
        text: text,
        options: options,
        correctIndex: optionIndex(answer, options),
        points: Number.isFinite(rawPoints) && rawPoints > 0 ? rawPoints : 1,
        star: -1
      });
    }
    if (questions.length) return questions;
  }
  return null;
}

// The file only supplies questions. Title, subject, instructions and duration
// are always entered in the system, so they are deliberately ignored here.
function finalize(rawQuestions) {
  const questions = [];
  for (const raw of rawQuestions || []) {
    if (!raw.text) continue;
    const pairs = (raw.options || [])
      .map((text, index) => ({
        text: String(text || "").trim(),
        correct: index === raw.correctIndex || index === raw.star
      }))
      .filter((pair) => pair.text);
    if (pairs.length < 2) continue;
    let correctIndex = pairs.findIndex((pair) => pair.correct);
    if (correctIndex < 0) correctIndex = 0;
    questions.push({
      text: raw.text,
      options: pairs.map((pair) => pair.text),
      correctIndex: correctIndex,
      points: Math.max(1, Number(raw.points) || 1)
    });
  }
  if (!questions.length) {
    throw new Error("No questions found. Use 'Q1. Question' followed by A) B) C) ... lines.");
  }
  return { questions: questions };
}

function fromJson(data) {
  const test = data && data.test ? data.test : data || {};
  return finalize(test.questions || []);
}

async function parseTestFile(file) {
  const extracted = await extract(file);
  if (extracted.json) return fromJson(extracted.json);
  const lines = String(extracted.text || "").split(/\r?\n/);
  return finalize(extracted.rows ? parseTable(extracted.rows) : parseQuestions(lines));
}

module.exports = { parseTestFile, extract, parseTable, parseQuestions };
```

---

## backend\lib\audience.js

```js
function key(value) {
  return String(value == null ? "" : value).trim().toLowerCase();
}

function isLegacy(test) {
  const school = key(test && test.audienceSchool);
  const classes = Array.isArray(test && test.audienceClasses) ? test.audienceClasses.map(key).filter(Boolean) : [];
  return !school && !classes.length;
}

// Matches a student to the classes the teacher selected on the test itself.
// Tests with no selected class return true here so already-earned scores stay
// in the teacher's leaderboard; canStudentSee() still hides them from students.
function audienceMatches(test, user) {
  if (!test || isLegacy(test)) return true;
  const school = key(test.audienceSchool);
  const classes = (test.audienceClasses || []).map(key).filter(Boolean);
  return school === key(user.school) && classes.includes(key(user.className));
}

function canStudentSee(test, user) {
  if (!test || !test.published) return false;
  // A published test with no selected class is visible to nobody. A teacher
  // must choose the classes; scores already recorded still stay in the board.
  if (isLegacy(test)) return false;
  return audienceMatches(test, user);
}

// Students allowed by one test, used for the teacher's leaderboard.
function allowedStudentsWhere(test) {
  if (!test || isLegacy(test)) return { role: "student" };
  return {
    role: "student",
    schoolKey: key(test.audienceSchool),
    classKey: { $in: (test.audienceClasses || []).map(key).filter(Boolean) }
  };
}

// Mongo is case-sensitive, so stored values like "L5SOD" must still match l5sod.
function regexEqual(value) {
  const escaped = String(value == null ? "" : value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp("^" + escaped + "$", "i");
}

// Mongo filter for tests a student may see. Only tests with a matching
// school and selected class are returned; tests without a class are hidden.
function studentTestWhere(user) {
  return {
    published: true,
    audienceSchool: regexEqual(user.school),
    audienceClasses: { $in: [key(user.className)].filter(Boolean).map(regexEqual) }
  };
}

// A teacher can only target their own school and classes.
function normalizeAudience(body, user, options) {
  const useDefaults = !!(options && options.useTeacherClasses);
  const school = key(user.school);
  const teacherClasses = Array.isArray(user.classes) ? user.classes : [];
  const requested = Array.isArray(body.audienceClasses)
    ? body.audienceClasses
    : String(body.audienceClasses || "").split(/[;,]/);
  const requestedKeys = requested.map(key).filter(Boolean);
  const unknown = requestedKeys.filter(value => !teacherClasses.some(item => key(item) === value));
  if (unknown.length) {
    return { error: "You can only publish to classes you teach: " + teacherClasses.join(", ") };
  }
  // Store lowercase keys so Mongo filtering matches student class keys.
  // Nothing is selected automatically: the teacher must choose the audience.
  // Only an explicit legacy republish may fall back to all taught classes.
  const selected = requestedKeys.length
    ? requestedKeys
    : useDefaults ? teacherClasses.map(key).filter(Boolean) : [];
  return { school: school, classes: selected };
}

module.exports = {
  key,
  isLegacy,
  audienceMatches,
  canStudentSee,
  allowedStudentsWhere,
  studentTestWhere,
  normalizeAudience
};
```

---

## backend\api\auth.js

```js
const crypto = require("crypto");
const express = require("express");
const User = require("../models/User");
const PasswordResetToken = require("../models/PasswordResetToken");
const { hashPassword, verifyPassword, setSession, clearSession, requireAuth } = require("../lib/auth");
const { sendPasswordResetEmail, mailEnabled } = require("../lib/mail");

const router = express.Router();

function publicUser(user) {
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    code: user.code || "",
    school: user.school || "",
    className: user.className || "",
    classes: user.classes || []
  };
}

const RESET_TTL_MS = 30 * 60 * 1000;
const REQUEST_WINDOW_MS = 60 * 60 * 1000;
const REQUEST_LIMIT = 5;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;

function cleanEmail(value) {
  return String(value || "").toLowerCase().trim();
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function requestKey(email, req) {
  const address = String(req.ip || (req.socket && req.socket.remoteAddress) || "unknown");
  return crypto.createHash("sha256").update(`${email}|${address}`).digest("hex");
}

function genericForgotResponse() {
  // The same answer is used for known and unknown emails, so the endpoint
  // cannot be used to discover which accounts exist.
  return { message: "If the email is registered, a password reset link has been sent." };
}

function strongEnough(password) {
  const value = String(password || "");
  return value.length >= 8 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);
}

router.post("/register", async (req, res) => {
  try {
    const { name, email, password, role, code, school, className, classes } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ message: "Name, email and password are required" });
    }
    if (String(password).length < 4) {
      return res.status(400).json({ message: "Password must be at least 4 characters" });
    }
    const r = role === "teacher" ? "teacher" : "student";
    const cleanEmail = String(email).toLowerCase().trim();
    if (await User.findOne({ email: cleanEmail })) {
      return res.status(400).json({ message: "Email is already in use" });
    }

    let cleanCode = "";
    let cleanSchool = "";
    let cleanClass = "";
    let cleanClasses = [];
    if (r === "student") {
      cleanCode = String(code || "").trim().toUpperCase();
      cleanSchool = String(school || "").trim();
      cleanClass = String(className || "").trim();
      if (!cleanSchool) return res.status(400).json({ message: "School is required for students" });
      if (!cleanClass) return res.status(400).json({ message: "Class is required for students" });
      if (cleanCode) {
        const duplicate = await User.findOne({
          role: "student",
          schoolKey: cleanSchool.toLowerCase(),
          classKey: cleanClass.toLowerCase(),
          code: cleanCode
        });
        if (duplicate) {
          return res.status(400).json({
            message: `Student code "${cleanCode}" is already used in ${cleanSchool} / ${cleanClass}`
          });
        }
      }
    } else {
      // Teachers tell us their school and the classes they teach. Without both,
      // their leaderboard stays empty rather than showing another school's students.
      cleanSchool = String(school || "").trim();
      const rawClasses = Array.isArray(classes) ? classes : String(classes || "").split(/[;,]/);
      cleanClasses = rawClasses.map((value) => String(value || "").trim()).filter(Boolean);
      if (!cleanSchool) return res.status(400).json({ message: "School is required for teachers" });
      if (!cleanClasses.length) {
        return res.status(400).json({ message: "At least one class you teach is required" });
      }
    }

    const user = await User.create({
      name: String(name).trim(),
      email: cleanEmail,
      passwordHash: hashPassword(password),
      role: r,
      code: cleanCode || undefined,
      school: cleanSchool,
      className: cleanClass,
      classes: cleanClasses
    });
    setSession(res, user);
    res.status(201).json({ message: "Registered successfully", user: publicUser(user) });
  } catch (e) {
    if (e.code === 11000) {
      if (e.keyPattern && e.keyPattern.email) {
        return res.status(400).json({ message: "Email is already in use" });
      }
      return res.status(400).json({
        message: "That student code is already used in this school and class"
      });
    }
    res.status(500).json({ message: e.message });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: String(email || "").toLowerCase().trim() });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ message: "Invalid email or password" });
    }
    setSession(res, user);
    res.json({ message: "Welcome back", user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post("/forgot-password", async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }

  try {
    const key = requestKey(email, req);
    const since = new Date(Date.now() - REQUEST_WINDOW_MS);
    const recent = await PasswordResetToken.countDocuments({ requestKey: key, createdAt: { $gte: since } });
    if (recent >= REQUEST_LIMIT) {
      return res.status(429).json({ message: "Too many reset requests. Try again later." });
    }

    const user = await User.findOne({ email: email }).select("_id email");
    if (user) {
      // A newer link always replaces older ones for the same account.
      await PasswordResetToken.updateMany(
        { userId: user._id, usedAt: null },
        { $set: { usedAt: new Date() } }
      );
      const rawToken = crypto.randomBytes(32).toString("base64url");
      await PasswordResetToken.create({
        tokenHash: hashToken(rawToken),
        userId: user._id,
        requestKey: key,
        expiresAt: new Date(Date.now() + RESET_TTL_MS)
      });

      if (!mailEnabled()) {
        console.warn("SMTP is not configured; password reset emails cannot be delivered.");
      }
      const baseUrl = process.env.APP_BASE_URL
        ? String(process.env.APP_BASE_URL).replace(/\/+$/, "")
        : `${req.protocol}://${req.get("host")}`;
      const resetUrl = `${baseUrl}/?reset=${encodeURIComponent(rawToken)}`;
      try {
        await sendPasswordResetEmail(user.email, resetUrl);
      } catch (mailError) {
        // Never reveal whether the account exists; keep the generic response.
        console.error("Password reset delivery failed:", mailError.message);
      }
    }

    res.json(genericForgotResponse());
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.get("/reset/:token", async (req, res) => {
  const rawToken = String(req.params.token || "");
  if (!TOKEN_PATTERN.test(rawToken)) {
    return res.status(400).json({ message: "This reset link is invalid" });
  }
  try {
    const record = await PasswordResetToken.findOne({ tokenHash: hashToken(rawToken) })
      .select("expiresAt usedAt");
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
      return res.status(400).json({ message: "This reset link has expired or has already been used. Request a new one." });
    }
    res.json({ valid: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post("/reset/:token", async (req, res) => {
  const rawToken = String(req.params.token || "");
  if (!TOKEN_PATTERN.test(rawToken)) {
    return res.status(400).json({ message: "This reset link is invalid" });
  }

  const password = req.body.password;
  const confirmPassword = req.body.confirmPassword;
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match" });
  }
  if (!strongEnough(password)) {
    return res.status(400).json({ message: "Password must be at least 8 characters with an uppercase letter, a lowercase letter and a number" });
  }

  try {
    // Atomic claim: two simultaneous submissions cannot both consume a link.
    const record = await PasswordResetToken.findOneAndUpdate(
      {
        tokenHash: hashToken(rawToken),
        usedAt: null,
        expiresAt: { $gt: new Date() }
      },
      { $set: { usedAt: new Date() } },
      { new: true }
    );
    if (!record) {
      return res.status(400).json({ message: "This reset link has expired or has already been used. Request a new one." });
    }

    const user = await User.findById(record.userId).select("_id passwordHash");
    if (!user) {
      return res.status(400).json({ message: "This reset link has expired or has already been used. Request a new one." });
    }
    user.passwordHash = hashPassword(password);
    await user.save();
    await PasswordResetToken.updateMany(
      { userId: user._id, usedAt: null },
      { $set: { usedAt: new Date() } }
    );

    res.json({ message: "Password reset successfully. You can now log in." });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

router.post("/logout", (req, res) => {
  clearSession(res);
  res.json({ message: "Logged out" });
});

// Teachers registered before the school/classes rule can complete their
// profile here; their leaderboard fills as soon as the scope is saved.
router.put("/profile", requireAuth, async (req, res) => {
  try {
    if (req.user.role !== "teacher") {
      return res.status(403).json({ message: "Only teachers can edit this profile" });
    }
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ message: "Account not found" });
    const school = String(req.body.school || "").trim();
    const rawClasses = Array.isArray(req.body.classes)
      ? req.body.classes
      : String(req.body.classes || "").split(/[;,]/);
    const classes = rawClasses.map((value) => String(value || "").trim()).filter(Boolean);
    if (!school) return res.status(400).json({ message: "School is required" });
    if (!classes.length) return res.status(400).json({ message: "At least one class is required" });
    user.school = school;
    user.classes = classes;
    await user.save();
    res.json({ message: "Profile updated", user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;

```

---

## backend\api\tests.js

```js
const express = require("express");
const Test = require("../models/Test");
const Attempt = require("../models/Attempt");
const MonitoringSession = require("../models/MonitoringSession");
const MonitoringIncident = require("../models/MonitoringIncident");
const { requireAuth, requireRole } = require("../lib/auth");
const upload = require("../lib/upload");
const { parseTestFile } = require("../lib/parse-test-file");
const { isLegacy, canStudentSee, studentTestWhere, normalizeAudience } = require("../lib/audience");

const router = express.Router();
router.use(requireAuth);

// Clean up the questions sent by the teacher. Empty options are kept here so
// validation can report them instead of silently dropping them.
function cleanQuestions(input) {
  if (!Array.isArray(input)) return [];
  return input.map(q => ({
    text: String(q.text || "").trim(),
    options: Array.isArray(q.options) ? q.options.map(o => String(o || "").trim()) : [],
    correctIndex: Number(q.correctIndex),
    points: Number(q.points)
  }));
}

// Anti-cheating choices are accepted only by the teacher-only create/update
// routes below. Keep the combinations sane even if an old client sends values
// that no longer match the checkboxes shown in the form.
function cleanAntiCheating(input) {
  const raw = input && typeof input === "object" ? input : {};
  const requireCamera = raw.requireCamera === true;
  const requireMicrophone = requireCamera && raw.requireMicrophone === true;
  const allowCameraOnly = requireMicrophone && raw.allowCameraOnly === true;
  return { requireCamera, requireMicrophone, allowCameraOnly };
}

// Camera monitoring is teacher-only and optional. Sanitising here means a
// student can never turn it on, change a timeout or rewrite the warning text,
// even if they call a teacher route with a crafted JSON body.
function cleanCameraMonitoring(input) {
  const raw = input && typeof input === "object" ? input : {};
  const bool = (value, fallback) => typeof value === "boolean" ? value : fallback;
  let timeout = Number(raw.faceMissingTimeout);
  if (!Number.isFinite(timeout)) timeout = 5;
  timeout = Math.min(120, Math.max(1, Math.round(timeout)));
  const warningMessage = String(raw.warningMessage == null ? "" : raw.warningMessage)
    .trim().slice(0, 300) || "Please stay in front of your camera.";
  const config = {
    enabled: bool(raw.enabled, false),
    requireCamera: bool(raw.requireCamera, true),
    faceDetectionEnabled: bool(raw.faceDetectionEnabled, true),
    allowSingleFace: bool(raw.allowSingleFace, true),
    faceMissingTimeout: timeout,
    multipleFaceDetection: bool(raw.multipleFaceDetection, true),
    autoSubmitOnFaceMissing: bool(raw.autoSubmitOnFaceMissing, false),
    allowCameraReconnection: bool(raw.allowCameraReconnection, false),
    warningMessage: warningMessage
  };
  if (!config.faceDetectionEnabled) {
    config.allowSingleFace = false;
    config.multipleFaceDetection = false;
    config.autoSubmitOnFaceMissing = false;
  }
  if (!config.multipleFaceDetection) config.allowSingleFace = false;
  return config;
}

function monitoringOf(test) {
  return cleanCameraMonitoring(test && test.cameraMonitoring);
}

// Only a teacher can save this per-test question rule. Anything other than a
// literal true keeps the existing behaviour for older clients and documents.
function cleanDisableQuestionCopying(input) {
  return input === true;
}

function incidentDescription(type) {
  if (type === "face_missing") return "Your face was not detected in front of the camera.";
  if (type === "multiple_faces") return "More than one face was detected in front of the camera.";
  if (type === "camera_disconnected") return "The camera was disconnected or permission was revoked.";
  if (type === "auto_submitted") return "The test was submitted automatically by the monitoring policy.";
  return "A camera monitoring incident was recorded.";
}

// Shared guard for the three student monitoring routes. It never lets a
// student change the teacher's settings and never opens a finished test again.
async function studentMonitoringContext(req, res) {
  const test = await Test.findById(req.params.id);
  if (!test) {
    res.status(404).json({ message: "Test not found" });
    return null;
  }
  if (!canStudentSee(test, req.user)) {
    res.status(403).json({ message: "Test is not available to your school or class" });
    return null;
  }
  const settings = monitoringOf(test);
  if (!settings.enabled) {
    res.status(400).json({ message: "Camera monitoring is not enabled for this test" });
    return null;
  }
  const attempt = await Attempt.findOne({ testId: test._id, studentId: req.user.id });
  if (attempt) {
    res.status(403).json({ message: "You have already taken this test" });
    return null;
  }
  return { test: test, settings: settings };
}

// A test is only stored when every required field is filled. The UI runs the
// same checks, but the API must enforce them too.
function validateDraft(body, questions) {
  if (!String(body.title || "").trim()) return "Test name is required";
  if (!String(body.subject || "").trim()) return "Subject / Class is required";
  if (!(Number(body.durationMinutes) > 0)) return "Duration must be at least 1 minute";
  if (!questions.length) return "Test must have at least 1 question";
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    if (!q.text) return `Question ${i + 1}: text is required`;
    if (q.options.length < 2) return `Question ${i + 1}: add at least 2 options`;
    if (q.options.some(option => !option)) return `Question ${i + 1}: fill every option`;
    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.options.length) {
      return `Question ${i + 1}: select the correct answer`;
    }
    if (!(q.points > 0)) return `Question ${i + 1}: points must be at least 1`;
  }
  return null;
}

function ownTest(id, teacherId) {
  return Test.findOne({ _id: id, teacherId: teacherId });
}

// Works for both a plain ObjectId and a populated test document.
function testIdOf(attempt) {
  if (!attempt.testId) return "";
  return attempt.testId._id ? attempt.testId._id.toString() : attempt.testId.toString();
}

// Upload a prepared file (PDF, Word, Excel, TXT or JSON) and return a form draft.
// Nothing is saved yet: the teacher reviews the filled form and saves it.
router.post("/upload", requireRole("teacher"), (req, res, next) => {
  upload.single("file")(req, res, (err) => {
    if (err) return res.status(400).json({ message: err.message });
    next();
  });
}, async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ message: "Choose a file to upload" });
    const draft = await parseTestFile(req.file);
    res.json({
      message: `Loaded ${draft.questions.length} question(s) from ${req.file.originalname}`,
      test: draft
    });
  } catch (e) {
    res.status(400).json({ message: e.message });
  }
});

// Create a test (teacher only).
router.post("/", requireRole("teacher"), async (req, res) => {
  try {
    const { title, subject, description, durationMinutes, publish } = req.body;
    const questions = cleanQuestions(req.body.questions);
    const antiCheating = cleanAntiCheating(req.body.antiCheating);
    const cameraMonitoring = cleanCameraMonitoring(req.body.cameraMonitoring);
    const problem = validateDraft(req.body, questions);
    if (problem) return res.status(400).json({ message: problem });
    const audience = normalizeAudience(req.body, req.user);
    if (audience.error) return res.status(400).json({ message: audience.error });
    if (publish === true && !audience.classes.length) {
      return res.status(400).json({ message: "Select at least one class to publish this test to" });
    }

    const test = await Test.create({
      title: String(title).trim(),
      subject: String(subject || "").trim(),
      description: String(description || "").trim(),
      teacherId: req.user.id,
      audienceSchool: audience.school,
      audienceClasses: audience.classes,
      questions: questions,
      durationMinutes: Math.max(1, Number(durationMinutes) || 30),
      antiCheating: antiCheating,
      cameraMonitoring: cameraMonitoring,
      disableQuestionCopying: cleanDisableQuestionCopying(req.body.disableQuestionCopying),
      published: publish === true
    });
    res.status(201).json({ message: "Test created", test: test });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// List tests. Teachers see their own, students see published tests.
router.get("/", async (req, res) => {
  try {
    const where = req.user.role === "teacher"
      ? { teacherId: req.user.id }
      : studentTestWhere(req.user);
    const tests = await Test.find(where).sort({ createdAt: -1 });
    const myAttempts = req.user.role === "student"
      ? await Attempt.find({ studentId: req.user.id }).sort({ submittedAt: 1 })
      : [];

    const list = [];
    for (const test of tests) {
      const item = test.toObject();
      if (req.user.role === "teacher") {
        // One score per student, even if older data has more attempts.
        const seen = new Set();
        const scores = [];
        const all = await Attempt.find({ testId: test._id }).sort({ submittedAt: 1 });
        for (const a of all) {
          const id = a.studentId.toString();
          if (seen.has(id)) continue;
          seen.add(id);
          scores.push(a);
        }
        item.attemptCount = scores.length;
        item.averagePercentage = scores.length
          ? Math.round(scores.reduce((sum, a) => sum + a.percentage, 0) / scores.length)
          : 0;
        item.bestPercentage = scores.length
          ? Math.max(...scores.map(a => a.percentage))
          : 0;
      } else {
        // Students must not see which answer is correct.
        for (const q of item.questions) delete q.correctIndex;
        // One attempt per test. Oldest first keeps the first match if older data has more.
        let first = null;
        for (const a of myAttempts) {
          if (testIdOf(a) === test._id.toString()) { first = a; break; }
        }
        item.myAttempt = first;
      }
      list.push(item);
    }
    res.json(list);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Get one test.
router.get("/:id", async (req, res) => {
  try {
    const test = await Test.findById(req.params.id);
    if (!test) return res.status(404).json({ message: "Test not found" });

    if (req.user.role === "teacher") {
      if (test.teacherId.toString() !== req.user.id) return res.status(403).json({ message: "You do not own this test" });
      return res.json(test.toObject());
    }

    if (!canStudentSee(test, req.user)) return res.status(403).json({ message: "Test is not available to your school or class" });
    const item = test.toObject();
    for (const q of item.questions) delete q.correctIndex;
    const mine = await Attempt.find({ testId: test._id, studentId: req.user.id }).sort({ submittedAt: 1 });
    item.myAttempt = mine.length ? mine[0] : null;
    res.json(item);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Read only the teacher's monitoring rules. No questions or answers are sent.
router.get("/:id/monitoring", async (req, res) => {
  try {
    const test = await Test.findById(req.params.id);
    if (!test) return res.status(404).json({ message: "Test not found" });
    if (req.user.role === "teacher") {
      if (test.teacherId.toString() !== req.user.id) return res.status(403).json({ message: "You do not own this test" });
    } else if (!canStudentSee(test, req.user)) {
      return res.status(403).json({ message: "Test is not available to your school or class" });
    }
    res.json({ testId: test._id, title: test.title, cameraMonitoring: monitoringOf(test) });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Student opens a monitored exam: create or refresh one session per test.
router.post("/:id/monitoring/session", requireRole("student"), async (req, res) => {
  try {
    const context = await studentMonitoringContext(req, res);
    if (!context) return;
    let session = await MonitoringSession.findOne({ testId: context.test._id, studentId: req.user.id });
    if (session && ["completed", "auto_submitted", "abandoned"].includes(session.status)) {
      return res.status(403).json({ message: "This exam session has already ended" });
    }
    if (session) {
      session.lastSeen = new Date();
      if (session.status === "auto_submit_required") session.status = "warning";
      await session.save();
    } else {
      session = await MonitoringSession.create({
        testId: context.test._id,
        studentId: req.user.id,
        warningMessage: context.settings.warningMessage
      });
    }
    res.status(201).json({
      sessionId: session._id,
      cameraMonitoring: context.settings,
      status: session.status
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// The exam view refreshes this while it is open; the teacher dashboard uses
// lastSeen to decide who is currently taking the test.
router.post("/:id/monitoring/heartbeat", requireRole("student"), async (req, res) => {
  try {
    const context = await studentMonitoringContext(req, res);
    if (!context) return;
    const session = await MonitoringSession.findOne({ testId: context.test._id, studentId: req.user.id });
    if (!session) return res.status(404).json({ message: "Monitoring session not found" });
    if (["in_progress", "warning"].includes(req.body.status)) session.status = req.body.status;
    session.lastSeen = new Date();
    await session.save();
    res.json({ ok: true });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Report one sustained incident. The server decides what the policy does; the
// browser never chooses to submit automatically on its own.
router.post("/:id/monitoring/incident", requireRole("student"), async (req, res) => {
  try {
    const context = await studentMonitoringContext(req, res);
    if (!context) return;
    const settings = context.settings;
    const incidentType = req.body.incidentType;
    const reportable = ["face_missing", "multiple_faces", "camera_disconnected"];
    if (!reportable.includes(incidentType)) return res.status(400).json({ message: "Unknown incident type" });
    if (incidentType === "face_missing" && !settings.faceDetectionEnabled) {
      return res.status(400).json({ message: "Face detection is not enabled for this test" });
    }
    if (incidentType === "multiple_faces" && (!settings.multipleFaceDetection || !settings.allowSingleFace)) {
      return res.status(400).json({ message: "Multiple face detection is not enabled for this test" });
    }
    const duration = Number(req.body.durationSeconds);
    if (!Number.isFinite(duration) || duration < 0) return res.status(400).json({ message: "Invalid incident duration" });

    const session = await MonitoringSession.findOne({ testId: context.test._id, studentId: req.user.id });
    if (!session) return res.status(404).json({ message: "Monitoring session not found" });
    if (["auto_submit_required", "auto_submitted", "completed"].includes(session.status)) {
      return res.status(403).json({ message: "This exam session has already ended" });
    }

    session.lastSeen = new Date();
    if (duration < settings.faceMissingTimeout) {
      await session.save();
      return res.json({
        action: "none",
        remainingSeconds: Math.ceil(settings.faceMissingTimeout - duration),
        warningMessage: settings.warningMessage
      });
    }

    const reason = incidentDescription(incidentType);
    const auto = settings.autoSubmitOnFaceMissing === true;
    const incident = await MonitoringIncident.create({
      testId: context.test._id,
      studentId: req.user.id,
      sessionId: session._id,
      incidentType: incidentType,
      incidentDescription: reason,
      examinationStatus: auto ? "auto_submit_required" : "warning",
      durationSeconds: Math.round(duration)
    });
    session.warningCount += 1;
    session.warningMessage = settings.warningMessage;
    session.status = auto ? "auto_submit_required" : "warning";
    if (auto) session.autoSubmitReason = reason;
    await session.save();

    res.status(201).json({
      action: auto ? "auto_submit" : "record_only",
      reason: reason,
      warningMessage: settings.warningMessage,
      incidentId: incident._id
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Update a test (teacher only).
router.put("/:id", requireRole("teacher"), async (req, res) => {
  try {
    const test = await ownTest(req.params.id, req.user.id);
    if (!test) return res.status(404).json({ message: "Test not found in your account" });
    const { title, subject, description, durationMinutes, publish } = req.body;
    const questions = cleanQuestions(req.body.questions);
    const antiCheating = cleanAntiCheating(req.body.antiCheating);
    const cameraMonitoring = cleanCameraMonitoring(req.body.cameraMonitoring);
    const problem = validateDraft(req.body, questions);
    if (problem) return res.status(400).json({ message: problem });
    const audience = normalizeAudience(req.body, req.user);
    if (audience.error) return res.status(400).json({ message: audience.error });
    if (publish === true && !audience.classes.length) {
      return res.status(400).json({ message: "Select at least one class to publish this test to" });
    }

    test.title = String(title).trim();
    test.subject = String(subject).trim();
    test.description = String(description || "").trim();
    test.questions = questions;
    test.audienceSchool = audience.school;
    test.audienceClasses = audience.classes;
    test.durationMinutes = Math.max(1, Number(durationMinutes) || test.durationMinutes);
    test.antiCheating = antiCheating;
    test.cameraMonitoring = cameraMonitoring;
    test.disableQuestionCopying = cleanDisableQuestionCopying(req.body.disableQuestionCopying);
    if (typeof publish === "boolean") test.published = publish;
    await test.save();
    res.json({ message: "Test updated", test: test });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Publish or unpublish (teacher only).
router.patch("/:id/publish", requireRole("teacher"), async (req, res) => {
  try {
    const test = await ownTest(req.params.id, req.user.id);
    if (!test) return res.status(404).json({ message: "Test not found in your account" });
    test.published = req.body.published === true;
    if (test.published && isLegacy(test)) {
      const audience = normalizeAudience({}, req.user, { useTeacherClasses: true });
      if (audience.error) return res.status(400).json({ message: audience.error });
      test.audienceSchool = audience.school;
      test.audienceClasses = audience.classes;
    }
    await test.save();
    res.json({ message: test.published ? "Test is now available to students" : "Test is not available", published: test.published });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Delete a test and its scores (teacher only).
router.delete("/:id", requireRole("teacher"), async (req, res) => {
  try {
    const test = await Test.findOneAndDelete({ _id: req.params.id, teacherId: req.user.id });
    if (!test) return res.status(404).json({ message: "Test not found in your account" });
    await Attempt.deleteMany({ testId: test._id });
    await MonitoringSession.deleteMany({ testId: test._id });
    await MonitoringIncident.deleteMany({ testId: test._id });
    res.json({ message: "Test, scores and monitoring history were deleted" });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Student submits a test. The server grades it.
router.post("/:id/submit", requireRole("student"), async (req, res) => {
  try {
    const test = await Test.findById(req.params.id);
    if (!test) return res.status(404).json({ message: "Test not found" });
    if (!canStudentSee(test, req.user)) return res.status(403).json({ message: "Test is not available to your school or class" });

    // Automatic submission is only accepted after the server-side monitoring
    // policy has approved it. A student cannot send autoSubmitted: true by hand.
    const settings = monitoringOf(test);
    const autoRequested = req.body.autoSubmitted === true;
    let session = null;
    if (settings.enabled) {
      session = await MonitoringSession.findOne({ testId: test._id, studentId: req.user.id });
      if (autoRequested) {
        if (!settings.autoSubmitOnFaceMissing) {
          return res.status(403).json({ message: "Automatic submission is not enabled for this test" });
        }
        if (!session || session.status !== "auto_submit_required") {
          return res.status(403).json({ message: "Automatic submission was not approved by the monitoring policy" });
        }
      }
    } else if (autoRequested) {
      return res.status(400).json({ message: "Camera monitoring is not enabled for this test" });
    }

    // A student takes each test only once.
    const already = await Attempt.findOne({ testId: test._id, studentId: req.user.id });
    if (already) return res.status(403).json({ message: "You have already taken this test" });

    const answers = Array.isArray(req.body.answers) ? req.body.answers : [];
    const savedAnswers = [];
    const review = [];
    let score = 0;
    let totalPoints = 0;
    let correctCount = 0;

    test.questions.forEach((q, i) => {
      const points = Number(q.points) || 1;
      const given = Number(answers[i]);
      const chosen = Number.isInteger(given) ? given : -1;
      const correct = chosen === q.correctIndex;
      totalPoints += points;
      if (correct) { score += points; correctCount++; }
      savedAnswers.push(chosen);
      review.push({
        question: i + 1,
        text: q.text,
        options: q.options,
        given: chosen,
        correctIndex: q.correctIndex,
        correct: correct,
        points: points,
        earned: correct ? points : 0
      });
    });

    const percentage = totalPoints ? Math.round((score / totalPoints) * 100) : 0;

    const incidents = session
      ? await MonitoringIncident.find({ sessionId: session._id }).select("_id")
      : [];

    // Answers are written with the attempt in one operation, so an automatic
    // submission can never finish before the answers have been saved.
    const attempt = await Attempt.create({
      testId: test._id,
      studentId: req.user.id,
      answers: savedAnswers,
      score: score,
      totalPoints: totalPoints,
      correctCount: correctCount,
      percentage: percentage,
      durationSeconds: Math.max(0, Number(req.body.durationSeconds) || 0),
      review: review,
      autoSubmitted: autoRequested,
      autoSubmitReason: autoRequested ? (session.autoSubmitReason || "Monitoring policy") : "",
      monitoringIncidents: incidents.map(incident => incident._id)
    });

    if (session) {
      session.status = autoRequested ? "auto_submitted" : "completed";
      session.endedAt = new Date();
      await session.save();
      await MonitoringIncident.updateMany(
        { sessionId: session._id },
        { $set: { examinationStatus: autoRequested ? "auto_submitted" : "completed" } }
      );
    }

    res.status(201).json({
      message: "Test submitted and graded",
      result: {
        attemptId: attempt._id,
        testTitle: test.title,
        score: score,
        totalPoints: totalPoints,
        correctCount: correctCount,
        questionCount: test.questions.length,
        percentage: percentage,
        submittedAt: attempt.submittedAt,
        autoSubmitted: attempt.autoSubmitted,
        autoSubmitReason: attempt.autoSubmitReason
      },
      review: review
    });
  } catch (e) {
    // The unique (testId, studentId) index closes the race between two quick
    // submits, for example a timer submit and a monitoring auto-submit.
    if (e && e.code === 11000) return res.status(403).json({ message: "You have already taken this test" });
    res.status(500).json({ message: e.message });
  }
});

// All attempts of the logged-in student.
router.get("/mine/all", requireRole("student"), async (req, res) => {
  try {
    const all = await Attempt.find({ studentId: req.user.id })
      .populate("testId", "title subject")
      .sort({ submittedAt: 1 });

    // One score per test. If older data has more, keep the first, then show newest first.
    const attempts = [];
    for (const a of all) {
      const id = testIdOf(a);
      const already = attempts.find(x => testIdOf(x) === id);
      if (!already) attempts.push(a);
    }
    attempts.sort((a, b) => b.submittedAt - a.submittedAt);
    res.json(attempts);
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
```

---

## backend\api\results.js

```js
const express = require("express");
const Test = require("../models/Test");
const Attempt = require("../models/Attempt");
const User = require("../models/User");
const XLSX = require("xlsx");
const PDFDocument = require("pdfkit");
const {
  canStudentSee,
  audienceMatches,
  allowedStudentsWhere,
  studentTestWhere
} = require("../lib/audience");

const router = express.Router();
router.use(require("../lib/auth").requireAuth);

// Rankings are for teachers only. Students keep their own scores in
// "My scores" and no longer have a leaderboard tab.
router.use((req, res, next) => {
  if (req.user.role !== "teacher") {
    return res.status(403).json({ message: "Leaderboard is available to teachers only" });
  }
  next();
});

function teacherScope(user) {
  if (user.role !== "teacher") return null;
  return {
    school: user.school || "",
    classes: user.classes || []
  };
}

// Overall ranking for teachers: only their own tests, and only students who
// actually took those tests and match the class checkboxes on each test.
// For each student we keep the first attempt on each test.
router.get("/overview", async (req, res) => {
  try {
    const isTeacher = req.user.role === "teacher";
    const where = isTeacher ? { teacherId: req.user.id } : studentTestWhere(req.user);
    const tests = await Test.find(where).select("_id title subject audienceSchool audienceClasses");
    const testMap = new Map(tests.map(t => [t._id.toString(), t]));
    const attempts = await Attempt.find({ testId: { $in: tests.map(t => t._id) } }).sort({ submittedAt: 1 });
    const allStudents = await User.find({ role: "student" }).select("name code school className");
    const studentMap = new Map(allStudents.map(s => [s._id.toString(), s]));

    let students = allStudents;
    if (isTeacher) {
      // A teacher sees the scores of students who took their tests. Older
      // tests with no class checkboxes count every student who attempted them.
      const ids = new Set();
      for (const attempt of attempts) {
        const student = studentMap.get(attempt.studentId.toString());
        const test = testMap.get(attempt.testId.toString());
        if (!student || !test) continue;
        if (audienceMatches(test, student)) ids.add(student._id.toString());
      }
      students = allStudents.filter(student => ids.has(student._id.toString()));
    }

    const rows = [];
    for (const student of students) {
      let totalScore = 0;
      let totalPossible = 0;
      let percentSum = 0;
      let testsTaken = 0;

      for (const test of tests) {
        if (isTeacher && !audienceMatches(test, student)) continue;
        let first = null;
        for (const attempt of attempts) {
          if (attempt.studentId.toString() !== student._id.toString()) continue;
          if (attempt.testId.toString() !== test._id.toString()) continue;
          if (!first || new Date(attempt.submittedAt) < new Date(first.submittedAt)) first = attempt;
        }
        if (first) {
          totalScore += first.score;
          totalPossible += first.totalPoints;
          percentSum += first.percentage;
          testsTaken++;
        }
      }

      // Teachers only list students who have a score to show.
      if (isTeacher && !testsTaken) continue;

      rows.push({
        studentId: student._id.toString(),
        name: student.name,
        code: student.code || "",
        school: student.school || "",
        className: student.className || "",
        testsTaken: testsTaken,
        totalScore: totalScore,
        totalPossible: totalPossible,
        average: testsTaken ? Math.round(percentSum / testsTaken) : 0
      });
    }

    rows.sort((a, b) =>
      b.average - a.average ||
      b.totalScore - a.totalScore ||
      a.name.localeCompare(b.name)
    );
    for (let i = 0; i < rows.length; i++) rows[i].rank = i + 1;

    res.json({
      rows: rows,
      testCount: tests.length,
      scope: teacherScope(req.user)
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// ---------------------------------------------------------------------------
// Teacher export. It reuses the exact ranking rules of the two leaderboard
// views above, so a downloaded row is the row the teacher can see on screen.
// Only the teacher's own tests/students are queried, and no new score data is
// invented. XLSX/CSV are produced with the existing xlsx dependency; PDF with
// pdfkit. The files are streamed as attachments, never stored on the server.
// ---------------------------------------------------------------------------

const EXPORT_HEADERS = [
  "Rank", "Student full name", "Student identification code", "School", "Class",
  "Test title", "Subject", "Total marks", "Obtained marks", "Percentage", "Completion date"
];

const EXPORT_RANGES = {
  top5: { limit: 5, label: "Top 5" },
  top10: { limit: 10, label: "Top 10" },
  top20: { limit: 20, label: "Top 20" },
  all: { limit: Infinity, label: "All ranked students" }
};

function formatExportDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";
  return date.toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

function safeFileName(value) {
  return String(value || "").replace(/[^a-z0-9_-]+/gi, "_").replace(/^_+|_+$/g, "").slice(0, 60) || "export";
}

function buildExportSheet(selectedRows, meta) {
  const data = [
    ["Top Performing Students"],
    [`${meta.systemName}${meta.schoolName ? " Â· " + meta.schoolName : ""}`],
    [`Date generated: ${meta.generatedAt}`, `Selected range: ${meta.rangeLabel}`],
    [],
    EXPORT_HEADERS,
    ...selectedRows.map(row => [
      row.rank, row.name, row.code, row.school, row.className, row.testTitle,
      row.subject, row.totalPoints, row.score, `${row.percentage}%`, row.submittedAt
    ]),
    [],
    [`Generated by ${meta.systemName} Â· Confidential Â· Teacher review only`]
  ];
  const worksheet = XLSX.utils.aoa_to_sheet(data);
  const lastColumn = EXPORT_HEADERS.length - 1;
  worksheet["!merges"] = [
    { s: { r: 0, c: 0 }, e: { r: 0, c: lastColumn } },
    { s: { r: 1, c: 0 }, e: { r: 1, c: lastColumn } },
    { s: { r: data.length - 1, c: 0 }, e: { r: data.length - 1, c: lastColumn } }
  ];
  worksheet["!cols"] = [8, 24, 22, 18, 12, 26, 16, 12, 14, 12, 24].map(wch => ({ wch }));

  // SheetJS community edition writes these basic styles; if a reader ignores
  // them the values and the header/footer rows remain fully readable.
  const navyFill = { fgColor: { rgb: "14213D" } };
  for (let column = 0; column <= lastColumn; column++) {
    const headerCell = worksheet[XLSX.utils.encode_cell({ r: 4, c: column })];
    if (headerCell) {
      headerCell.s = {
        font: { bold: true, color: { rgb: "FFFFFF" } },
        fill: navyFill,
        alignment: { horizontal: "center", vertical: "center", wrapText: true }
      };
    }
  }
  const titleCell = worksheet["A1"];
  if (titleCell) titleCell.s = { font: { bold: true, size: 16, color: { rgb: "14213D" } } };
  const footerCell = worksheet[XLSX.utils.encode_cell({ r: data.length - 1, c: 0 })];
  if (footerCell) footerCell.s = { font: { italic: true, color: { rgb: "64748B" } } };

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, "Top Performing Students");
  return workbook;
}

function buildExportPdf(selectedRows, meta) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      autoFirstPage: false,
      size: "A4",
      layout: "landscape",
      margin: 42,
      info: { Title: "Top Performing Students", Author: meta.systemName, Subject: meta.rangeLabel }
    });
    const chunks = [];
    let pageNumber = 0;
    // autoFirstPage is off so the chrome listener also decorates page one;
    // the explicit page is not created until that listener is attached.
    const left = 42;
    const right = 42;
    let contentWidth = 0;
    let widths = [];

    doc.on("data", chunk => chunks.push(chunk));
    doc.on("error", reject);
    doc.on("pageAdded", () => {
      pageNumber += 1;
      contentWidth = doc.page.width - left - right;
      const weights = [38, 138, 82, 96, 68, 122, 78, 52, 58, 48, 100];
      const totalWeight = weights.reduce((sum, value) => sum + value, 0);
      widths = weights.map(value => (value / totalWeight) * contentWidth);
      doc.font("Helvetica-Bold").fontSize(14).fillColor("#14213D")
        .text("Top Performing Students", left, 20, { width: contentWidth, align: "left" });
      doc.font("Helvetica").fontSize(8).fillColor("#64748B")
        .text(`${meta.systemName}${meta.schoolName ? " Â· " + meta.schoolName : ""}`, left, 40, { width: contentWidth, align: "left" })
        .text(`Generated: ${meta.generatedAt}    |    Selected range: ${meta.rangeLabel}`, left, 52, { width: contentWidth, align: "left" });
      doc.moveTo(left, 66).lineTo(left + contentWidth, 66).strokeColor("#E2E8F0").lineWidth(0.7).stroke();
      // Keep the footer inside the printable margins: text below them would
      // make PDFKit start a new page (and re-enter this listener).
      const footerY = doc.page.height - doc.page.margins.bottom - 12;
      doc.font("Helvetica").fontSize(7.5).fillColor("#64748B")
        .text(`Generated by ${meta.systemName} Â· Confidential Â· Teacher review only Â· Page ${pageNumber}`,
          left, footerY, { width: contentWidth, height: 12, ellipsis: true, align: "center" });
      doc.y = 78;
    });

    function tableHeader() {
      const y = doc.y;
      doc.rect(left, y, contentWidth, 19).fill("#14213D");
      let x = left;
      doc.font("Helvetica-Bold").fontSize(7).fillColor("#FFFFFF");
      EXPORT_HEADERS.forEach((header, index) => {
        doc.text(header, x + 3, y + 6, { width: widths[index] - 6, height: 9, ellipsis: true, align: "center" });
        x += widths[index];
      });
      doc.y = y + 19;
      doc.font("Helvetica").fontSize(7).fillColor("#1E293B");
    }

    try {
      doc.addPage();
      tableHeader();
      if (!selectedRows.length) {
        doc.font("Helvetica").fontSize(10).fillColor("#64748B")
          .text("No ranked students are available for this selection.", left, doc.y + 16, { width: contentWidth });
      }
      selectedRows.forEach((row, index) => {
        const rowHeight = 22;
        if (doc.y + rowHeight > doc.page.height - 48) {
          doc.addPage();
          tableHeader();
        }
        const y = doc.y;
        if (index % 2 === 1) doc.rect(left, y, contentWidth, rowHeight).fill("#F8FAFC");
        const values = [
          String(row.rank), row.name, row.code || "-", row.school || "-", row.className || "-",
          row.testTitle, row.subject || "-", String(row.totalPoints), String(row.score),
          `${row.percentage}%`, row.submittedAt
        ];
        let x = left;
        doc.font("Helvetica").fontSize(7).fillColor("#1E293B");
        values.forEach((value, column) => {
          const align = column === 0 || column >= 7 ? "center" : "left";
          doc.text(String(value), x + 3, y + 6, { width: widths[column] - 6, height: 12, ellipsis: true, align });
          x += widths[column];
        });
        doc.moveTo(left, y + rowHeight).lineTo(left + contentWidth, y + rowHeight)
          .strokeColor("#E2E8F0").lineWidth(0.5).stroke();
        doc.y = y + rowHeight;
      });
      doc.end();
    } catch (error) {
      reject(error);
    }
    doc.on("end", () => resolve(Buffer.concat(chunks)));
  });
}

router.get("/export", async (req, res) => {
  try {
    const format = String(req.query.format || "xlsx").toLowerCase();
    if (!["xlsx", "csv", "pdf"].includes(format)) {
      return res.status(400).json({ message: "Unsupported export format" });
    }
    const rangeKey = String(req.query.range || "top10").toLowerCase();
    const range = EXPORT_RANGES[rangeKey];
    if (!range) return res.status(400).json({ message: "Unsupported export range" });

    const testId = req.query.testId;
    const systemName = "HD SCORES";
    let schoolName = req.user.school || "";
    let scopeLabel = "All ranked tests";
    let rows = [];

    if (testId) {
      const test = await Test.findOne({ _id: testId, teacherId: req.user.id });
      if (!test) return res.status(404).json({ message: "Test not found in your account" });
      schoolName = test.audienceSchool || schoolName;
      scopeLabel = test.title;
      const allowed = await User.find(allowedStudentsWhere(test)).select("_id");
      const allowedIds = new Set(allowed.map(student => String(student._id)));
      const attempts = await Attempt.find({ testId: test._id })
        .populate("studentId", "name code school className")
        .sort({ submittedAt: 1 })
        .lean();
      const seen = new Set();
      for (const attempt of attempts) {
        if (!attempt.studentId) continue;
        const id = String(attempt.studentId._id);
        if (!allowedIds.has(id) || !audienceMatches(test, attempt.studentId) || seen.has(id)) continue;
        seen.add(id);
        rows.push({
          rank: rows.length + 1,
          name: attempt.studentId.name || "",
          code: attempt.studentId.code || "",
          school: attempt.studentId.school || "",
          className: attempt.studentId.className || "",
          testTitle: test.title,
          subject: test.subject || "",
          totalPoints: attempt.totalPoints,
          score: attempt.score,
          percentage: attempt.percentage,
          submittedAt: formatExportDate(attempt.submittedAt)
        });
      }
    } else {
      const tests = await Test.find({ teacherId: req.user.id })
        .select("_id title subject audienceSchool audienceClasses");
      const testMap = new Map(tests.map(test => [String(test._id), test]));
      const attempts = await Attempt.find({ testId: { $in: tests.map(test => test._id) } })
        .sort({ submittedAt: 1 });
      const students = await User.find({ role: "student" }).select("name code school className");
      const studentMap = new Map(students.map(student => [String(student._id), student]));
      const totals = new Map();
      for (const student of students) {
        let totalScore = 0;
        let totalPossible = 0;
        let percentSum = 0;
        let testsTaken = 0;
        let latest = null;
        for (const test of tests) {
          if (!audienceMatches(test, student)) continue;
          let first = null;
          for (const attempt of attempts) {
            if (String(attempt.studentId) !== String(student._id)) continue;
            if (String(attempt.testId) !== String(test._id)) continue;
            if (!first || new Date(attempt.submittedAt) < new Date(first.submittedAt)) first = attempt;
          }
          if (!first) continue;
          totalScore += first.score;
          totalPossible += first.totalPoints;
          percentSum += first.percentage;
          testsTaken++;
          if (!latest || new Date(first.submittedAt) > new Date(latest)) latest = first.submittedAt;
        }
        if (!testsTaken) continue;
        totals.set(String(student._id), {
          student, totalScore, totalPossible,
          average: Math.round(percentSum / testsTaken), latest
        });
      }
      const ranked = Array.from(totals.values()).sort((a, b) =>
        b.average - a.average || b.totalScore - a.totalScore || a.student.name.localeCompare(b.student.name)
      );
      ranked.forEach((entry, index) => {
        rows.push({
          rank: index + 1,
          name: entry.student.name || "",
          code: entry.student.code || "",
          school: entry.student.school || "",
          className: entry.student.className || "",
          testTitle: scopeLabel,
          subject: "-",
          totalPoints: entry.totalPossible,
          score: entry.totalScore,
          percentage: entry.average,
          submittedAt: formatExportDate(entry.latest)
        });
      });
    }

    const selectedRows = Number.isFinite(range.limit) ? rows.slice(0, range.limit) : rows;
    const meta = {
      systemName,
      schoolName,
      generatedAt: formatExportDate(new Date()),
      rangeLabel: range.label
    };
    const fileName = `Top_Performing_Students_${safeFileName(scopeLabel)}_${rangeKey}_${new Date().toISOString().slice(0, 10)}`;
    let buffer;
    if (format === "pdf") {
      buffer = await buildExportPdf(selectedRows, meta);
    } else {
      const workbook = buildExportSheet(selectedRows, meta);
      buffer = XLSX.write(workbook, { bookType: format, type: "buffer" });
    }

    const contentTypes = {
      xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      csv: "text/csv; charset=utf-8",
      pdf: "application/pdf"
    };
    res.setHeader("Content-Type", contentTypes[format]);
    res.setHeader("Content-Disposition", `attachment; filename="${fileName}.${format}"`);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).send(buffer);
  } catch (e) {
    if (!res.headersSent) return res.status(500).json({ message: e.message });
    res.end();
  }
});

// Students allowed to take one test, based only on the class checkboxes set on
// that test. This list deliberately carries no scores: it is separate from the
// per-test ranking table. Teachers only, and only for their own tests.
router.get("/:testId/eligible", async (req, res) => {
  try {
    const test = await Test.findById(req.params.testId);
    if (!test) return res.status(404).json({ message: "Test not found" });
    if (test.teacherId.toString() !== req.user.id) {
      return res.status(403).json({ message: "You do not own this test" });
    }

    const students = await User.find(allowedStudentsWhere(test))
      .select("name code school className")
      .sort({ className: 1, name: 1 });

    res.json({
      test: { id: test._id.toString(), title: test.title },
      scope: { school: test.audienceSchool || "", classes: test.audienceClasses || [] },
      rows: students.map(student => ({
        studentId: student._id.toString(),
        name: student.name,
        code: student.code || "",
        className: student.className || "",
        school: student.school || ""
      }))
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Ranking for one test. Only the first attempt of each student is counted.
router.get("/:testId", async (req, res) => {
  try {
    const test = await Test.findById(req.params.testId);
    if (!test) return res.status(404).json({ message: "Test not found" });
    if (req.user.role === "teacher" && test.teacherId.toString() !== req.user.id) {
      return res.status(403).json({ message: "You do not own this test" });
    }
    if (req.user.role === "student" && !canStudentSee(test, req.user)) {
      return res.status(403).json({ message: "Test is not available to your school or class" });
    }

    // The teacher's board follows the class checkboxes on the test itself,
    // not the teacher profile. This keeps scores visible even for older tests.
    let allowedStudentIds = null;
    if (req.user.role === "teacher") {
      const allowed = await User.find(allowedStudentsWhere(test)).select("_id");
      allowedStudentIds = new Set(allowed.map(student => student._id.toString()));
    }

    const attempts = await Attempt.find({ testId: test._id })
      .populate("studentId", "name code school className")
      .sort({ submittedAt: 1 });

    const rows = [];
    for (const attempt of attempts) {
      if (!attempt.studentId) continue;
      const id = attempt.studentId._id.toString();
      if (allowedStudentIds && !allowedStudentIds.has(id)) continue;
      if (req.user.role === "teacher" && !audienceMatches(test, attempt.studentId)) continue;
      const alreadyAdded = rows.find(r => r.studentId === id);
      if (alreadyAdded) continue;
      rows.push({
        studentId: id,
        name: attempt.studentId.name,
        code: attempt.studentId.code || "",
        school: attempt.studentId.school || "",
        className: attempt.studentId.className || "",
        score: attempt.score,
        totalPoints: attempt.totalPoints,
        percentage: attempt.percentage,
        correctCount: attempt.correctCount,
        submittedAt: attempt.submittedAt
      });
    }
    for (let i = 0; i < rows.length; i++) rows[i].rank = i + 1;

    let totalPoints = 0;
    for (const q of test.questions) totalPoints += Number(q.points) || 1;

    res.json({
      test: {
        id: test._id.toString(),
        title: test.title,
        subject: test.subject,
        totalPoints: totalPoints,
        questionCount: test.questions.length,
        published: test.published
      },
      rows: rows,
      attemptedCount: rows.length,
      scope: req.user.role === "teacher"
        ? { school: test.audienceSchool || "", classes: test.audienceClasses || [] }
        : null
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
```

---

## backend\api\monitoring.js

```js
const express = require("express");
const Test = require("../models/Test");
const Attempt = require("../models/Attempt");
const MonitoringSession = require("../models/MonitoringSession");
const MonitoringIncident = require("../models/MonitoringIncident");
const { requireAuth, requireRole } = require("../lib/auth");

const router = express.Router();
// Monitoring history belongs to the teacher who owns the test. The role guard
// is router-wide, so a student can never reach any of these endpoints.
router.use(requireAuth, requireRole("teacher"));

// A session is "currently taking" while the browser has refreshed it recently.
const ACTIVE_WINDOW_MS = 2 * 60 * 1000;

async function ownedTest(req, res) {
  const test = await Test.findOne({ _id: req.params.testId, teacherId: req.user.id });
  if (!test) {
    res.status(404).json({ message: "Test not found in your account" });
    return null;
  }
  return test;
}

// Teacher dashboard summary: only tests whose camera monitoring is switched on.
router.get("/overview", async (req, res) => {
  try {
    const tests = await Test.find({
      teacherId: req.user.id,
      "cameraMonitoring.enabled": true
    }).sort({ createdAt: -1 });

    const since = new Date(Date.now() - ACTIVE_WINDOW_MS);
    const items = [];
    const activeStudentIds = new Set();
    const cameraIssueStudentIds = new Set();
    const totals = {
      monitoredTests: tests.length,
      active: 0,
      activeStudents: 0,
      sessions: 0,
      warned: 0,
      autoSubmitted: 0,
      incidents: 0,
      cameraIssues: 0,
      cameraIssueStudents: 0,
      completed: 0
    };

    for (const test of tests) {
      const active = await MonitoringSession.countDocuments({
        testId: test._id,
        lastSeen: { $gte: since },
        status: { $in: ["in_progress", "warning"] }
      });
      const sessions = await MonitoringSession.countDocuments({ testId: test._id });
      const warned = await MonitoringSession.countDocuments({
        testId: test._id,
        warningCount: { $gt: 0 }
      });
      const autoSubmitted = await Attempt.countDocuments({
        testId: test._id,
        autoSubmitted: true
      });
      const incidents = await MonitoringIncident.countDocuments({ testId: test._id });
      const cameraIssues = await MonitoringIncident.countDocuments({
        testId: test._id,
        incidentType: "camera_disconnected"
      });
      const activeStudents = await MonitoringSession.distinct("studentId", {
        testId: test._id,
        lastSeen: { $gte: since },
        status: { $in: ["in_progress", "warning"] }
      });
      const cameraIssueStudents = await MonitoringIncident.distinct("studentId", {
        testId: test._id,
        incidentType: "camera_disconnected"
      });
      const completed = await MonitoringSession.countDocuments({
        testId: test._id,
        status: "completed"
      });
      activeStudents.forEach(id => activeStudentIds.add(String(id)));
      cameraIssueStudents.forEach(id => cameraIssueStudentIds.add(String(id)));
      totals.active += active;
      totals.sessions += sessions;
      totals.warned += warned;
      totals.autoSubmitted += autoSubmitted;
      totals.incidents += incidents;
      totals.cameraIssues += cameraIssues;
      totals.completed += completed;
      items.push({
        testId: test._id,
        title: test.title,
        cameraMonitoring: test.cameraMonitoring,
        activeCount: active,
        sessionCount: sessions,
        warnedCount: warned,
        autoSubmittedCount: autoSubmitted,
        incidentCount: incidents,
        cameraIssueCount: cameraIssues,
        completedCount: completed
      });
    }

    totals.activeStudents = activeStudentIds.size;
    totals.cameraIssueStudents = cameraIssueStudentIds.size;

    res.json({ totals: totals, tests: items });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

// Full history for one monitored test: live sessions, every incident and the
// attempts that were submitted by the teacher's policy (with their reasons).
router.get("/:testId", async (req, res) => {
  try {
    const test = await ownedTest(req, res);
    if (!test) return;
    const studentFields = "name email code school className";

    const sessions = await MonitoringSession.find({ testId: test._id })
      .populate("studentId", studentFields)
      .sort({ lastSeen: -1 })
      .lean();
    const incidents = await MonitoringIncident.find({ testId: test._id })
      .populate("studentId", studentFields)
      .sort({ timestamp: -1 })
      .lean();
    const autoSubmitted = await Attempt.find({ testId: test._id, autoSubmitted: true })
      .populate("studentId", studentFields)
      .sort({ submittedAt: -1 })
      .lean();

    res.json({
      test: {
        testId: test._id,
        title: test.title,
        subject: test.subject,
        durationMinutes: test.durationMinutes,
        cameraMonitoring: test.cameraMonitoring,
        // Read-only device policy, so the teacher dashboard can show whether a
        // camera and/or microphone were requested for this examination.
        antiCheating: test.antiCheating
      },
      sessions: sessions,
      incidents: incidents,
      autoSubmitted: autoSubmitted.map(attempt => ({
        studentId: attempt.studentId,
        score: attempt.score,
        percentage: attempt.percentage,
        submittedAt: attempt.submittedAt,
        autoSubmitReason: attempt.autoSubmitReason
      }))
    });
  } catch (e) {
    res.status(500).json({ message: e.message });
  }
});

module.exports = router;
```

---

## frontend\package.json

```js
{
  "name": "exam-system-frontend",
  "private": true,
  "version": "1.0.0",
  "type": "module",
  "scripts": {
    "dev": "node scripts/dev.js",
    "vite": "vite",
    "build": "vite build",
    "preview": "vite preview"
  },
  "dependencies": {
    "@mediapipe/tasks-vision": "^1.2.3",
    "lucide-react": "^1.84.0",
    "react": "^19.3.1",
    "react-dom": "^19.3.1"
  },
  "devDependencies": {
    "@vitejs/plugin-react": "^6.1.2",
    "vite": "^8.3.6"
  }
}
```

---

## frontend\index.html

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
    <meta name="theme-color" content="#4f46e5" />
    <title>HD SCORES</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>
```

---

## frontend\vite.config.js

```js
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The app stays at http://localhost:3000.
// Express API runs on 3001 during development and is reached through this proxy.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    strictPort: true,
    proxy: {
      "/api": "http://localhost:3001"
    }
  },
  preview: {
    port: 3000,
    strictPort: true
  }
});
```

---

## frontend\scripts\dev.js

```js
import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const backendFolder = path.join(root, "..", "backend");
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");

const API_PORT = 3001;
const APP_PORT = 3000;

function portIsBusy(port) {
  return new Promise(resolve => {
    const check = net.createServer();
    check.once("error", () => resolve(true));
    check.once("listening", () => check.close(() => resolve(false)));
    check.listen(port);
  });
}

const children = [];
function run(command, args, cwd, env) {
  const child = spawn(command, args, {
    cwd: cwd,
    stdio: "inherit",
    env: env || process.env
  });
  children.push(child);
  child.on("exit", code => { if (code) process.exit(code); });
  return child;
}

function stop() {
  for (const child of children) child.kill();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

if (await portIsBusy(API_PORT)) {
  console.log("API already running on port " + API_PORT + ".");
} else {
  console.log("Starting API on port " + API_PORT + " ...");
  run(process.execPath, ["server.js"], backendFolder, { ...process.env, PORT: String(API_PORT) });
}

console.log("Starting Vite on http://localhost:" + APP_PORT);
run(process.execPath, [viteBin], root);
```

---

## frontend\src\api.js

```js
export async function api(path, method = "GET", body) {
  const options = {
    method: method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" }
  };
  if (body !== undefined) options.body = JSON.stringify(body);

  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Error " + response.status);
  return data;
}

// Upload a file without setting Content-Type; the browser adds the boundary.
export async function uploadApi(path, file) {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    body: form
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Error " + response.status);
  return data;
}

export function fmtDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

export function letter(index) {
  // A, B, ... Z, AA, AB ... so a teacher can add as many options as needed.
  let number = index + 1;
  let text = "";
  while (number > 0) {
    number--;
    text = String.fromCharCode(65 + (number % 26)) + text;
    number = Math.floor(number / 26);
  }
  return text;
}

export function pctClass(percent) {
  if (percent >= 80) return "hi";
  if (percent < 50) return "lo";
  return "";
}
```

---

## frontend\src\input.js

```js
// Universal input for every device: mouse, pen, touch screen computer and
// smartphone. Modern browsers already turn a tap into a click, but some
// mobile webviews do not. This adapter translates a tap into a click only
// when the browser fails to send one, so no action is ever run twice.

const TAPPABLE = [
  "button:not([disabled])",
  "a[href]",
  "input:not([disabled]):not([type='hidden'])",
  "select:not([disabled])",
  "textarea:not([disabled])",
  "label",
  "[role='button']:not([disabled])",
  "[data-tap]"
].join(",");

let installed = false;

export function installUniversalInput() {
  if (installed || typeof document === "undefined") return;
  installed = true;

  // CSS uses this class to give fingers bigger buttons and visible feedback.
  const markTouch = () => document.documentElement.classList.add("touch-capable");
  document.addEventListener("touchstart", markTouch, { passive: true, once: true });
  if (window.matchMedia && window.matchMedia("(pointer: coarse)").matches) markTouch();

  let startX = 0;
  let startY = 0;
  let scrolling = false;
  let pending = null;

  document.addEventListener("touchstart", (event) => {
    const touch = event.touches[0];
    startX = touch ? touch.clientX : 0;
    startY = touch ? touch.clientY : 0;
    scrolling = false;
  }, { passive: true });

  // A finger that scrolls the page must not activate the control it started on.
  document.addEventListener("touchmove", (event) => {
    const touch = event.touches[0];
    if (!touch) return;
    if (Math.abs(touch.clientX - startX) > 10 || Math.abs(touch.clientY - startY) > 10) {
      scrolling = true;
      if (pending) {
        clearTimeout(pending.timer);
        pending = null;
      }
    }
  }, { passive: true });

  document.addEventListener("touchend", (event) => {
    if (scrolling || !event.changedTouches.length) return;
    const node = event.target && event.target.closest ? event.target.closest(TAPPABLE) : null;
    if (!node) return;

    // Wait for the browser's own click. If it never comes, perform it here.
    const target = node;
    const item = {
      at: Date.now(),
      target: target,
      timer: setTimeout(() => {
        if (pending && pending.target === target) pending = null;
        target.click();
      }, 600)
    };
    pending = item;
  }, { passive: true });

  // Capture phase runs before React's onClick. A native click right after a
  // tap means the browser handled the tap already: cancel the fallback.
  document.addEventListener("click", (event) => {
    if (!pending) return;
    if (Date.now() - pending.at < 700 && pending.target.contains(event.target)) {
      clearTimeout(pending.timer);
      pending = null;
    }
  }, true);
}
```

---

## frontend\src\proctor.js

```js
// Rules used while a student takes a test with both camera and microphone.
// The test is cancelled when the face is away OR when sound is heard for a
// sustained period; the system cannot identify who is speaking.
export const PROCTOR = Object.freeze({
  // A face missing for about half a second is enough; check often so the test
  // closes almost immediately instead of waiting several seconds.
  faceAwayMs: 500,
  voiceRms: 0.04,
  // About 1.4 seconds of continuous sound counts as "many voices".
  voiceSamples: 12,
  faceIntervalMs: 150,
  audioIntervalMs: 120
});

export function soundLevel(data) {
  if (!data || !data.length) return 0;
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    const value = (data[i] - 128) / 128;
    sum += value * value;
  }
  return Math.sqrt(sum / data.length);
}

export function shouldAutoCancel({ awayMs = 0, voiceHits = 0, detectorReady = false } = {}) {
  // Many voices/sustained sound is enough on its own. A missing face also
  // cancels, but only when the face detector is actually running.
  if (voiceHits >= PROCTOR.voiceSamples) return true;
  return detectorReady === true && awayMs >= PROCTOR.faceAwayMs;
}
```

---

## frontend\src\monitoring.js

```js
// Teacher-owned camera monitoring rules. The server applies the same
// sanitisation; these helpers keep the form and the exam view in sync.

export function blankCameraMonitoring() {
  return {
    enabled: false,
    requireCamera: true,
    faceDetectionEnabled: true,
    allowSingleFace: true,
    faceMissingTimeout: 5,
    multipleFaceDetection: true,
    autoSubmitOnFaceMissing: false,
    allowCameraReconnection: false,
    warningMessage: "Please stay in front of your camera."
  };
}

export function cameraMonitoringOf(value) {
  const raw = value && typeof value === "object" ? value : {};
  const fallback = blankCameraMonitoring();
  const bool = (input, key) => typeof input[key] === "boolean" ? input[key] : fallback[key];
  let timeout = Number(raw.faceMissingTimeout);
  if (!Number.isFinite(timeout)) timeout = fallback.faceMissingTimeout;
  timeout = Math.min(120, Math.max(1, Math.round(timeout)));
  const warning = String(raw.warningMessage == null ? "" : raw.warningMessage)
    .trim().slice(0, 300) || fallback.warningMessage;

  const config = {
    enabled: bool(raw, "enabled"),
    requireCamera: bool(raw, "requireCamera"),
    faceDetectionEnabled: bool(raw, "faceDetectionEnabled"),
    allowSingleFace: bool(raw, "allowSingleFace"),
    faceMissingTimeout: timeout,
    multipleFaceDetection: bool(raw, "multipleFaceDetection"),
    autoSubmitOnFaceMissing: bool(raw, "autoSubmitOnFaceMissing"),
    allowCameraReconnection: bool(raw, "allowCameraReconnection"),
    warningMessage: warning
  };
  if (!config.faceDetectionEnabled) {
    config.allowSingleFace = false;
    config.multipleFaceDetection = false;
    config.autoSubmitOnFaceMissing = false;
  }
  if (!config.multipleFaceDetection) config.allowSingleFace = false;
  return config;
}

export function incidentDescription(type) {
  if (type === "face_missing") return "Your face was not detected in front of the camera.";
  if (type === "multiple_faces") return "More than one face was detected in front of the camera.";
  if (type === "camera_disconnected") return "The camera was disconnected or permission was revoked.";
  return "A camera monitoring incident was recorded.";
}
```

---

## frontend\src\main.jsx

```jsx
import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";
import { api } from "./api";
import { installUniversalInput } from "./input";

// One input path for mouse, pen, touch screens and phones.
installUniversalInput();
import Auth from "./Auth";
import Shell from "./Shell";
import Footer from "./Footer";
import TeacherTests from "./TeacherTests";
import CreateTest, { blankTest, blankAntiCheating } from "./CreateTest";
import { blankCameraMonitoring, cameraMonitoringOf } from "./monitoring";
import StudentTests from "./StudentTests";
import TakeExam from "./TakeExam";
import Result from "./Result";
import MyScores from "./MyScores";
import Leaderboard from "./Leaderboard";
import TeacherProfile from "./TeacherProfile";
import TeacherMonitoring from "./TeacherMonitoring";

function App() {
  // undefined = still checking login, null = logged out, object = logged in
  const [me, setMe] = useState(undefined);
  const [tab, setTab] = useState("tests");
  const [notice, setNotice] = useState(null);
  const [draft, setDraft] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [exam, setExam] = useState(null);
  const [result, setResult] = useState(null);
  const [focusTestId, setFocusTestId] = useState(null);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    api("/api/me").then(setMe).catch(() => setMe(null));
  }, []);

  function toast(text, error) {
    setNotice({ text: text, error: !!error });
    setTimeout(() => setNotice(null), 3500);
  }

  function go(next, testId) {
    setResult(null);
    setFocusTestId(testId || null);
    // Rankings are for teachers only; a student can never reach that view.
    if ((next === "results" || next === "monitoring") && me && me.role !== "teacher") next = "tests";
    if (next === "create") {
      setDraft(blankTest(me));
      setEditingId(null);
    }
    setTab(next);
  }

  function changed() {
    setRefresh(n => n + 1);
  }

  async function editTest(id) {
    try {
      const t = await api(`/api/tests/${id}`);
      setDraft({
        title: t.title,
        subject: t.subject,
        description: t.description,
        durationMinutes: t.durationMinutes,
        audienceSchool: t.audienceSchool || (me.school || ""),
        audienceClasses: t.audienceClasses || (me.classes || []).slice(),
        antiCheating: t.antiCheating || blankAntiCheating(),
        cameraMonitoring: cameraMonitoringOf(t.cameraMonitoring || blankCameraMonitoring()),
        disableQuestionCopying: t.disableQuestionCopying === true,
        questions: t.questions
      });
      setEditingId(id);
      setResult(null);
      setTab("create");
    } catch (e) {
      toast(e.message, true);
    }
  }

  async function submitExam(test, answers, durationSeconds, auto, meta) {
    try {
      const payload = { answers: answers, durationSeconds: durationSeconds };
      if (meta && typeof meta === "object") Object.assign(payload, meta);
      const data = await api(`/api/tests/${test._id}/submit`, "POST", payload);
      setExam(null);
      setResult(data);
      toast(data.message);
    } catch (e) {
      toast(e.message, true);
    }
  }

  async function logout() {
    try { await api("/api/auth/logout", "POST"); } catch (e) { /* ignore */ }
    setMe(null);
    setTab("tests");
    setFocusTestId(null);
    setDraft(null);
    setEditingId(null);
    setExam(null);
    setResult(null);
  }

  if (me === undefined) return <div className="empty app-loading">Loading HD SCORES...</div>;

  const noticeBox = notice
    ? <div id="toast" className={"toast show " + (notice.error ? "err" : "ok")}>{notice.text}</div>
    : null;

  if (!me) {
    return (
      <>
        <Auth
          onLogin={(user, message) => { setMe(user); setTab("tests"); if (message) toast(message); }}
          onToast={toast}
        />
        <Footer />
        {noticeBox}
      </>
    );
  }

  let content;
  if (result) {
    content = <Result data={result} onBack={() => go("tests")} onScores={() => go("scores")} />;
  } else if (exam) {
    content = (
      <TakeExam
        test={exam}
        onCancel={() => setExam(null)}
        onAutoCancel={(message) => { setExam(null); toast(message, true); }}
        onSubmit={(answers, seconds, auto, meta) => submitExam(exam, answers, seconds, auto, meta)}
      />
    );
  } else if (tab === "tests" || (me.role === "student" && tab !== "scores")) {
    content = me.role === "teacher" ? (
      <TeacherTests
        refresh={refresh}
        onChanged={changed}
        onToast={toast}
        onEdit={editTest}
        onCreate={() => go("create")}
        onResults={(id) => go("results", id)}
      />
    ) : (
      <StudentTests
        refresh={refresh}
        onToast={toast}
        onStart={setExam}
        onReview={setResult}
      />
    );
  } else if (tab === "create") {
    content = (
      <CreateTest
        draft={draft}
        setDraft={setDraft}
        editId={editingId}
        me={me}
        onToast={toast}
        onSaved={() => { setDraft(null); setEditingId(null); changed(); go("tests"); }}
      />
    );
  } else if (tab === "scores") {
    content = <MyScores refresh={refresh} onReview={setResult} />;
  } else if (tab === "monitoring" && me.role === "teacher") {
    content = <TeacherMonitoring refresh={refresh} onToast={toast} />;
  } else if (tab === "profile" && me.role === "teacher") {
    content = (
      <TeacherProfile
        me={me}
        onSaved={(user) => { setMe(user); changed(); }}
        onToast={toast}
      />
    );
  } else {
    content = <Leaderboard refresh={refresh} focusTestId={focusTestId} isTeacher={me.role === "teacher"} onToast={toast} />;
  }

  return (
    <>
      <Shell me={me} tab={tab} onTab={go} onLogout={logout}>{content}</Shell>
      {noticeBox}
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
```

---

## frontend\src\Auth.jsx

```jsx
import React, { useEffect, useRef, useState } from "react";
import { api } from "./api";
import { ArrowLeft, CheckCircle2, KeyRound, Loader2, Mail, ShieldCheck } from "lucide-react";

const NO_MESSAGE = { kind: "", text: "" };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

function resetTokenFromUrl() {
  if (typeof window === "undefined") return "";
  const token = new URLSearchParams(window.location.search).get("reset");
  return token && /^[A-Za-z0-9_-]{20,200}$/.test(token) ? token : "";
}

function clearResetUrl() {
  if (typeof window === "undefined") return;
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);
}

function titleOf(mode) {
  if (mode === "signup") return "Signup form";
  if (mode === "forgot") return "Forgot password";
  if (mode === "reset") return "Set a new password";
  return "Login form";
}

export default function Auth({ onLogin, onToast }) {
  const [mode, setMode] = useState(() => (resetTokenFromUrl() ? "reset" : "login"));
  const [resetToken, setResetToken] = useState(resetTokenFromUrl);
  const [checkingToken, setCheckingToken] = useState(!!resetTokenFromUrl());
  const [tokenValid, setTokenValid] = useState(false);
  const tokenChecked = useRef("");

  const [register, setRegister] = useState(false);
  const [role, setRole] = useState("student");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [forgotEmail, setForgotEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [className, setClassName] = useState("");
  const [school, setSchool] = useState("");
  const [classes, setClasses] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(NO_MESSAGE);
  const [validation, setValidation] = useState({});

  useEffect(() => {
    if (mode !== "reset" || !resetToken || tokenChecked.current === resetToken) return;
    tokenChecked.current = resetToken;
    let alive = true;
    setCheckingToken(true);
    setTokenValid(false);
    setMessage(NO_MESSAGE);
    api(`/api/auth/reset/${encodeURIComponent(resetToken)}`)
      .then(() => {
        if (alive) {
          setTokenValid(true);
          setMessage({ kind: "ok", text: "Reset link verified. Choose a new password." });
        }
      })
      .catch((e) => {
        if (alive) setMessage({ kind: "err", text: e.message });
      })
      .finally(() => {
        if (alive) setCheckingToken(false);
      });
    return () => { alive = false; };
  }, [mode, resetToken]);

  function showMode(next) {
    if (resetToken) {
      clearResetUrl();
      setResetToken("");
      tokenChecked.current = "";
    }
    setMode(next);
    setRegister(next === "signup");
    setMessage(NO_MESSAGE);
    setValidation({});
    setCheckingToken(false);
    setTokenValid(false);
  }

  function fieldError(field) {
    if (!validation[field]) return null;
    return <p className="auth-field-error" role="alert">{validation[field]}</p>;
  }

  function validate() {
    const errors = {};
    if (mode === "login" || mode === "signup" || mode === "forgot") {
      const value = mode === "forgot" ? forgotEmail : email;
      if (!EMAIL_PATTERN.test(String(value || "").trim())) errors.email = "Enter a valid email address.";
    }
    if (mode === "login" && !String(password || "")) errors.password = "Enter your password.";
    if (mode === "signup") {
      if (!String(name || "").trim()) errors.name = "Enter your full name.";
      if (String(password || "").length < 4) errors.password = "Password must be at least 4 characters.";
      if (!String(school || "").trim()) errors.school = "School is required.";
      if (role === "teacher" && !classes.split(/[;,]/).map(v => v.trim()).filter(Boolean).length) {
        errors.classes = "Enter at least one class you teach.";
      }
      if (role === "student" && !String(className || "").trim()) errors.className = "Class is required.";
    }
    if (mode === "reset") {
      if (!PASSWORD_PATTERN.test(String(newPassword || ""))) {
        errors.newPassword = "Use at least 8 characters with an uppercase letter, a lowercase letter and a number.";
      }
      if (newPassword !== confirmPassword) errors.confirmPassword = "Passwords do not match.";
    }
    setValidation(errors);
    return Object.keys(errors).length === 0;
  }

  async function submit(event) {
    event.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setMessage(NO_MESSAGE);
    try {
      if (mode === "login") {
        const data = await api("/api/auth/login", "POST", {
          email: email.trim().toLowerCase(),
          password: password
        });
        onLogin(data.user, data.message);
        return;
      }
      if (mode === "signup") {
        const body = role === "teacher"
          ? {
              email: email.trim().toLowerCase(),
              password: password,
              role: role,
              name: name.trim(),
              school: school.trim(),
              classes: classes.split(/[;,]/).map(v => v.trim()).filter(Boolean)
            }
          : {
              email: email.trim().toLowerCase(),
              password: password,
              role: role,
              name: name.trim(),
              code: code,
              school: school.trim(),
              className: className
            };
        const data = await api("/api/auth/register", "POST", body);
        onLogin(data.user, data.message);
        return;
      }
      if (mode === "forgot") {
        const data = await api("/api/auth/forgot-password", "POST", { email: forgotEmail.trim() });
        setEmail(forgotEmail.trim().toLowerCase());
        setMessage({ kind: "ok", text: data.message });
        return;
      }
      if (mode === "reset") {
        const data = await api(`/api/auth/reset/${encodeURIComponent(resetToken)}`, "POST", {
          password: newPassword,
          confirmPassword: confirmPassword
        });
        clearResetUrl();
        setTokenValid(false);
        setNewPassword("");
        setConfirmPassword("");
        setEmail(email.trim().toLowerCase());
        setMessage({ kind: "ok", text: data.message });
      }
    } catch (e) {
      setMessage({ kind: "err", text: e.message });
      if (mode === "login" || mode === "signup") onToast(e.message, "err");
    } finally {
      setBusy(false);
    }
  }

  const authTab = mode === "login" || mode === "signup";
  const forgotSent = mode === "forgot" && message.kind === "ok";
  const resetDone = mode === "reset" && message.kind === "ok" && !tokenValid;

  return (
    <div className="auth-wrap">
      <div className="auth-layout">
        <div className="auth-brand">
          <span className="auth-brand-badge"><ShieldCheck size={14} aria-hidden="true" /> HD SCORES Â· Secure exams</span>
          <h1>HD SCORES</h1>
          <p className="sub">
            Teachers create tests Â· Students take them on a computer, touch screen or phone Â·
            The system grades automatically and shows scores and rankings
          </p>
        </div>

        <div className="auth-card">
          <div className="auth-heading">
            <span className="auth-heading-icon" aria-hidden="true">
              {mode === "forgot" ? <Mail size={18} /> : <KeyRound size={18} />}
            </span>
            <h2>{titleOf(mode)}</h2>
          </div>

          {!authTab && (
            <button type="button" className="auth-back" onClick={() => showMode("login")}>
              <ArrowLeft size={15} aria-hidden="true" /> Back to log in
            </button>
          )}

          {authTab && (
            <div className="tabs">
              <button type="button" className={mode === "login" ? "active" : ""} onClick={() => showMode("login")}>Log in</button>
              <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => showMode("signup")}>Sign up</button>
            </div>
          )}

          {message.text && !forgotSent && !resetDone && (
            <p className={`auth-message ${message.kind}`} role="status">
              {message.kind === "ok" ? <CheckCircle2 size={15} aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}
              <span>{message.text}</span>
            </p>
          )}

          {forgotSent ? (
            <div className="auth-success">
              <span className="auth-success-icon"><Mail size={22} aria-hidden="true" /></span>
              <h3>Check your inbox</h3>
              <p>
                If that email is registered, a reset link is on its way. The link works for 30 minutes
                and can be used once.
              </p>
              <p className="auth-hint">If it does not arrive, check your spam folder or contact your administrator.</p>
              <button type="button" className="btn secondary auth-return" onClick={() => showMode("login")}>
                <ArrowLeft size={15} aria-hidden="true" /> Back to log in
              </button>
            </div>
          ) : resetDone ? (
            <div className="auth-success">
              <span className="auth-success-icon"><CheckCircle2 size={22} aria-hidden="true" /></span>
              <h3>Password updated</h3>
              <p>{message.text}</p>
              <button type="button" className="btn primary auth-return" onClick={() => showMode("login")}>
                Go to log in
              </button>
            </div>
          ) : mode === "reset" && checkingToken ? (
            <div className="auth-checking"><Loader2 size={18} className="auth-spin" aria-hidden="true" /> Verifying your reset link...</div>
          ) : mode === "reset" && !tokenValid ? (
            <div className="auth-success">
              <span className="auth-success-icon bad"><ShieldCheck size={22} aria-hidden="true" /></span>
              <h3>Reset link unavailable</h3>
              <p>{message.text || "This reset link is invalid."}</p>
              <button type="button" className="btn primary auth-return" onClick={() => showMode("forgot")}>
                Request a new link
              </button>
            </div>
          ) : (
            <form onSubmit={submit} autoComplete="off" noValidate>
              {mode === "signup" && (
                <>
                  <label>Role</label>
                  <select value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="student">Student</option>
                    <option value="teacher">Teacher</option>
                  </select>
                  <label>Full name</label>
                  <input name="exam-full-name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Your full name" />
                  {fieldError("name")}
                </>
              )}

              {mode === "forgot" ? (
                <>
                  <p className="auth-intro">Enter the email you registered with HD SCORES. We will send a one-time reset link.</p>
                  <label>Registered email</label>
                  <input
                    type="email"
                    name="exam-forgot-email"
                    autoComplete="off"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    required
                    placeholder="name@school.edu"
                  />
                  {fieldError("email")}
                </>
              ) : mode === "reset" ? (
                <>
                  <p className="auth-intro">Create a strong password for your HD SCORES account.</p>
                  <label>New password</label>
                  <input
                    type="password"
                    name="exam-reset-password"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
                  />
                  <p className="auth-hint">At least 8 characters, with an uppercase letter, a lowercase letter and a number.</p>
                  {fieldError("newPassword")}
                  <label>Confirm password</label>
                  <input
                    type="password"
                    name="exam-reset-confirm"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    placeholder="â€¢â€¢â€¢â€¢â€¢â€¢â€¢â€¢"
                  />
                  {fieldError("confirmPassword")}
                </>
              ) : (
                <>
                  <label>Email</label>
                  <input
                    type="email"
                    name="exam-login-email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="name@school.edu"
                  />
                  {fieldError("email")}
                  <label>Password</label>
                  <input
                    type="password"
                    name="exam-login-password"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="â€¢â€¢â€¢â€¢â€¢â€¢"
                  />
                  {fieldError("password")}
                </>
              )}

              {mode === "signup" && role === "student" && (
                <>
                  <div className="row three">
                    <div><label>Student code</label><input name="exam-student-code" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="S001" /></div>
                    <div>
                      <label>Class you are in</label>
                      <input name="exam-class" autoComplete="off" value={className} onChange={(e) => setClassName(e.target.value)} placeholder="L5SOD" required />
                      {fieldError("className")}
                    </div>
                    <div>
                      <label>Your school</label>
                      <input name="exam-school" autoComplete="off" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="School A" required />
                      {fieldError("school")}
                    </div>
                  </div>
                  <p className="sub" style={{ margin: "8px 0 0", fontSize: 12 }}>
                    A code may be reused in another class or school, but not by two students in the same class.
                  </p>
                </>
              )}

              {mode === "signup" && role === "teacher" && (
                <>
                  <div className="row">
                    <div>
                      <label>Your school</label>
                      <input name="exam-teacher-school" autoComplete="off" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="School A" required />
                      {fieldError("school")}
                    </div>
                  </div>
                  <label>Classes you teach</label>
                  <input name="exam-teacher-classes" autoComplete="off" value={classes} onChange={(e) => setClasses(e.target.value)} placeholder="L5SOD, Senior 3, 3A" required />
                  {fieldError("classes")}
                  <p className="sub" style={{ margin: "8px 0 0", fontSize: 12 }}>
                    Separate classes with commas. Your leaderboard shows only students of this school in these classes.
                  </p>
                </>
              )}

              {mode === "login" && (
                <div className="auth-link-row">
                  <button type="button" className="auth-link" onClick={() => { setForgotEmail(email); showMode("forgot"); }}>
                    Forgot password?
                  </button>
                </div>
              )}

              <div className="form-actions">
                <button className="btn primary" type="submit" disabled={busy}>
                  {busy && <Loader2 size={15} className="auth-spin" aria-hidden="true" />}
                  {busy
                    ? "Please wait..."
                    : mode === "login"
                      ? "Log in"
                      : mode === "signup"
                        ? "Sign up"
                        : mode === "forgot"
                          ? "Send reset link"
                          : "Reset password"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
```

---

## frontend\src\Shell.jsx

```jsx
import React, { useEffect, useRef, useState } from "react";
import {
  Bell,
  BookOpen,
  ChevronDown,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  PlusCircle,
  ShieldCheck,
  Trophy,
  UserRound,
  X
} from "lucide-react";
import Footer from "./Footer";

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map(part => part[0]).join("").toUpperCase() || "?";
}

export default function Shell({ me, tab, onTab, onLogout, children }) {
  const teacher = me.role === "teacher";
  const [navOpen, setNavOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const headerRef = useRef(null);

  useEffect(() => {
    function closeOnOutside(event) {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
        setNavOpen(false);
        setNoticeOpen(false);
        setProfileOpen(false);
      }
    }
    function closeOnEscape(event) {
      if (event.key === "Escape") {
        setNavOpen(false);
        setNoticeOpen(false);
        setProfileOpen(false);
      }
    }
    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => {
    setNavOpen(false);
    setNoticeOpen(false);
    setProfileOpen(false);
  }, [tab]);

  function choose(next) {
    setNavOpen(false);
    setNoticeOpen(false);
    setProfileOpen(false);
    onTab(next);
  }

  function signOut() {
    setNavOpen(false);
    setNoticeOpen(false);
    setProfileOpen(false);
    onLogout();
  }

  function toggleNotice() {
    setNoticeOpen(open => !open);
    setProfileOpen(false);
    setNavOpen(false);
  }

  function toggleProfile() {
    setProfileOpen(open => !open);
    setNoticeOpen(false);
    setNavOpen(false);
  }

  const navItems = [
    {
      key: "tests",
      label: teacher ? "My tests" : "Available tests",
      Icon: teacher ? LayoutDashboard : BookOpen
    },
    teacher
      ? { key: "create", label: "Create test", Icon: PlusCircle }
      : { key: "scores", label: "My scores", Icon: GraduationCap },
    ...(teacher
      ? [
          { key: "results", label: "Leaderboard", Icon: Trophy },
          { key: "monitoring", label: "Monitoring", Icon: ShieldCheck },
          { key: "profile", label: "My school & classes", Icon: UserRound }
        ]
      : [])
  ];

  return (
    <>
      <header className="topbar" ref={headerRef}>
        <div className="topbar-inner">
          <div className="brand" aria-label="HD SCORES">
            <span className="brand-mark" aria-hidden="true"><BookOpen size={20} /></span>
            <span className="brand-copy">
              <strong>HD SCORES</strong>
              <small>{teacher ? "Teacher workspace" : "Student workspace"}</small>
            </span>
          </div>

          <nav
            className={`tabs topnav${navOpen ? " open" : ""}`}
            id="mainTabs"
            aria-label="Main navigation"
          >
            {navItems.map(item => {
              const active = tab === item.key;
              return (
                <button
                  type="button"
                  key={item.key}
                  className={active ? "active" : ""}
                  aria-current={active ? "page" : undefined}
                  onClick={() => choose(item.key)}
                >
                  <item.Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <div className="topbar-actions">
            <div className="header-popover notice-wrap">
              <button
                type="button"
                className="icon-btn"
                aria-label="Notifications"
                aria-expanded={noticeOpen}
                aria-haspopup="dialog"
                title="Notifications"
                onClick={toggleNotice}
              >
                <Bell size={18} aria-hidden="true" />
              </button>
              {noticeOpen && (
                <div className="header-menu notice-menu open" role="dialog" aria-label="Notifications">
                  <div className="menu-heading">Notifications</div>
                  <p className="menu-note">No unread alerts. System messages appear as a pop-up at the bottom-right.</p>
                </div>
              )}
            </div>

            <div className="header-popover profile-wrap">
              <button
                type="button"
                className="profile-trigger"
                aria-label={`${me.name || "User"} menu`}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                onClick={toggleProfile}
              >
                <span className="avatar" aria-hidden="true">{initials(me.name)}</span>
                <span className="profile-meta">
                  <strong>{me.name || "User"}</strong>
                  <small>{teacher ? "Teacher" : "Student"}</small>
                </span>
                <ChevronDown className="profile-chevron" size={15} aria-hidden="true" />
              </button>
              {profileOpen && (
                <div className="header-menu profile-menu open" role="menu" aria-label="User menu">
                  <div className="menu-head">
                    <span className="avatar large" aria-hidden="true">{initials(me.name)}</span>
                    <div>
                      <strong>{me.name || "User"}</strong>
                      {me.email ? <small>{me.email}</small> : null}
                    </div>
                  </div>
                  <span className="header-role menu-role">{teacher ? "Teacher" : "Student"}</span>
                  <div className="menu-divider" />
                  <button type="button" className="menu-action danger" role="menuitem" onClick={signOut}>
                    <LogOut size={16} aria-hidden="true" /> Log out
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="menu-toggle"
              aria-label={navOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={navOpen}
              aria-controls="mainTabs"
              onClick={() => {
                setNavOpen(open => !open);
                setNoticeOpen(false);
                setProfileOpen(false);
              }}
            >
              {navOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        {children}
      </main>
      <Footer me={me} onTab={choose} onLogout={signOut} />
    </>
  );
}
```

---

## frontend\src\Footer.jsx

```jsx
import React from "react";

const FEATURES = [
  "Create tests manually or upload PDF, Word, Excel, TXT or JSON",
  "Publish only to the school and classes you tick",
  "Edit, publish, unpublish and delete your tests",
  "Take tests on a computer, touch screen or phone",
  "Teacher-approved camera and microphone check before a test",
  "Camera-only devices allowed only when the teacher chooses it",
  "Auto-cancel when the face leaves or many voices are heard",
  "Teacher-configured AI camera monitoring, off by default",
  "Live preview, face status and warning countdown for students",
  "Incident history and teacher monitoring dashboard",
  "Automatic submission when the timer ends",
  "Instant grading with correct answers shown",
  "Personal score history with answer review",
  "Teacher-only leaderboard, overall and per test",
  "List of students allowed for each test, without scores",
  "School and class matching in any letter case"
];

export default function Footer({ me, onTab, onLogout }) {
  const teacher = !!(me && me.role === "teacher");
  const links = !me
    ? []
    : teacher
      ? [
          ["tests", "My tests"],
          ["create", "Create test"],
          ["results", "Leaderboard"],
          ["monitoring", "Monitoring"],
          ["profile", "My school & classes"]
        ]
      : [
          ["tests", "Available tests"],
          ["scores", "My scores"]
        ];

  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-about">
          <strong>HD SCORES</strong>
          <p>
            Create tests, give them to the right classes, and let students answer on any device.
            Results and rankings are ready as soon as a test is submitted.
          </p>
        </div>

        {links.length > 0 && (
          <nav className="footer-col" aria-label="Quick links">
            <h3>Quick links</h3>
            {links.map(([key, label]) => (
              <button type="button" key={key} onClick={() => onTab(key)}>{label}</button>
            ))}
            <button type="button" onClick={onLogout}>Log out</button>
          </nav>
        )}

        <div className="footer-col footer-features">
          <h3>All features</h3>
          <ul>
            {FEATURES.map(feature => <li key={feature}>{feature}</li>)}
          </ul>
        </div>

        <div className="footer-col">
          <h3>Help</h3>
          <p>
            {me
              ? "Use Quick links to jump to any section, or the tabs at the top of the page. Only your role's features are shown."
              : "Log in or sign up to open the teacher and student tools listed above."}
          </p>
          <p className="footer-hint">Mouse Â· Pen Â· Touch screen Â· Phone</p>
        </div>
      </div>
      <div className="footer-bottom">
        HD SCORES Â· Built for teachers and students
      </div>
    </footer>
  );
}
```

---

## frontend\src\TeacherProfile.jsx

```jsx
import React, { useEffect, useRef, useState } from "react";
import { api } from "./api";
import {
  CheckCircle2,
  Loader2,
  Save,
  School,
  Settings2,
  ShieldCheck,
  Users,
  X
} from "lucide-react";

function parseClasses(value) {
  return String(value || "")
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function TeacherProfile({ me, onSaved, onToast }) {
  const [school, setSchool] = useState(me?.school || "");
  const [classes, setClasses] = useState((me?.classes || []).join(", "));
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState({ school: false, classes: false });
  const submitting = useRef(false);

  useEffect(() => {
    setSchool(me?.school || "");
    setClasses((me?.classes || []).join(", "));
    setTouched({ school: false, classes: false });
  }, [me]);

  const classList = parseClasses(classes);
  const schoolMissing = !school.trim();
  const classesMissing = classList.length === 0;

  function removeClass(index) {
    const remaining = classList.filter((_, position) => position !== index);
    setClasses(remaining.join(", "));
    setTouched((current) => ({ ...current, classes: true }));
  }

  async function save(event) {
    event.preventDefault();
    if (submitting.current) return;

    if (schoolMissing || classesMissing) {
      setTouched({ school: true, classes: true });
      return;
    }

    submitting.current = true;
    setBusy(true);
    try {
      const data = await api("/api/auth/profile", "PUT", {
        school: school,
        classes: classes.split(/[;,]/).map((value) => value.trim()).filter(Boolean)
      });
      onSaved(data.user);
      onToast(data.message);
    } catch (e) {
      onToast(e.message, "err");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  return (
    <section className="card tp-page" aria-labelledby="tpTitle">
      <header className="tp-hero">
        <div className="tp-hero-copy">
          <span className="tp-eyebrow"><Settings2 size={13} aria-hidden="true" /> Profile settings</span>
          <h2 id="tpTitle">School &amp; Classes Settings</h2>
          <p>
            These settings determine which classes can access your published tests.
            Students in your school who belong to these classes will see the tests you publish.
          </p>
        </div>
        <div className="tp-identity">
          <span className="tp-identity-icon"><School size={18} aria-hidden="true" /></span>
          <div>
            <strong>{me?.name || "Teacher account"}</strong>
            <span>{me?.email || "Signed in"}</span>
          </div>
        </div>
      </header>

      <form onSubmit={save} autoComplete="off" noValidate className="tp-form">
        <div className="tp-grid">
          <section className="tp-panel">
            <div className="tp-panel-head">
              <span className="tp-panel-icon"><School size={17} aria-hidden="true" /></span>
              <div>
                <h3>School Information</h3>
                <p>The school name saved on your teacher profile.</p>
              </div>
            </div>

            <label htmlFor="tpSchool" className="tp-label">
              School Name <span className="tp-required" aria-hidden="true">*</span>
            </label>
            <input
              id="tpSchool"
              className={`tp-input ${touched.school && schoolMissing ? "invalid" : ""}`}
              value={school}
              onChange={(event) => setSchool(event.target.value)}
              onBlur={() => setTouched((current) => ({ ...current, school: true }))}
              placeholder="e.g. L5SOD School"
              required
              aria-invalid={touched.school && schoolMissing}
              disabled={busy}
            />
            <p className="tp-help">Use the exact school name your students see when they sign in.</p>
            {touched.school && schoolMissing && (
              <p className="tp-error" role="alert">School name is required.</p>
            )}
          </section>

          <section className="tp-panel">
            <div className="tp-panel-head">
              <span className="tp-panel-icon"><Users size={17} aria-hidden="true" /></span>
              <div>
                <h3>Classes Management</h3>
                <p>Add every class you teach. Separate names with commas or semicolons.</p>
              </div>
            </div>

            <label htmlFor="tpClasses" className="tp-label">
              Classes You Teach <span className="tp-required" aria-hidden="true">*</span>
            </label>
            <input
              id="tpClasses"
              className={`tp-input ${touched.classes && classesMissing ? "invalid" : ""}`}
              value={classes}
              onChange={(event) => setClasses(event.target.value)}
              onBlur={() => setTouched((current) => ({ ...current, classes: true }))}
              placeholder="e.g. 3A, Senior 3; 4B"
              required
              aria-invalid={touched.classes && classesMissing}
              disabled={busy}
            />
            <div className="tp-class-line">
              <span className="tp-count">{classList.length} classes entered</span>
              <span>Use , or ; between class names</span>
            </div>
            {classList.length > 0 && (
              <div className="tp-tags" aria-label="Entered classes">
                {classList.map((item, index) => (
                  <span className="tp-tag" key={`${item}-${index}`}>
                    {item}
                    <button
                      type="button"
                      aria-label={`Remove ${item}`}
                      onClick={() => removeClass(index)}
                      disabled={busy}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}
            {touched.classes && classesMissing && (
              <p className="tp-error" role="alert">Enter at least one class.</p>
            )}
          </section>
        </div>

        <div className="tp-notice">
          <ShieldCheck size={16} aria-hidden="true" />
          <p>
            No class is selected automatically. After saving, tick these classes when you publish a test.
          </p>
        </div>

        <footer className="tp-actions">
          <div className="tp-actions-copy">
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>Both fields are required. Changes apply to newly published tests.</span>
          </div>
          <button className="tp-save" type="submit" disabled={busy}>
            {busy
              ? <><Loader2 size={15} className="tp-spin" aria-hidden="true" /> Saving...</>
              : <><Save size={15} aria-hidden="true" /> Save Changes</>}
          </button>
        </footer>
      </form>
    </section>
  );
}
```

---

## frontend\src\TeacherTests.jsx

```jsx
import React, { useEffect, useMemo, useState } from "react";
import { api } from "./api";
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Eye,
  EyeOff,
  ListChecks,
  Pencil,
  Search,
  Trash2,
  Users,
  X
} from "lucide-react";

function StatCard({ Icon, label, value, tone, loading }) {
  return (
    <div className={`tt-stat ${tone}`}>
      <span className="tt-stat-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="tt-stat-label">{label}</span>
      {loading
        ? <span className="tt-stat-skeleton" aria-hidden="true" />
        : <strong className="tt-stat-value">{value}</strong>}
    </div>
  );
}

function EmptyState({ Icon, title, text, action }) {
  return (
    <div className="tt-empty">
      <span className="tt-empty-icon"><Icon size={24} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
      {action}
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="tt-skeleton-card" aria-hidden="true">
      <div className="tt-sk-line short" />
      <div className="tt-sk-line wide" />
      <div className="tt-sk-line medium" />
      <div className="tt-sk-block" />
    </div>
  );
}

function createdTime(test) {
  const value = new Date(test.createdAt).getTime();
  return Number.isFinite(value) ? value : 0;
}

function TestCard({ test, onToggle, onEdit, onDelete }) {
  const hasAttempts = Number(test.attemptCount) > 0;
  return (
    <article className="tt-card">
      <div className="tt-card-top">
        <div className="tt-card-heading">
          <span className="tt-card-icon"><BookOpen size={17} aria-hidden="true" /></span>
          <div className="tt-card-copy">
            <h3>{test.title}</h3>
            <p>{test.subject || "No subject"}</p>
          </div>
        </div>
        <span className={`tt-status ${test.published ? "published" : "draft"}`}>
          {test.published ? <CheckCircle2 size={12} aria-hidden="true" /> : <ClipboardList size={12} aria-hidden="true" />}
          {test.published ? "Published" : "Draft"}
        </span>
      </div>

      {test.description && <p className="tt-desc">{test.description}</p>}

      <div className="tt-facts">
        <span><ListChecks size={13} aria-hidden="true" /> {test.questions.length} questions</span>
        <span><Clock size={13} aria-hidden="true" /> {test.durationMinutes} min</span>
        <span><Users size={13} aria-hidden="true" /> {test.attemptCount} attempts</span>
      </div>

    

      <div className="tt-card-actions">
        <button type="button" className="tt-action publish" onClick={() => onToggle(test._id, !test.published)}>
          {test.published ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
          {test.published ? "Unpublish" : "Publish"}
        </button>
        <button type="button" className="tt-action edit" onClick={() => onEdit(test._id)}>
          <Pencil size={14} aria-hidden="true" /> Edit
        </button>
        <button type="button" className="tt-action delete" onClick={() => onDelete(test._id)}>
          <Trash2 size={14} aria-hidden="true" /> Delete
        </button>
      </div>
    </article>
  );
}

export default function TeacherTests({ refresh, onChanged, onToast, onEdit, onCreate }) {
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("all");
  const [sort, setSort] = useState("newest");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    setError("");
    api("/api/tests")
      .then(data => {
        if (!alive) return;
        setTests(Array.isArray(data) ? data : []);
      })
      .catch(e => {
        if (!alive) return;
        setTests([]);
        setError(e.message || "Unable to load your tests.");
        onToast(e.message || "Unable to load your tests.", "err");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [refresh]);

  async function toggle(id, published) {
    try {
      await api(`/api/tests/${id}/publish`, "PATCH", { published: published });
      onToast(published ? "Test is now available to students" : "Test is no longer available");
      onChanged();
    } catch (e) {
      onToast(e.message, "err");
    }
  }

  async function remove(id) {
    if (!window.confirm("Delete this test and all its scores? This cannot be undone.")) return;
    try {
      await api(`/api/tests/${id}`, "DELETE");
      onToast("Test deleted");
      onChanged();
    } catch (e) {
      onToast(e.message, "err");
    }
  }

  const stats = useMemo(() => ({
    total: tests.length,
    published: tests.filter(test => test.published).length,
    drafts: tests.filter(test => !test.published).length,
    attempts: tests.reduce((sum, test) => sum + (Number(test.attemptCount) || 0), 0)
  }), [tests]);

  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase();
    const filtered = tests.filter(test => {
      if (needle) {
        const title = String(test.title || "").toLowerCase();
        const subject = String(test.subject || "").toLowerCase();
        if (!title.includes(needle) && !subject.includes(needle)) return false;
      }
      if (status === "published" && !test.published) return false;
      if (status === "draft" && test.published) return false;
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sort === "oldest") return createdTime(a) - createdTime(b);
      if (sort === "attempts") {
        return (Number(b.attemptCount) || 0) - (Number(a.attemptCount) || 0) || createdTime(b) - createdTime(a);
      }
      return createdTime(b) - createdTime(a);
    });
  }, [tests, search, status, sort]);

  const filtersActive = !!search.trim() || status !== "all" || sort !== "newest";

  function clearFilters() {
    setSearch("");
    setStatus("all");
    setSort("newest");
  }

  return (
    <section className="card tt-page" aria-labelledby="ttTitle">
      <header className="tt-hero">
        <div className="tt-hero-copy">
          <span className="tt-eyebrow"><ClipboardList size={13} aria-hidden="true" /> Test management</span>
          <h2 id="ttTitle">My Tests</h2>
          <p>Create, publish and manage the exams your students take.</p>
        </div>
        <div className="tt-hero-actions">
          <span className="tt-total-pill">
            {loading ? "Loadingâ€¦" : `${tests.length} total`}
          </span>
        </div>
      </header>

      <div className="tt-stats" aria-label="Test summary">
        <StatCard Icon={ClipboardList} label="Total Tests" value={stats.total} tone="navy" loading={loading} />
        <StatCard Icon={CheckCircle2} label="Published Tests" value={stats.published} tone="green" loading={loading} />
        <StatCard Icon={BookOpen} label="Draft Tests" value={stats.drafts} tone="blue" loading={loading} />
        <StatCard Icon={Users} label="Total Student Attempts" value={stats.attempts} tone="amber" loading={loading} />
      </div>

      {error ? (
        <div className="tt-alert" role="alert">
          <AlertCircle size={18} aria-hidden="true" />
          <div>
            <strong>Unable to load your tests</strong>
            <p>{error}</p>
          </div>
        </div>
      ) : loading ? (
        <div className="tt-grid" aria-label="Loading tests">
          {[1, 2, 3, 4].map(n => <SkeletonCard key={n} />)}
        </div>
      ) : !tests.length ? (
        <EmptyState
          Icon={ClipboardList}
          title="No tests yet. Create your first test."
          text="Use Create test in the navigation bar to add your first exam. Your published and draft tests will appear here."
        />
      ) : (
        <>
          <div className="tt-toolbar">
            <label className="tt-search">
              <Search size={15} aria-hidden="true" />
              <input
                type="search"
                value={search}
                onChange={event => setSearch(event.target.value)}
                placeholder="Search by title or subject"
                aria-label="Search by title or subject"
              />
              {search && (
                <button type="button" aria-label="Clear search" onClick={() => setSearch("")}>
                  <X size={14} aria-hidden="true" />
                </button>
              )}
            </label>

            <label className="tt-filter">
              <span>Status</span>
              <select value={status} onChange={event => setStatus(event.target.value)} aria-label="Filter by status">
                <option value="all">All Tests</option>
                <option value="published">Published</option>
                <option value="draft">Draft</option>
              </select>
            </label>

            <label className="tt-filter">
              <span>Sort</span>
              <select value={sort} onChange={event => setSort(event.target.value)} aria-label="Sort tests">
                <option value="newest">Newest</option>
                <option value="oldest">Oldest</option>
                <option value="attempts">Most Attempts</option>
              </select>
            </label>

            <button type="button" className="tt-clear" onClick={clearFilters} disabled={!filtersActive}>
              Clear filters
            </button>
          </div>

          {rows.length ? (
            <div className="tt-grid">
              {rows.map(test => (
                <TestCard
                  key={test._id}
                  test={test}
                  onToggle={toggle}
                  onEdit={onEdit}
                  onDelete={remove}
                />
              ))}
            </div>
          ) : (
            <EmptyState
              Icon={Search}
              title="No tests match your search or filters."
              text="Try another title or subject, or reset the status filter."
              action={
                <button type="button" className="tt-empty-action" onClick={clearFilters}>
                  Clear filters
                </button>
              }
            />
          )}
        </>
      )}
    </section>
  );
}
```

---

## frontend\src\CreateTest.jsx

```jsx
import React, { useState } from "react";
import { api, letter, uploadApi } from "./api";
import { blankCameraMonitoring, cameraMonitoringOf } from "./monitoring";
import {
  AlertCircle,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileUp,
  GraduationCap,
  ListChecks,
  Mic,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  Video
} from "lucide-react";

export function blankQuestion() {
  return { text: "", options: ["", "", "", ""], correctIndex: 0, points: 1 };
}

export function blankAntiCheating() {
  return { requireCamera: false, requireMicrophone: false, allowCameraOnly: false };
}

// Older tests may not have these settings yet; treat every check as unchecked.
export function antiCheatingOf(draft) {
  const value = (draft && draft.antiCheating) || {};
  const requireCamera = value.requireCamera === true;
  const requireMicrophone = requireCamera && value.requireMicrophone === true;
  return {
    requireCamera,
    requireMicrophone,
    allowCameraOnly: requireMicrophone && value.allowCameraOnly === true
  };
}

export function blankTest(teacher) {
  return {
    title: "", subject: "", description: "", durationMinutes: 30,
    audienceSchool: (teacher && teacher.school) || "",
    // Nothing is picked automatically: the teacher chooses the audience.
    audienceClasses: [],
    // Nothing is required automatically: the teacher chooses the device check.
    antiCheating: blankAntiCheating(),
    // Camera monitoring is also off until the teacher switches it on.
    cameraMonitoring: blankCameraMonitoring(),
    // This rule belongs to this test only and is off until the teacher enables it.
    disableQuestionCopying: false,
    questions: [blankQuestion()]
  };
}

export function draftProblems(draft) {
  const problems = [];
  if (!String(draft.title || "").trim()) problems.push("Test name is required.");
  if (!String(draft.subject || "").trim()) problems.push("Subject / Class is required.");
  if (!(Number(draft.durationMinutes) > 0)) problems.push("Duration must be at least 1 minute.");
  if (!draft.questions || !draft.questions.length) problems.push("Add at least one question.");
  (draft.questions || []).forEach((q, i) => {
    const options = q.options || [];
    if (!String(q.text || "").trim()) problems.push(`Question ${i + 1}: text is required.`);
    if (options.length < 2) problems.push(`Question ${i + 1}: add at least 2 options.`);
    if (options.some(option => !String(option || "").trim())) problems.push(`Question ${i + 1}: fill every option.`);
    if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= options.length) {
      problems.push(`Question ${i + 1}: choose the correct answer.`);
    }
    if (!(Number(q.points) > 0)) problems.push(`Question ${i + 1}: points must be at least 1.`);
  });
  return problems;
}

function Section({ id, step, Icon, title, description, badge, tone = "", children }) {
  return (
    <section className={`ct-section ${tone}`} aria-labelledby={`${id}Title`}>
      <div className="ct-section-head">
        <span className="ct-step" aria-hidden="true">{step}</span>
        <span className="ct-section-icon" aria-hidden="true"><Icon size={17} /></span>
        <div className="ct-section-copy">
          <h3 id={`${id}Title`}>{title}</h3>
          <p>{description}</p>
        </div>
        {badge != null && <span className="ct-section-badge">{badge}</span>}
      </div>
      <div className="ct-section-body">{children}</div>
    </section>
  );
}

function Field({ id, label, hint, error, optional, children }) {
  return (
    <div className={`ct-field${error ? " has-error" : ""}`}>
      <div className="ct-field-top">
        <label htmlFor={id}>{label}</label>
        {optional && <span className="ct-optional">Optional</span>}
      </div>
      {children}
      {error
        ? <p className="ct-field-error" id={`${id}Error`}><AlertCircle size={13} aria-hidden="true" /> {error}</p>
        : hint ? <p className="ct-field-hint">{hint}</p> : null}
    </div>
  );
}

function ToggleRow({ label, description, checked, disabled, onChange, icon: Icon, tone = "" }) {
  return (
    <label className={`ct-toggle${checked ? " is-on" : ""}${disabled ? " is-disabled" : ""} ${tone}`}>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={event => onChange(event.target.checked)}
      />
      <span className="ct-switch" aria-hidden="true"><span /></span>
      <span className="ct-toggle-copy">
        <strong>{Icon && <Icon size={14} aria-hidden="true" />}{label}</strong>
        <small>{description}</small>
      </span>
      {checked && <span className="ct-toggle-check" aria-hidden="true"><Check size={13} /></span>}
    </label>
  );
}

export default function CreateTest({ draft, setDraft, editId, me, onSaved, onToast }) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploadNotice, setUploadNotice] = useState(null);

  if (!draft) return <div className="empty">Loading...</div>;

  const problems = draftProblems(draft);
  const policy = antiCheatingOf(draft);
  const camera = cameraMonitoringOf(draft.cameraMonitoring);
  const publishProblems = problems.concat(
    (draft.audienceClasses || []).length ? [] : ["Select at least one class to publish this test to."]
  );
  const publishOnlyProblems = publishProblems.slice(problems.length);

  const titleIssue = problems.includes("Test name is required.") ? "Test name is required." : "";
  const subjectIssue = problems.includes("Subject / Class is required.") ? "Subject / Class is required." : "";
  const durationIssue = problems.includes("Duration must be at least 1 minute.") ? "Duration must be at least 1 minute." : "";
  const noQuestionsIssue = problems.includes("Add at least one question.") ? "Add at least one question." : "";
  const selectedClasses = draft.audienceClasses || [];
  const availableClasses = (me && me.classes) || [];
  const totalPoints = draft.questions.reduce((sum, q) => sum + (Number(q.points) > 0 ? Number(q.points) : 0), 0);

  async function uploadTestFile() {
    if (!file) {
      setUploadNotice({ type: "err", text: "Choose a file first" });
      return onToast("Choose a file first", "err");
    }
    setUploadNotice(null);
    setUploading(true);
    try {
      const data = await uploadApi("/api/tests/upload", file);
      const loaded = data.test;
      // Only questions come from the file. The teacher keeps control of
      // title, subject, instructions and duration in this form.
      setDraft(previous => ({
        ...previous,
        questions: loaded.questions && loaded.questions.length ? loaded.questions : [blankQuestion()]
      }));
      setUploadNotice({ type: "ok", text: data.message || "Questions loaded from the file." });
      onToast(data.message);
    } catch (e) {
      setUploadNotice({ type: "err", text: e.message || "Unable to read this file." });
      onToast(e.message, "err");
    }
    setUploading(false);
  }

  // Copy the test, change the copy, then give it back to React to draw again.
  function change(update) {
    const copy = JSON.parse(JSON.stringify(draft));
    update(copy);
    setDraft(copy);
  }

  // Unchecking an earlier choice clears the choices that depend on it, so the
  // saved settings can never ask for a microphone without a camera.
  function setAntiCheating(key, value) {
    change(d => {
      const policy = antiCheatingOf(d);
      policy[key] = value;
      if (key === "requireCamera" && !value) {
        policy.requireMicrophone = false;
        policy.allowCameraOnly = false;
      }
      if (key === "requireMicrophone" && !value) policy.allowCameraOnly = false;
      d.antiCheating = policy;
    });
  }

  // The same dependencies as the server: face rules need face detection, and
  // the single-face rule needs multiple-face detection.
  function setMonitoring(key, value) {
    change(d => {
      const config = cameraMonitoringOf(d.cameraMonitoring);
      config[key] = value;
      if (key === "faceDetectionEnabled" && !value) {
        config.allowSingleFace = false;
        config.multipleFaceDetection = false;
        config.autoSubmitOnFaceMissing = false;
      }
      if (key === "multipleFaceDetection" && !value) config.allowSingleFace = false;
      d.cameraMonitoring = config;
    });
  }

  function removeOption(questionIndex, optionIndex) {
    change(d => {
      const q = d.questions[questionIndex];
      q.options.splice(optionIndex, 1);
      if (q.correctIndex === optionIndex) q.correctIndex = 0;
      else if (q.correctIndex > optionIndex) q.correctIndex--;
    });
  }

  async function save(publish) {
    if (problems.length) {
      onToast("Complete the highlighted fields before saving", "err");
      return;
    }
    if (publish && !(draft.audienceClasses || []).length) {
      onToast("Select at least one class to publish this test to", "err");
      return;
    }
    try {
      const body = {
        ...draft,
        publish: publish,
        antiCheating: antiCheatingOf(draft),
        cameraMonitoring: cameraMonitoringOf(draft.cameraMonitoring)
      };
      if (editId) await api(`/api/tests/${editId}`, "PUT", body);
      else await api("/api/tests", "POST", body);
      onToast(editId ? "Test updated" : "Test created");
      onSaved();
    } catch (e) {
      onToast(e.message, "err");
    }
  }

  return (
    <div className="card create-card ct-page">
      <header className="ct-hero">
        <div className="ct-hero-copy">
          <span className="ct-eyebrow"><Trophy size={13} aria-hidden="true" /> Teacher workspace</span>
          <h2>{editId ? "Edit Test" : "Create Test"}</h2>
          <p>Build the exam, choose its audience, set safety rules and publish with confidence.</p>
        </div>
        <div className="ct-hero-side">
          <span className="ct-hero-icon" aria-hidden="true"><ClipboardList size={26} /></span>
          <div className="ct-hero-metrics">
            <span><strong>{draft.questions.length}</strong> questions</span>
            <span><strong>{totalPoints}</strong> points</span>
            {editId && <span className="ct-edit-pill">Editing existing test</span>}
          </div>
        </div>
      </header>

      <Section
        id="ctInfo"
        step={1}
        Icon={ClipboardList}
        title="Test Information"
        description="The details students see before they begin."
      >
        <div className="ct-grid two">
          <Field id="ctTitle" label="Test title" error={titleIssue} hint="Use a short, recognisable name for your students.">
            <input
              id="ctTitle"
              className="ct-input"
              value={draft.title}
              onChange={(e) => change(d => { d.title = e.target.value; })}
              placeholder="e.g. Biology Quiz â€“ Term 1"
              aria-invalid={!!titleIssue}
            />
          </Field>
          <Field id="ctSubject" label="Subject / Class" error={subjectIssue} hint="For example: Mathematics, S3 Chemistry or History.">
            <input
              id="ctSubject"
              className="ct-input"
              value={draft.subject}
              onChange={(e) => change(d => { d.subject = e.target.value; })}
              placeholder="Enter subject or class"
              aria-invalid={!!subjectIssue}
            />
          </Field>
        </div>

        <Field
          id="ctDescription"
          label="Description"
          optional
          hint="Short instructions help students understand what the test covers."
        >
          <textarea
            id="ctDescription"
            className="ct-input"
            rows={3}
            value={draft.description}
            onChange={(e) => change(d => { d.description = e.target.value; })}
            placeholder="Instructions for students..."
          />
        </Field>

        <Field id="ctDuration" label="Duration (minutes)" error={durationIssue} hint="The timer starts when a student begins the exam.">
          <div className="ct-duration">
            <input
              id="ctDuration"
              className="ct-input"
              type="number"
              min="1"
              value={draft.durationMinutes}
              onChange={(e) => change(d => { d.durationMinutes = Number(e.target.value) || 1; })}
              aria-invalid={!!durationIssue}
            />
            <span className="ct-duration-unit">minutes</span>
          </div>
        </Field>
      </Section>

      <Section
        id="ctUpload"
        step={2}
        Icon={FileUp}
        title="Upload Questions from File"
        description="Import a prepared question file, or write questions manually below."
        badge="PDF Â· DOCX Â· XLSX Â· XLS Â· TXT Â· JSON"
      >
        <div
          className={`ct-dropzone${dragging ? " is-dragging" : ""}`}
          onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(event) => {
            event.preventDefault();
            setDragging(false);
            const dropped = event.dataTransfer.files && event.dataTransfer.files[0];
            if (dropped) { setFile(dropped); setUploadNotice(null); }
          }}
        >
          <span className="ct-drop-icon" aria-hidden="true"><FileUp size={22} /></span>
          <strong>Drop a question file here</strong>
          <p>PDF, DOCX, XLSX, XLS, TXT or JSON Â· maximum 8 MB</p>
          <input
            className="ct-file-input"
            type="file"
            aria-label="Question file"
            accept=".pdf,.docx,.xlsx,.xls,.txt,.json"
            onChange={(e) => { setFile(e.target.files[0] || null); setUploadNotice(null); }}
          />
          {file && <span className="ct-file-chip"><FileUp size={13} aria-hidden="true" /> {file.name}</span>}
        </div>

        <div className="ct-upload-actions">
          <button type="button" className="ct-upload-btn" onClick={uploadTestFile} disabled={uploading}>
            {uploading ? "Reading file..." : "Upload & fill form"}
          </button>
          {uploading && (
            <div className="ct-progress" role="status">
              <span className="ct-progress-track" aria-hidden="true"><span /></span>
              <span>Reading questionsâ€¦</span>
            </div>
          )}
        </div>

        {uploadNotice && (
          <div
            className={`ct-upload-notice ${uploadNotice.type}`}
            role={uploadNotice.type === "err" ? "alert" : "status"}
          >
            {uploadNotice.type === "ok"
              ? <CheckCircle2 size={16} aria-hidden="true" />
              : <AlertCircle size={16} aria-hidden="true" />}
            <span>{uploadNotice.text}</span>
          </div>
        )}

        <p className="ct-note">
          Uploaded questions replace only the questions below. Your title, subject, description and duration stay exactly as you wrote them.
        </p>
      </Section>

      <Section
        id="ctAudience"
        step={3}
        Icon={Users}
        title="Publish to Classes"
        description="Choose who is allowed to see this test after publishing."
        badge={`${selectedClasses.length} selected`}
      >
        <div className="ct-school-note">
          <ShieldCheck size={16} aria-hidden="true" />
          <span>
            {draft.audienceSchool
              ? `Only students of ${draft.audienceSchool} in the selected classes will see this test.`
              : "Set your school and classes in â€œMy school & classesâ€ before publishing."}
          </span>
        </div>
        <p className="ct-section-hint">
          Only students from the selected classes and your school can see the published test. A draft can be saved before choosing a class.
        </p>

        {availableClasses.length ? (
          <div className="ct-class-grid">
            {availableClasses.map((className) => {
              const checked = selectedClasses.some(value => String(value).toLowerCase() === className.toLowerCase());
              return (
                <label className={`ct-class-card${checked ? " is-selected" : ""}`} key={className}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => change(d => {
                      const selected = new Set((d.audienceClasses || []).map(value => String(value).toLowerCase()));
                      const classKey = className.toLowerCase();
                      if (e.target.checked) selected.add(classKey);
                      else selected.delete(classKey);
                      d.audienceClasses = Array.from(selected);
                    })}
                  />
                  <span className="ct-class-check" aria-hidden="true"><Check size={12} /></span>
                  <span>{className}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <div className="ct-inline-empty"><GraduationCap size={16} aria-hidden="true" /> No classes are set on your profile yet.</div>
        )}

        {!selectedClasses.length && (
          <div className="ct-inline-warning" role="status">
            <AlertCircle size={15} aria-hidden="true" /> Select at least one class before publishing. A draft can be saved without one.
          </div>
        )}
      </Section>

      <Section
        id="ctDevice"
        step={4}
        Icon={ShieldCheck}
        title="Anti-Cheating Settings"
        description="Teacher-only device checks students must allow before starting."
      >
        <div className="ct-toggle-stack">
          <ToggleRow
            Icon={Camera}
            label="Require camera"
            description="Students must allow webcam access before the timer starts."
            checked={policy.requireCamera}
            onChange={value => setAntiCheating("requireCamera", value)}
          />
          <ToggleRow
            Icon={Mic}
            label="Require microphone"
            description="Requires the camera first, so an exam cannot demand audio only."
            checked={policy.requireMicrophone}
            disabled={!policy.requireCamera}
            onChange={value => setAntiCheating("requireMicrophone", value)}
          />
          <ToggleRow
            Icon={Video}
            label="Allow camera-only devices"
            description="Available only when a microphone is required and the device has none."
            checked={policy.allowCameraOnly}
            disabled={!policy.requireMicrophone}
            onChange={value => setAntiCheating("allowCameraOnly", value)}
          />
          <ToggleRow
            Icon={ClipboardList}
            label="Disable Question Copying"
            description="Stops students from selecting or copying this test's questions while they take it."
            checked={draft.disableQuestionCopying === true}
            onChange={value => change(d => { d.disableQuestionCopying = value; })}
          />
        </div>
        <div className="ct-explanation">
          <BookOpen size={15} aria-hidden="true" />
          <p>
            {!policy.requireCamera
              ? "No device check: a student can start without a camera or microphone."
              : !policy.requireMicrophone
                ? "The camera must be allowed before the timer starts; a microphone is not needed."
                : policy.allowCameraOnly
                  ? "The camera must be allowed. If a device has no microphone, the student may continue with the camera only."
                  : "Both the camera and the microphone must be allowed. If the student's face leaves the camera for about half a second or many voices are heard, the test is cancelled automatically and the student can start again."}
          </p>
        </div>
      </Section>

      <Section
        id="ctSecurity"
        step={5}
        Icon={Camera}
        title="Exam Security & Camera Monitoring"
        description="Optional live camera monitoring, face rules and incident response."
        tone="security"
        badge={camera.enabled ? "Monitoring on" : "Monitoring off"}
      >
        <div className="ct-monitor-master">
          <ToggleRow
            Icon={ShieldCheck}
            label="Enable Camera Monitoring"
            description="Turns on the live preview and records permitted incidents for this test."
            checked={camera.enabled}
            onChange={value => setMonitoring("enabled", value)}
          />
        </div>

        <div className={`ct-monitor-body${!camera.enabled ? " is-off" : ""}`}>
          <div className="ct-subgroup">
            <h4><Video size={14} aria-hidden="true" /> Camera &amp; face checks</h4>
            <div className="ct-toggle-stack two">
              <ToggleRow
                Icon={Camera}
                label="Require Camera Permission"
                description="Student must grant webcam access before starting."
                checked={camera.requireCamera}
                disabled={!camera.enabled}
                onChange={value => setMonitoring("requireCamera", value)}
              />
              <ToggleRow
                Icon={Users}
                label="Enable Face Detection"
                description="Watches whether a face is visible during the exam."
                checked={camera.faceDetectionEnabled}
                disabled={!camera.enabled}
                onChange={value => setMonitoring("faceDetectionEnabled", value)}
              />
              <ToggleRow
                Icon={Check}
                label="Allow Only One Face"
                description="Needs face detection and multiple-face detection to be on."
                checked={camera.allowSingleFace}
                disabled={!camera.enabled || !camera.faceDetectionEnabled || !camera.multipleFaceDetection}
                onChange={value => setMonitoring("allowSingleFace", value)}
              />
              <ToggleRow
                Icon={Users}
                label="Multiple Face Detection"
                description="Flags an incident when more than one face appears."
                checked={camera.multipleFaceDetection}
                disabled={!camera.enabled || !camera.faceDetectionEnabled}
                onChange={value => setMonitoring("multipleFaceDetection", value)}
              />
            </div>
          </div>

          <div className="ct-subgroup">
            <h4><Clock size={14} aria-hidden="true" /> Incident response</h4>
            <div className="ct-toggle-stack two">
              <ToggleRow
                Icon={CheckCircle2}
                label="Allow Camera Reconnection"
                description="Lets a student reconnect after a brief camera drop."
                checked={camera.allowCameraReconnection}
                disabled={!camera.enabled}
                onChange={value => setMonitoring("allowCameraReconnection", value)}
              />
              <ToggleRow
                Icon={Send}
                label="Automatically Submit Test When Face Is Missing"
                description="Submits saved answers when the missing-face countdown ends."
                checked={camera.autoSubmitOnFaceMissing}
                disabled={!camera.enabled || !camera.faceDetectionEnabled}
                onChange={value => setMonitoring("autoSubmitOnFaceMissing", value)}
              />
            </div>

            <div className="ct-grid two ct-monitor-fields">
              <Field
                id="ctFaceTimeout"
                label="Face Disappearance Timeout (seconds)"
                hint="Between 1 and 120 seconds."
              >
                <input
                  id="ctFaceTimeout"
                  className="ct-input"
                  type="number"
                  min="1"
                  max="120"
                  disabled={!camera.enabled}
                  value={camera.faceMissingTimeout}
                  onChange={(e) => setMonitoring("faceMissingTimeout", Number(e.target.value) || 1)}
                />
              </Field>
              <Field id="ctWarningMessage" label="Warning Message" hint="Shown to the student when an incident starts.">
                <textarea
                  id="ctWarningMessage"
                  className="ct-input"
                  rows={2}
                  disabled={!camera.enabled}
                  value={camera.warningMessage}
                  onChange={(e) => setMonitoring("warningMessage", e.target.value)}
                />
              </Field>
            </div>
          </div>

          <div className="ct-explanation">
            <ShieldCheck size={15} aria-hidden="true" />
            <p>
              {!camera.enabled
                ? "Camera monitoring is off. No webcam permission or face detection will be requested for this test."
                : `Students see a small live preview. A face missing, more than one face, or a disconnected camera shows your warning message and starts a ${camera.faceMissingTimeout}-second countdown. ` +
                  (camera.autoSubmitOnFaceMissing
                    ? "When the countdown ends, their saved answers are submitted automatically."
                    : "When the countdown ends, the incident is recorded but the test keeps running.")}
            </p>
          </div>
        </div>
      </Section>

      <Section
        id="ctQuestions"
        step={6}
        Icon={ListChecks}
        title="Questions Builder"
        description="Write each question, its options, the correct answer and its points."
        badge={`${draft.questions.length} questions Â· ${totalPoints} points`}
      >
        {noQuestionsIssue && (
          <div className="ct-inline-error" role="alert"><AlertCircle size={15} aria-hidden="true" /> {noQuestionsIssue}</div>
        )}

        <div className="ct-question-list">
          {draft.questions.map((q, i) => {
            const textIssue = problems.includes(`Question ${i + 1}: text is required.`) ? "Question text is required." : "";
            const optionIssues = problems.filter(problem =>
              problem.startsWith(`Question ${i + 1}: add at least 2 options.`) ||
              problem.startsWith(`Question ${i + 1}: fill every option.`)
            );
            const correctIssue = problems.includes(`Question ${i + 1}: choose the correct answer.`) ? "Choose the correct answer." : "";
            const pointsIssue = problems.includes(`Question ${i + 1}: points must be at least 1.`) ? "Points must be at least 1." : "";

            return (
              <article className={`ct-question${textIssue || optionIssues.length || correctIssue || pointsIssue ? " has-error" : ""}`} key={i}>
                <div className="ct-question-top">
                  <span className="ct-question-badge" aria-hidden="true">Q{i + 1}</span>
                  <div className="ct-question-meta">
                    <strong>Question {i + 1}</strong>
                    <span>{q.options.length} options Â· {Number(q.points) > 0 ? Number(q.points) : 0} points</span>
                  </div>
                  <button
                    type="button"
                    className="ct-icon-btn"
                    onClick={() => change(d => { d.questions.splice(i, 1); })}
                  >
                    <Trash2 size={14} aria-hidden="true" /> Delete
                  </button>
                </div>

                <Field id={`ctQText${i}`} label="Question text" error={textIssue}>
                  <input
                    id={`ctQText${i}`}
                    className="ct-input"
                    value={q.text}
                    onChange={(e) => change(d => { d.questions[i].text = e.target.value; })}
                    placeholder="Type your question..."
                    aria-invalid={!!textIssue}
                  />
                </Field>

                <div className="ct-options-head">
                  <strong>Answer options</strong>
                  <span>Click the circle to mark the correct answer</span>
                </div>

                <div className="ct-options">
                  {q.options.map((option, j) => (
                    <div className={`ct-option${q.correctIndex === j ? " is-correct" : ""}`} key={j}>
                      <input
                        type="radio"
                        id={`ctQCorrect${i}_${j}`}
                        name={"correct-" + i}
                        aria-label={"Mark " + letter(j) + " as the correct answer"}
                        checked={q.correctIndex === j}
                        onChange={() => change(d => { d.questions[i].correctIndex = j; })}
                      />
                      <label className="ct-option-letter" htmlFor={`ctQCorrect${i}_${j}`}>{letter(j)}</label>
                      <input
                        className="ct-option-input"
                        value={option}
                        onChange={(e) => change(d => { d.questions[i].options[j] = e.target.value; })}
                        placeholder={"Option " + letter(j)}
                      />
                      {q.correctIndex === j && (
                        <span className="ct-correct-tag"><CheckCircle2 size={13} aria-hidden="true" /> Correct answer</span>
                      )}
                      {q.options.length > 2 && (
                        <button
                          type="button"
                          className="ct-option-remove"
                          aria-label={"Remove option " + letter(j)}
                          onClick={() => removeOption(i, j)}
                        >
                          <Trash2 size={13} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {optionIssues.length > 0 && (
                  <p className="ct-field-error"><AlertCircle size={13} aria-hidden="true" /> {optionIssues.join(" ")}</p>
                )}
                {correctIssue && (
                  <p className="ct-field-error"><AlertCircle size={13} aria-hidden="true" /> {correctIssue}</p>
                )}

                <button
                  type="button"
                  className="ct-add-option"
                  onClick={() => change(d => { d.questions[i].options.push(""); })}
                >
                  <Plus size={14} aria-hidden="true" /> Add option
                </button>

                <div className="ct-question-footer">
                  <label htmlFor={`ctQPoints${i}`}>Points for this question</label>
                  <div className="ct-points-wrap">
                    <input
                      id={`ctQPoints${i}`}
                      className="ct-input ct-points-input"
                      type="number"
                      min="1"
                      value={q.points}
                      onChange={(e) => change(d => { d.questions[i].points = Number(e.target.value) || 1; })}
                      aria-invalid={!!pointsIssue}
                    />
                    <span>points</span>
                  </div>
                </div>
                {pointsIssue && (
                  <p className="ct-field-error"><AlertCircle size={13} aria-hidden="true" /> {pointsIssue}</p>
                )}
              </article>
            );
          })}
        </div>

        <button
          type="button"
          className="ct-add-question"
          onClick={() => change(d => { d.questions.push(blankQuestion()); })}
        >
          <Plus size={16} aria-hidden="true" /> Add question
        </button>
      </Section>

      <Section
        id="ctSave"
        step={7}
        Icon={Save}
        title="Validation and Save Actions"
        description="Review any blockers, then save a draft or publish to your classes."
      >
        {problems.length ? (
          <div className="ct-validation error" role="status">
            <div className="ct-validation-head"><AlertCircle size={16} aria-hidden="true" /> Complete these fields before saving:</div>
            <ul>
              {problems.map((problem, i) => <li key={i}>{problem}</li>)}
            </ul>
          </div>
        ) : (
          <div className="ct-validation ok" role="status">
            <CheckCircle2 size={16} aria-hidden="true" /> All required fields are complete.
          </div>
        )}

        {publishOnlyProblems.length > 0 && (
          <div className="ct-validation warning" role="status">
            <div className="ct-validation-head"><AlertCircle size={16} aria-hidden="true" /> Publishing is disabled until this is fixed:</div>
            <ul>
              {publishOnlyProblems.map((problem, i) => <li key={i}>{problem}</li>)}
            </ul>
          </div>
        )}

        <div className="ct-actions">
          <button
            type="button"
            className="ct-action-btn primary"
            disabled={problems.length > 0}
            onClick={() => save(false)}
          >
            <Save size={16} aria-hidden="true" /> Save (draft only)
          </button>
          <button
            type="button"
            className="ct-action-btn success"
            disabled={publishProblems.length > 0}
            onClick={() => save(true)}
          >
            <Send size={16} aria-hidden="true" /> Save &amp; publish
          </button>
        </div>

        <p className="ct-action-note" aria-live="polite">
          {problems.length
            ? `${problems.length} item${problems.length === 1 ? "" : "s"} must be fixed before a draft can be saved.`
            : publishOnlyProblems.length
              ? "The draft is ready. Select at least one class to enable publishing."
              : "Ready to save as a draft or publish to the selected classes."}
        </p>
      </Section>
    </div>
  );
}
```

---

## frontend\src\StudentTests.jsx

```jsx
import React, { useEffect, useMemo, useState } from "react";
import { api, fmtDate } from "./api";
import {
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Clock,
  GraduationCap,
  ListChecks,
  Play,
  Search,
  Target,
  TrendingUp,
  X
} from "lucide-react";

const TABS = [
  { key: "all", label: "All Tests" },
  { key: "available", label: "Available" },
  { key: "completed", label: "Completed" }
];

function StatCard({ Icon, label, value, tone }) {
  return (
    <div className={`st-stat ${tone}`}>
      <span className="st-stat-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="st-stat-label">{label}</span>
      <strong className="st-stat-value">{value}</strong>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="st-skeleton" aria-hidden="true">
      <div className="st-sk-line short" />
      <div className="st-sk-line wide" />
      <div className="st-sk-block" />
      <div className="st-sk-line" />
    </div>
  );
}

function EmptyState({ Icon, title, text }) {
  return (
    <div className="st-empty">
      <span className="st-empty-icon"><Icon size={24} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

export default function StudentTests({ refresh, onStart, onReview, onToast }) {
  const [tests, setTests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [tab, setTab] = useState("all");
  const [search, setSearch] = useState("");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api("/api/tests")
      .then(data => {
        if (!alive) return;
        setTests(Array.isArray(data) ? data : []);
        setError("");
      })
      .catch(e => {
        if (!alive) return;
        setTests([]);
        setError(e.message);
        onToast(e.message, "err");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // The refresh counter is the existing reload trigger; onToast is intentionally
    // not a dependency because App recreates it on every render.
  }, [refresh]);

  const stats = useMemo(() => {
    const completed = tests.filter(t => t.myAttempt);
    const totalPercentage = completed.reduce((sum, t) => sum + (Number(t.myAttempt.percentage) || 0), 0);
    return {
      all: tests.length,
      available: tests.length - completed.length,
      completed: completed.length,
      average: completed.length ? Math.round(totalPercentage / completed.length) : 0
    };
  }, [tests]);

  const visibleTests = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return tests.filter(t => {
      if (tab === "available" && t.myAttempt) return false;
      if (tab === "completed" && !t.myAttempt) return false;
      if (!needle) return true;
      const title = String(t.title || "").toLowerCase();
      const subject = String(t.subject || "").toLowerCase();
      return title.includes(needle) || subject.includes(needle);
    });
  }, [tests, tab, search]);

  return (
    <section className="student-tests" aria-labelledby="studentTestsTitle">
      <header className="st-hero">
        <div className="st-hero-copy">
          <span className="st-eyebrow"><GraduationCap size={14} aria-hidden="true" /> Student exams</span>
          <h2 id="studentTestsTitle">My Tests</h2>
          <p>Explore your exams, track your progress, and review your performance.</p>
        </div>
        <span className="st-hero-icon" aria-hidden="true"><ClipboardList size={28} /></span>
      </header>

      <div className="st-stats" aria-label="Exam activity summary">
        <StatCard Icon={ClipboardList} label="Total Tests" value={stats.all} tone="navy" />
        <StatCard Icon={Play} label="Available Tests" value={stats.available} tone="blue" />
        <StatCard Icon={CheckCircle2} label="Completed Tests" value={stats.completed} tone="green" />
        <StatCard Icon={TrendingUp} label="Average Score" value={`${stats.average}%`} tone="amber" />
      </div>

      <div className="st-toolbar">
        <div className="st-tabs" role="tablist" aria-label="Test categories">
          {TABS.map(item => (
            <button
              type="button"
              key={item.key}
              role="tab"
              aria-selected={tab === item.key}
              className={tab === item.key ? "active" : ""}
              onClick={() => setTab(item.key)}
            >
              {item.label}
              <span>{stats[item.key]}</span>
            </button>
          ))}
        </div>

        <label className="st-search">
          <Search size={16} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
            placeholder="Search by title or subject"
            aria-label="Search by title or subject"
          />
          {search && (
            <button type="button" className="st-clear" onClick={() => setSearch("")} aria-label="Clear search">
              <X size={15} aria-hidden="true" />
            </button>
          )}
        </label>
      </div>

      {loading ? (
        <div className="st-grid" aria-label="Loading tests">
          {[1, 2, 3, 4].map(n => <SkeletonCard key={n} />)}
        </div>
      ) : visibleTests.length ? (
        <div className="st-grid">
          {visibleTests.map(t => {
            const done = !!t.myAttempt;
            const attempt = t.myAttempt;
            const percent = Math.max(0, Math.min(100, Number(attempt && attempt.percentage) || 0));
            return (
              <article className="st-card" key={t._id}>
                <div className="st-card-top">
                  <span className={`st-status ${done ? "completed" : "available"}`}>
                    {done ? <CheckCircle2 size={13} aria-hidden="true" /> : <Play size={13} aria-hidden="true" />}
                    {done ? "Completed" : "Available"}
                  </span>
                  <span className="st-card-subject">
                    <BookOpen size={13} aria-hidden="true" /> {t.subject || "General"}
                  </span>
                </div>

                <h3>{t.title}</h3>
                {t.description && <p className="st-desc">{t.description}</p>}

                <div className="st-meta">
                  <span><ListChecks size={14} aria-hidden="true" /> {t.questions ? t.questions.length : 0} questions</span>
                  <span><Clock size={14} aria-hidden="true" /> {t.durationMinutes} min</span>
                  {done && <span><CalendarDays size={14} aria-hidden="true" /> {fmtDate(attempt.submittedAt)}</span>}
                </div>

                {done ? (
                  <div className="st-score">
                    <div className="st-score-main">
                      <Target size={18} aria-hidden="true" />
                      <strong>{percent}%</strong>
                      <span>{attempt.score}/{attempt.totalPoints} points</span>
                    </div>
                    <div className="st-score-bar"><span style={{ width: `${percent}%` }} /></div>
                  </div>
                ) : (
                  <p className="st-available-note">This exam is published for your class. You can start it now.</p>
                )}

                <div className="st-actions">
                  {done ? (
                    <button type="button" className="btn sm" onClick={() => onReview(t.myAttempt)}>
                      <CheckCircle2 size={15} aria-hidden="true" /> Review Answers
                    </button>
                  ) : (
                    <button type="button" className="btn primary sm" onClick={() => onStart(t)}>
                      <Play size={15} aria-hidden="true" /> Start Exam
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <EmptyState
          Icon={error ? X : search ? Search : tab === "completed" ? CheckCircle2 : ClipboardList}
          title={error ? "Couldn't load your tests" : search ? "No tests match your search." : tab === "completed" ? "No completed tests yet" : "No tests available right now"}
          text={error
            ? "Your tests could not be loaded. Please try again in a moment."
            : search
              ? "Try another title or subject, or clear the search."
              : tab === "completed"
                ? "Finish an exam and your result will appear here."
                : "Your exams will appear here once your teacher publishes them."}
        />
      )}
    </section>
  );
}
```

---

## frontend\src\TakeExam.jsx

```jsx
import React, { useEffect, useRef, useState } from "react";
import { api, letter } from "./api";
import { PROCTOR, shouldAutoCancel, soundLevel } from "./proctor";
import { cameraMonitoringOf, incidentDescription } from "./monitoring";

const MONITOR_INTERVAL_MS = 250;
const HEARTBEAT_MS = 15000;

// Read the teacher's choices safely. A microphone never stands alone, and a
// camera-only device is accepted only when the teacher explicitly allowed it.
export function examSecurity(test) {
  const value = (test && test.antiCheating) || {};
  const requireCamera = value.requireCamera === true;
  const requireMicrophone = requireCamera && value.requireMicrophone === true;
  return {
    requireCamera,
    requireMicrophone,
    allowCameraOnly: requireMicrophone && value.allowCameraOnly === true
  };
}

function deviceLabel(policy) {
  return policy.requireMicrophone ? "camera and microphone" : "camera";
}

function sentence(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function permissionMessage(error, policy) {
  const label = deviceLabel(policy);
  const name = error && error.name;
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return `Permission for ${label} was denied. Allow access in your browser, then try again.`;
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return `${sentence(label)} not found. Connect the device, or ask your teacher to allow a camera-only device.`;
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return `${sentence(label)} is busy in another app. Close that app and try again.`;
  }
  if (name === "OverconstrainedError") {
    return `Your device cannot provide the requested ${label}. Try again with another device.`;
  }
  if (name === "SecurityError") {
    return `${sentence(label)} access needs HTTPS or localhost.`;
  }
  const detail = error && error.message ? ` ${error.message}` : "";
  return `Could not start ${label}.${detail}`;
}

export default function TakeExam({ test, onCancel, onSubmit, onAutoCancel }) {
  const totalSeconds = test.durationMinutes * 60;
  const policy = examSecurity(test);
  const questionCopyDisabled = test.disableQuestionCopying === true;
  // An enabled cameraMonitoring config takes precedence: the older
  // anti-cheating rules stay untouched for tests that do not use it.
  const initialCameraConfig = cameraMonitoringOf(test && test.cameraMonitoring);
  const [cameraConfig, setCameraConfig] = useState(initialCameraConfig);
  const monitored = cameraConfig.enabled === true;
  const needsDeviceCheck = monitored
    ? cameraConfig.requireCamera
    : policy.requireCamera || policy.requireMicrophone;
  // Automatic cancel only makes sense when both devices are truly present.
  const watchesProctor = !monitored && policy.requireCamera && policy.requireMicrophone && !policy.allowCameraOnly;

  const [seconds, setSeconds] = useState(totalSeconds);
  const [answers, setAnswers] = useState(Array(test.questions.length).fill(-1));
  const [finished, setFinished] = useState(false);
  const [security, setSecurity] = useState(needsDeviceCheck ? "pending" : "ready");
  const [securityError, setSecurityError] = useState("");
  const [stream, setStream] = useState(null);
  const [cameraOnly, setCameraOnly] = useState(false);
  const [proctorStatus, setProctorStatus] = useState("");
  const streamRef = useRef(null);
  const previewRef = useRef(null);
  const questionsRef = useRef(null);
  const faceDetectorRef = useRef(null);
  const detectorReadyRef = useRef(false);
  const audioReadyRef = useRef(false);
  const lastFaceSeenRef = useRef(Date.now());
  const voiceHitsRef = useRef(0);
  const cancelledByProctorRef = useRef(false);

  // Configurable monitoring state. Everything stays local except incidents,
  // heartbeats and the final submit â€” no video or audio is uploaded.
  const [cameraStatus, setCameraStatus] = useState(monitored ? "Starting camera..." : "");
  const [faceStatus, setFaceStatus] = useState(monitored ? "Face check starting..." : "");
  const [monitorWarning, setMonitorWarning] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [disconnectAt, setDisconnectAt] = useState(0);
  const monitorSessionRef = useRef(null);
  const answersRef = useRef(answers);
  const secondsRef = useRef(seconds);
  const missingSinceRef = useRef(null);
  const multiSinceRef = useRef(null);
  const reportedRef = useRef({ face_missing: false, multiple_faces: false, camera_disconnected: false });
  const reconnectStartedRef = useRef(false);
  const disconnectSinceRef = useRef(null);
  answersRef.current = answers;
  secondsRef.current = seconds;

  // The teacher's saved rules are the source of truth. The test response also
  // carries them, but this route fetches them again before monitoring starts.
  useEffect(() => {
    if (!initialCameraConfig.enabled) return undefined;
    let cancelled = false;
    api(`/api/tests/${test._id}/monitoring`, "GET")
      .then(data => {
        if (!cancelled && data && data.cameraMonitoring) {
          setCameraConfig(cameraMonitoringOf(data.cameraMonitoring));
        }
      })
      .catch(e => { if (!cancelled) setMonitorWarning(e.message); });
    return () => { cancelled = true; };
  }, [test._id, initialCameraConfig.enabled]);

  // The teacher's rule is scoped to this test's question list. Other exam
  // content, controls and navigation are untouched.
  useEffect(() => {
    if (!questionCopyDisabled) return undefined;
    const node = questionsRef.current;
    if (!node) return undefined;

    function blockQuestionCopy(event) {
      event.preventDefault();
      if (event.type === "copy" && event.clipboardData) {
        event.clipboardData.setData("text/plain", "");
      }
    }
    node.addEventListener("copy", blockQuestionCopy, true);
    node.addEventListener("contextmenu", blockQuestionCopy, true);
    node.addEventListener("selectstart", blockQuestionCopy, true);
    return () => {
      node.removeEventListener("copy", blockQuestionCopy, true);
      node.removeEventListener("contextmenu", blockQuestionCopy, true);
      node.removeEventListener("selectstart", blockQuestionCopy, true);
    };
  }, [questionCopyDisabled, security]);

  function submit(auto, meta) {
    if (finished) return;
    const answered = answers.filter(a => a >= 0).length;
    if (!auto && answered < test.questions.length &&
        !window.confirm(`You answered ${answered} of ${test.questions.length}. Submit anyway?`)) return;
    setFinished(true);
    const extra = monitored
      ? Object.assign({ sessionId: monitorSessionRef.current || undefined }, meta || {})
      : undefined;
    onSubmit(answers, totalSeconds - seconds, auto, extra);
  }

  function autoSubmitFromMonitor(reason) {
    if (finished) return;
    setFinished(true);
    releaseDevices();
    onSubmit(answersRef.current, totalSeconds - secondsRef.current, true, {
      sessionId: monitorSessionRef.current || undefined,
      autoSubmitted: true,
      autoSubmitReason: reason
    });
  }

  function releaseDevices() {
    const active = streamRef.current;
    if (active) active.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setStream(null);
  }

  function cancelAutomatically(message) {
    if (finished || cancelledByProctorRef.current) return;
    cancelledByProctorRef.current = true;
    setFinished(true);
    releaseDevices();
    if (onAutoCancel) onAutoCancel(message);
    else onCancel();
  }

  async function allowDevices() {
    setSecurityError("");
    setCameraOnly(false);

    // Configurable mode only needs the camera. The microphone rules stay in
    // the older anti-cheating mode above.
    if (monitored) {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        setSecurityError("Camera access needs HTTPS or localhost. Open this page from http://localhost or an HTTPS address.");
        return;
      }
      setSecurity("requesting");
      try {
        const active = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        streamRef.current = active;
        setStream(active);
        setCameraStatus("Camera on Â· monitoring active");
        setSecurity("ready");
      } catch (e) {
        setSecurity("pending");
        setSecurityError(permissionMessage(e, { requireCamera: true, requireMicrophone: false, allowCameraOnly: false }));
      }
      return;
    }

    const label = deviceLabel(policy);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setSecurityError(`${sentence(label)} access needs HTTPS or localhost. Open this page from http://localhost or an HTTPS address.`);
      return;
    }

    setSecurity("requesting");
    const video = policy.requireCamera
      ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
      : false;
    let active = null;

    try {
      active = await navigator.mediaDevices.getUserMedia({
        video: video,
        audio: policy.requireMicrophone
      });
    } catch (firstError) {
      if (policy.requireCamera && policy.requireMicrophone && policy.allowCameraOnly) {
        try {
          active = await navigator.mediaDevices.getUserMedia({ video: video, audio: false });
          setCameraOnly(true);
        } catch (cameraError) {
          const cameraPolicy = { requireCamera: true, requireMicrophone: false, allowCameraOnly: false };
          setSecurity("pending");
          setSecurityError(`${permissionMessage(firstError, policy)} ${permissionMessage(cameraError, cameraPolicy)}`);
          return;
        }
      } else {
        setSecurity("pending");
        setSecurityError(permissionMessage(firstError, policy));
        return;
      }
    }

    streamRef.current = active;
    setStream(active);
    setSecurity("ready");
  }

  // Stop the camera and microphone when the student leaves the exam.
  useEffect(() => () => {
    const active = streamRef.current;
    if (active) active.getTracks().forEach(track => track.stop());
  }, []);

  // Attach the live preview once the browser has granted access.
  useEffect(() => {
    const videoElement = previewRef.current;
    if (!videoElement) return undefined;
    videoElement.srcObject = stream || null;
    if (stream) videoElement.play().catch(() => {});
    return () => { videoElement.srcObject = null; };
  }, [stream, security]);

  // Watch for a face leaving the camera while sound is heard. This runs only
  // when the teacher required both devices and did not allow camera-only use.
  useEffect(() => {
    if (security !== "ready" || !watchesProctor || !stream || cameraOnly) return undefined;
    let stopped = false;
    let audioContext = null;
    let source = null;
    let analyser = null;
    let samples = null;
    let faceTimer = null;
    let audioTimer = null;
    const base = import.meta.env.BASE_URL || "/";
    const asset = name => (base.endsWith("/") ? base : base + "/") + name;

    lastFaceSeenRef.current = Date.now();
    voiceHitsRef.current = 0;
    detectorReadyRef.current = false;
    audioReadyRef.current = false;
    setProctorStatus("Starting face and sound check...");

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      try {
        audioContext = new AudioCtx();
        source = audioContext.createMediaStreamSource(stream);
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        samples = new Uint8Array(analyser.fftSize);
        audioReadyRef.current = true;
        if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      } catch (e) {
        audioReadyRef.current = false;
      }
    }

    (async () => {
      try {
        const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const fileset = await FilesetResolver.forVisionTasks(asset("mediapipe-wasm"));
        const options = delegate => ({
          baseOptions: {
            modelAssetPath: asset("models/blaze_face_short_range.tflite"),
            delegate: delegate
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5
        });
        let detector = null;
        try {
          detector = await FaceDetector.createFromOptions(fileset, options("GPU"));
        } catch (gpuError) {
          detector = await FaceDetector.createFromOptions(fileset, options("CPU"));
        }
        if (stopped) {
          if (detector && typeof detector.close === "function") detector.close();
          return;
        }
        faceDetectorRef.current = detector;
        detectorReadyRef.current = true;
        // Give the student a fresh short window once detection actually starts,
        // so loading time is not counted as a face being away.
        lastFaceSeenRef.current = Date.now();
        setProctorStatus(audioReadyRef.current
          ? "Face and sound check active"
          : "Microphone sound check unavailable; face-away check active");
      } catch (e) {
        if (!stopped) {
          detectorReadyRef.current = false;
          setProctorStatus(audioReadyRef.current
            ? "Face check unavailable; voice check active"
            : "Face and sound check unavailable on this browser");
        }
      }
    })();

    if (analyser && samples) {
      audioTimer = setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        const level = soundLevel(samples);
        voiceHitsRef.current = level > PROCTOR.voiceRms
          ? voiceHitsRef.current + 1
          : Math.max(0, voiceHitsRef.current - 1);
      }, PROCTOR.audioIntervalMs);
    }

    faceTimer = setInterval(() => {
      if (detectorReadyRef.current) {
        const videoElement = previewRef.current;
        if (videoElement && videoElement.readyState >= 2) {
          try {
            const result = detector.detectForVideo(videoElement, performance.now());
            const faces = result && result.detections ? result.detections.length : 0;
            if (faces > 0) lastFaceSeenRef.current = Date.now();
          } catch (e) {
            // A dropped video frame is not proof of cheating; keep watching.
          }
        }
      }
      const awayMs = Date.now() - lastFaceSeenRef.current;
      const voiceHits = voiceHitsRef.current;
      if (shouldAutoCancel({ awayMs, voiceHits, detectorReady: detectorReadyRef.current })) {
        const reason = voiceHits >= PROCTOR.voiceSamples
          ? "another voice was heard"
          : "your face left the camera";
        cancelAutomatically(`Test cancelled automatically: ${reason}. You may start the test again.`);
      }
    }, PROCTOR.faceIntervalMs);

    return () => {
      stopped = true;
      if (audioTimer) clearInterval(audioTimer);
      if (faceTimer) clearInterval(faceTimer);
      detectorReadyRef.current = false;
      const activeDetector = faceDetectorRef.current;
      if (activeDetector && typeof activeDetector.close === "function") {
        try { activeDetector.close(); } catch (e) { /* already closed */ }
      }
      faceDetectorRef.current = null;
      if (source) { try { source.disconnect(); } catch (e) { /* already closed */ } }
      if (audioContext) audioContext.close().catch(() => {});
      audioReadyRef.current = false;
      setProctorStatus("");
    };
  }, [security, stream, cameraOnly, watchesProctor]);

  // ---- Configurable camera monitoring (only when the teacher enabled it) ----

  // One session per student and test. The dashboard reads lastSeen to show who
  // is currently taking the exam.
  useEffect(() => {
    if (!monitored || security !== "ready" || finished) return undefined;
    let cancelled = false;
    api(`/api/tests/${test._id}/monitoring/session`, "POST", {})
      .then(data => { if (!cancelled) monitorSessionRef.current = data.sessionId; })
      .catch(e => { if (!cancelled) setMonitorWarning(e.message); });
    return () => { cancelled = true; };
  }, [monitored, security, finished, test._id]);

  useEffect(() => {
    if (!monitored || security !== "ready" || finished) return undefined;
    function beat() {
      if (!monitorSessionRef.current) return;
      api(`/api/tests/${test._id}/monitoring/heartbeat`, "POST", {
        status: monitorWarning ? "warning" : "in_progress"
      }).catch(() => {});
    }
    beat();
    const timer = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [monitored, security, finished, test._id, monitorWarning]);

  // When the teacher did not require permission, still try to start the camera
  // but never block the exam if the browser refuses it.
  useEffect(() => {
    if (!monitored || cameraConfig.requireCamera || security !== "ready" || finished) return undefined;
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        setCameraStatus("Camera unavailable on this browser");
        setFaceStatus("Face check paused; camera is unavailable");
        return;
      }
      try {
        const active = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        if (cancelled) { active.getTracks().forEach(track => track.stop()); return; }
        streamRef.current = active;
        setStream(active);
        setCameraStatus("Camera on Â· monitoring active");
      } catch (e) {
        if (!cancelled) {
          setCameraStatus("Camera not allowed; monitoring paused");
          setFaceStatus("Face check paused; camera is not allowed");
        }
      }
    }
    start();
    return () => { cancelled = true; };
  }, [monitored, cameraConfig.requireCamera, security, finished]);

  async function reconnectCamera() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setCameraStatus("Camera unavailable on this browser");
      reconnectStartedRef.current = false;
      return;
    }
    try {
      const old = streamRef.current;
      if (old) old.getTracks().forEach(track => track.stop());
      const active = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      if (finished) { active.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = active;
      setStream(active);
      setCameraStatus("Camera reconnected Â· monitoring active");
      disconnectSinceRef.current = null;
      setDisconnectAt(0);
      setCountdown(0);
      setMonitorWarning("");
      reportedRef.current.camera_disconnected = false;
      reconnectStartedRef.current = false;
    } catch (e) {
      reconnectStartedRef.current = false;
      setCameraStatus("Camera still disconnected");
    }
  }

  // Live face detection. The detector runs locally; only incident text is sent.
  useEffect(() => {
    if (!monitored || security !== "ready" || !stream || finished ||
        !cameraConfig.faceDetectionEnabled || disconnectAt) return undefined;
    let stopped = false;
    let detector = null;
    let detectorReady = false;
    let timer = null;
    const timeoutMs = cameraConfig.faceMissingTimeout * 1000;
    const base = import.meta.env.BASE_URL || "/";
    const asset = name => (base.endsWith("/") ? base : base + "/") + name;

    (async () => {
      try {
        const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const fileset = await FilesetResolver.forVisionTasks(asset("mediapipe-wasm"));
        const options = delegate => ({
          baseOptions: {
            modelAssetPath: asset("models/blaze_face_short_range.tflite"),
            delegate: delegate
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5
        });
        try {
          detector = await FaceDetector.createFromOptions(fileset, options("GPU"));
        } catch (gpuError) {
          detector = await FaceDetector.createFromOptions(fileset, options("CPU"));
        }
        if (stopped) {
          if (detector && typeof detector.close === "function") detector.close();
          return;
        }
        detectorReady = true;
        missingSinceRef.current = Date.now();
        setFaceStatus("Face detection active");
      } catch (e) {
        if (!stopped) setFaceStatus("Face detection unavailable on this browser");
      }
    })();

    async function report(type) {
      if (reportedRef.current[type]) return;
      reportedRef.current[type] = true;
      try {
        const data = await api(`/api/tests/${test._id}/monitoring/incident`, "POST", {
          incidentType: type,
          durationSeconds: cameraConfig.faceMissingTimeout
        });
        if (stopped) return;
        if (data.action === "auto_submit") autoSubmitFromMonitor(data.reason || incidentDescription(type));
        else if (data.action === "record_only") setMonitorWarning(data.warningMessage || "Incident recorded.");
      } catch (e) {
        if (!stopped) setMonitorWarning(e.message);
      }
    }

    timer = setInterval(() => {
      if (stopped) return;
      if (!detectorReady) return;
      const now = Date.now();
      let faces = 0;
      const video = previewRef.current;
      if (video && video.readyState >= 2) {
        try {
          const result = detector.detectForVideo(video, performance.now());
          faces = result && result.detections ? result.detections.length : 0;
        } catch (e) {
          // One dropped frame is not an incident; the next check continues.
          return;
        }
      }
      setFaceStatus(faces === 0 ? "No face detected" : faces === 1 ? "One face detected" : `${faces} faces detected`);

      const checkMultiple = cameraConfig.multipleFaceDetection && cameraConfig.allowSingleFace;
      let active = null;
      if (checkMultiple && faces > 1) {
        multiSinceRef.current = multiSinceRef.current || now;
        active = { type: "multiple_faces", since: multiSinceRef.current };
        missingSinceRef.current = null;
        reportedRef.current.face_missing = false;
      } else if (faces === 0) {
        missingSinceRef.current = missingSinceRef.current || now;
        active = { type: "face_missing", since: missingSinceRef.current };
        multiSinceRef.current = null;
        reportedRef.current.multiple_faces = false;
      } else {
        missingSinceRef.current = null;
        multiSinceRef.current = null;
        reportedRef.current.face_missing = false;
        reportedRef.current.multiple_faces = false;
      }

      if (active) {
        const remaining = timeoutMs - (now - active.since);
        setCountdown(Math.max(0, Math.ceil(remaining / 1000)));
        setMonitorWarning(cameraConfig.warningMessage);
        if (remaining <= 0) report(active.type);
      } else {
        setCountdown(0);
        setMonitorWarning("");
      }
    }, MONITOR_INTERVAL_MS);

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      if (detector && typeof detector.close === "function") {
        try { detector.close(); } catch (e) { /* already closed */ }
      }
      setFaceStatus("");
    };
  }, [monitored, security, stream, finished, cameraConfig.faceDetectionEnabled,
    cameraConfig.multipleFaceDetection, cameraConfig.allowSingleFace,
    cameraConfig.faceMissingTimeout, cameraConfig.warningMessage, disconnectAt, test._id]);

  // Camera disconnection or permission revocation.
  useEffect(() => {
    if (!monitored || security !== "ready" || finished || !stream) return undefined;
    const track = stream.getVideoTracks()[0];
    if (!track) return undefined;
    function onProblem() {
      if (finished || disconnectSinceRef.current) return;
      disconnectSinceRef.current = Date.now();
      setDisconnectAt(disconnectSinceRef.current);
      setCameraStatus("Camera disconnected");
      setMonitorWarning(cameraConfig.warningMessage);
      if (cameraConfig.allowCameraReconnection && !reconnectStartedRef.current) {
        reconnectStartedRef.current = true;
        reconnectCamera();
      }
    }
    track.addEventListener("ended", onProblem);
    track.addEventListener("mute", onProblem);
    return () => {
      track.removeEventListener("ended", onProblem);
      track.removeEventListener("mute", onProblem);
    };
  }, [monitored, security, finished, stream, cameraConfig.allowCameraReconnection, cameraConfig.warningMessage]);

  useEffect(() => {
    if (!monitored || finished || !disconnectAt) return undefined;
    let reported = false;
    const timeoutMs = cameraConfig.faceMissingTimeout * 1000;
    const timer = setInterval(() => {
      const remaining = timeoutMs - (Date.now() - disconnectAt);
      setCountdown(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining <= 0 && !reported) {
        reported = true;
        api(`/api/tests/${test._id}/monitoring/incident`, "POST", {
          incidentType: "camera_disconnected",
          durationSeconds: cameraConfig.faceMissingTimeout
        }).then(data => {
          if (data.action === "auto_submit") {
            autoSubmitFromMonitor(data.reason || incidentDescription("camera_disconnected"));
          }
        }).catch(() => {});
      }
    }, MONITOR_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [monitored, finished, disconnectAt, cameraConfig.faceMissingTimeout, test._id]);

  // The timer only starts after the teacher's device check has passed.
  useEffect(() => {
    if (security !== "ready") return undefined;
    const timer = setInterval(() => setSeconds(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [security]);

  // When time reaches zero, grade automatically.
  useEffect(() => {
    if (security === "ready" && seconds === 0) submit(true);
  }, [seconds, security]);

  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const rest = String(seconds % 60).padStart(2, "0");
  const answered = answers.filter(a => a >= 0).length;

  if (security !== "ready") {
    if (monitored) {
      return (
        <div className="card security-gate">
          <h2>Camera monitoring required</h2>
          <p className="meta">
            Your teacher enabled AI camera monitoring for this test. Allow the camera before the timer starts.
          </p>
          <ul className="device-list">
            <li>Camera must be allowed</li>
            {cameraConfig.faceDetectionEnabled && <li>Face detection starts automatically</li>}
            {cameraConfig.multipleFaceDetection && cameraConfig.allowSingleFace && <li>Only one face may be in front of the camera</li>}
            {cameraConfig.autoSubmitOnFaceMissing && <li>Saved answers may be submitted automatically after a warning</li>}
          </ul>
          <p className="meta">The preview stays on your device. Nothing is recorded or uploaded.</p>
          {securityError && <div className="validation-box" role="alert">{securityError}</div>}
          <div className="form-actions">
            <button type="button" className="btn primary" disabled={security === "requesting"} onClick={allowDevices}>
              {security === "requesting" ? "Waiting for permission..." : "Allow camera & start"}
            </button>
            <button type="button" className="btn ghost" onClick={() => { releaseDevices(); onCancel(); }}>Cancel</button>
          </div>
        </div>
      );
    }
    const label = deviceLabel(policy);
    return (
      <div className="card security-gate">
        <h2>Device check required</h2>
        <p className="meta">
          Your teacher requires a {label} check before this test starts. The timer starts only after you allow access.
        </p>
        <ul className="device-list">
          {policy.requireCamera && <li>Camera must be allowed</li>}
          {policy.requireMicrophone && <li>Microphone must be allowed</li>}
          {policy.allowCameraOnly && <li>A camera-only device is allowed if no microphone is available</li>}
        </ul>
        <p className="meta">The preview stays on your device. Nothing is recorded or uploaded.</p>
        {watchesProctor && (
          <p className="meta">
            If your face leaves the camera for about half a second or many voices are heard, the test is cancelled automatically and you can start again.
          </p>
        )}
        {securityError && <div className="validation-box" role="alert">{securityError}</div>}
        <div className="form-actions">
          <button
            type="button"
            className="btn primary"
            disabled={security === "requesting"}
            onClick={allowDevices}
          >
            {security === "requesting"
              ? "Waiting for permission..."
              : policy.allowCameraOnly
                ? "Allow devices & start"
                : `Allow ${label} & start`}
          </button>
          <button type="button" className="btn ghost" onClick={() => { releaseDevices(); onCancel(); }}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="exam-head">
        <div>
          <h2>{test.title}</h2>
          <div className="meta">
            {test.questions.length} questions Â· {test.durationMinutes} min Â· {answered}/{test.questions.length} answered
          </div>
        </div>
        <div className={"timer " + (seconds < 60 ? "low" : "")} id="timer">{minutes}:{rest}</div>
      </div>

      {monitored ? (
        <div className="proctor-bar monitor-bar" aria-live="polite">
          <video
            ref={previewRef}
            className="proctor-preview"
            autoPlay
            playsInline
            muted
            aria-label="Camera preview"
          />
          <div className="proctor-state">
            <b>Camera monitoring active</b>
            <div className="meta">{cameraStatus}</div>
            <div className="meta">{faceStatus}</div>
            {monitorWarning && (
              <div className="monitor-warning" role="alert">
                {monitorWarning}{countdown > 0 ? ` Â· ${countdown}s` : ""}
              </div>
            )}
            {disconnectAt && cameraConfig.allowCameraReconnection && (
              <button type="button" className="btn sm" onClick={reconnectCamera}>Reconnect camera</button>
            )}
            <p className="meta">Face position is checked on your device. Nothing is recorded or uploaded.</p>
          </div>
        </div>
      ) : needsDeviceCheck && (
        <div className="proctor-bar">
          <video
            ref={previewRef}
            className="proctor-preview"
            autoPlay
            playsInline
            muted
            aria-label="Camera preview"
          />
          <div className="proctor-state">
            <b>Device check passed</b>
            <div className="meta">
              {policy.requireCamera
                ? cameraOnly
                  ? "Camera on Â· microphone not available (allowed by your teacher)"
                  : "Camera on"
                : ""}
              {policy.requireMicrophone && !cameraOnly ? " Â· Microphone on" : ""}
            </div>
            {proctorStatus && <p className="meta">{proctorStatus}</p>}
            {watchesProctor && (
              <p className="meta">
                Face away for about half a second or many voices cancels this test; you will be able to start again.
              </p>
            )}
            <p className="meta">Only used for this check. Nothing is recorded or uploaded.</p>
          </div>
        </div>
      )}

      <div
        className={`question-list${questionCopyDisabled ? " no-question-copy" : ""}`}
        ref={questionsRef}
      >
        {test.questions.map((q, i) => (
          <div className="q-block" key={i}>
            <div className="qtitle">
              {i + 1}. {q.text} <span className="badge">{q.points} pt{q.points > 1 ? "s" : ""}</span>
            </div>
            {q.options.map((option, j) => (
              <label className="opt" key={j}>
                <input
                  type="radio"
                  name={"q-" + i}
                  aria-label={letter(j) + ". " + option}
                  checked={answers[i] === j}
                  onChange={() => {
                    const next = [...answers];
                    next[i] = j;
                    setAnswers(next);
                  }}
                />
                <span>{letter(j)}. {option}</span>
              </label>
            ))}
          </div>
        ))}
      </div>

      <div className="form-actions">
        <button type="button" className="btn ok" onClick={() => submit(false)}>Submit &amp; grade</button>
        {!watchesProctor && !monitored && (
          <button type="button" className="btn ghost" onClick={() => {
            if (window.confirm("Leave the test? You will not get a score.")) {
              releaseDevices();
              onCancel();
            }
          }}>Cancel</button>
        )}
      </div>
    </div>
  );
}
```

---

## frontend\src\Result.jsx

```jsx
import React from "react";

export default function Result({ data, onBack, onScores }) {
  const r = data.result || data;
  const review = data.review || [];
  const count = r.questionCount || (r.answers ? r.answers.length : r.correctCount);

  let message = "ðŸ“š Review what you missed";
  if (r.percentage >= 80) message = "ðŸŽ‰ Excellent work!";
  else if (r.percentage >= 50) message = "ðŸ‘ Good job";

  return (
    <div className="card">
      <div className="score-hero">
        <div className="num">{r.percentage}%</div>
        <div className="lbl">{r.score} / {r.totalPoints} points Â· {r.correctCount} of {count} answers correct</div>
        <div style={{ marginTop: 8 }}>{message}</div>
      </div>

      {r.autoSubmitted && (
        <div className="monitor-warning" role="status">
          Submitted automatically by camera monitoring: {r.autoSubmitReason || "Monitoring policy"}
        </div>
      )}

      <h3>Answer review</h3>
      {review.length ? review.map(v => (
        <div className={"review " + (v.correct ? "good" : "")} key={v.question}>
          <strong>{v.question}. {v.text}</strong>
          <div>Your answer: <b>{v.given < 0 ? "(no answer)" : v.options[v.given]}</b> {v.correct ? "âœ…" : "âŒ"}</div>
          {!v.correct && <div>Correct answer: <b>{v.options[v.correctIndex]}</b></div>}
          <div>Points: {v.earned}/{v.points}</div>
        </div>
      )) : <p className="empty">No saved answers for this attempt.</p>}

      <div className="form-actions">
        <button type="button" className="btn primary" onClick={onBack}>Back to tests</button>
        <button type="button" className="btn" onClick={onScores}>My scores</button>
      </div>
    </div>
  );
}
```

---

## frontend\src\MyScores.jsx

```jsx
import React, { useEffect, useMemo, useState } from "react";
import { api, fmtDate, pctClass } from "./api";
import {
  AlertCircle,
  Award,
  BarChart3,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Eye,
  RotateCcw,
  Search,
  Target,
  TrendingUp,
  X
} from "lucide-react";

const RANGES = [
  { key: "all", label: "All scores" },
  { key: "high", label: "80% and above" },
  { key: "mid", label: "50% â€“ 79%" },
  { key: "low", label: "Below 50%" }
];

const SORTS = [
  { key: "newest", label: "Newest first" },
  { key: "oldest", label: "Oldest first" },
  { key: "highest", label: "Highest score" },
  { key: "lowest", label: "Lowest score" }
];

function percentOf(attempt) {
  const value = Number(attempt && attempt.percentage);
  return Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0;
}

function titleOf(attempt) {
  return attempt && attempt.testId && attempt.testId.title ? attempt.testId.title : "-";
}

function subjectOf(attempt) {
  return attempt && attempt.testId && attempt.testId.subject ? attempt.testId.subject : "";
}

function timeOf(attempt) {
  const value = Date.parse(attempt && attempt.submittedAt);
  return Number.isFinite(value) ? value : 0;
}

// The current API does not store a pass mark or a result status. Only use one
// when it is actually present; never guess a threshold from the percentage.
function passInfo(attempt) {
  if (typeof attempt.passed === "boolean") {
    return { available: true, passed: attempt.passed, label: attempt.passed ? "Passed" : "Failed" };
  }

  const status = attempt.resultStatus || attempt.status;
  if (typeof status === "string" && status.trim()) {
    const key = status.trim().toLowerCase();
    if (["passed", "pass", "success"].includes(key)) return { available: true, passed: true, label: "Passed" };
    if (["failed", "fail"].includes(key)) return { available: true, passed: false, label: "Failed" };
  }

  const mark = attempt.passingMark ?? attempt.passMark ?? (attempt.testId && (attempt.testId.passingMark ?? attempt.testId.passMark));
  if (mark !== undefined && mark !== null && mark !== "") {
    const value = Number(mark);
    if (Number.isFinite(value)) {
      const passed = percentOf(attempt) >= value;
      return { available: true, passed, label: passed ? "Passed" : "Failed" };
    }
  }

  return { available: false, passed: null, label: "Score recorded" };
}

function StatCard({ Icon, label, value, note, tone }) {
  return (
    <div className={`ms-stat ${tone}`}>
      <span className="ms-stat-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="ms-stat-label">{label}</span>
      <strong className="ms-stat-value">{value}</strong>
      {note && <span className="ms-stat-note">{note}</span>}
    </div>
  );
}

function SkeletonBlock() {
  return (
    <div className="ms-skeleton" aria-hidden="true">
      <div className="ms-sk-line short" />
      <div className="ms-sk-line wide" />
      <div className="ms-sk-line" />
      <div className="ms-sk-line medium" />
    </div>
  );
}

function EmptyState({ Icon, title, text, children }) {
  return (
    <div className="ms-empty">
      <span className="ms-empty-icon"><Icon size={24} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
      {children}
    </div>
  );
}

export default function MyScores({ refresh, onReview }) {
  const [attempts, setAttempts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [range, setRange] = useState("all");
  const [sort, setSort] = useState("newest");

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api("/api/tests/mine/all")
      .then(data => {
        if (!alive) return;
        setAttempts(Array.isArray(data) ? data : []);
        setError("");
      })
      .catch(e => {
        if (!alive) return;
        setAttempts([]);
        setError(e.message || "Unable to load your scores.");
      })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
    // refresh is the existing reload trigger. The component has no onToast prop.
  }, [refresh]);

  // One scoped dataset drives the whole dashboard: cards, overview and results.
  const filteredAttempts = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return attempts.filter(attempt => {
      if (needle) {
        const title = titleOf(attempt).toLowerCase();
        const subject = subjectOf(attempt).toLowerCase();
        if (!title.includes(needle) && !subject.includes(needle)) return false;
      }
      const percent = percentOf(attempt);
      if (range === "high" && percent < 80) return false;
      if (range === "mid" && (percent < 50 || percent >= 80)) return false;
      if (range === "low" && percent >= 50) return false;
      return true;
    });
  }, [attempts, search, range]);

  const stats = useMemo(() => {
    const count = filteredAttempts.length;
    const sum = filteredAttempts.reduce((total, attempt) => total + percentOf(attempt), 0);
    const average = count ? Math.round(sum / count) : 0;
    const highest = count ? Math.max(...filteredAttempts.map(percentOf)) : 0;
    const passes = filteredAttempts.map(passInfo);
    const passAvailable = passes.some(item => item.available);
    const passed = passes.filter(item => item.available && item.passed).length;
    return { count, average, highest, passed, passAvailable };
  }, [filteredAttempts]);

  const overview = useMemo(() => {
    if (!stats.count) return { label: "No results yet", tone: "neutral" };
    const level = pctClass(stats.average);
    if (level === "hi") return { label: "Strong performance", tone: "hi" };
    if (level === "lo") return { label: "Needs attention", tone: "lo" };
    return { label: "Steady progress", tone: "mid" };
  }, [stats]);

  const rows = useMemo(() => {
    return [...filteredAttempts].sort((a, b) => {
      if (sort === "oldest") return timeOf(a) - timeOf(b);
      if (sort === "highest") return percentOf(b) - percentOf(a) || timeOf(b) - timeOf(a);
      if (sort === "lowest") return percentOf(a) - percentOf(b) || timeOf(b) - timeOf(a);
      return timeOf(b) - timeOf(a);
    });
  }, [filteredAttempts, sort]);

  const scopeActive = !!search || range !== "all";
  const filtersActive = scopeActive || sort !== "newest";

  function clearFilters() {
    setSearch("");
    setRange("all");
    setSort("newest");
  }

  return (
    <section className="my-scores" aria-labelledby="myScoresTitle">
      <header className="ms-hero">
        <div className="ms-hero-copy">
          <span className="ms-eyebrow"><BarChart3 size={14} aria-hidden="true" /> Performance dashboard</span>
          <h2 id="myScoresTitle">My Scores</h2>
          <p>Track your exam performance, review your results, and monitor your learning progress.</p>
        </div>
        <span className="ms-hero-icon" aria-hidden="true"><TrendingUp size={28} /></span>
      </header>

      <div className="ms-stats" aria-label="Score summary">
        <StatCard
          Icon={ClipboardList}
          label="Total Exams Taken"
          value={stats.count}
          note={scopeActive ? `${stats.count} of ${attempts.length} shown` : undefined}
          tone="navy"
        />
        <StatCard Icon={TrendingUp} label="Average Score" value={`${stats.average}%`} tone="blue" />
        <StatCard Icon={Award} label="Highest Score" value={`${stats.highest}%`} tone="amber" />
        <StatCard
          Icon={CheckCircle2}
          label="Passed Exams"
          value={!stats.count ? 0 : stats.passAvailable ? stats.passed : "â€”"}
          note={!stats.count ? (scopeActive ? "No matches" : "No results yet") : stats.passAvailable ? `${stats.passed} reported` : "Not configured"}
          tone="green"
        />
      </div>

      <section className="ms-overview" aria-label="Performance overview">
        <div className="ms-overview-main">
          <span className="ms-overview-label">Overall performance</span>
          <div className="ms-overview-value">{stats.average}%</div>
          <span className={`ms-indicator ${overview.tone}`}>{overview.label}</span>
          <p>
            Average of {stats.count} completed {stats.count === 1 ? "exam" : "exams"}
            {scopeActive ? ` (of ${attempts.length} total)` : ""}. Based only on recorded attempts.
          </p>
        </div>
        <div className="ms-overview-side">
          <div className="ms-progress-head">
            <span>Visual progress</span>
            <strong>{stats.average}%</strong>
          </div>
          <div className="ms-progress" role="img" aria-label={`Average score ${stats.average} percent`}>
            <span style={{ width: `${stats.average}%` }} />
          </div>
          <div className="ms-overview-facts">
            <span><ClipboardList size={14} aria-hidden="true" /> {stats.count} completed{scopeActive ? ` / ${attempts.length}` : ""}</span>
            <span><Target size={14} aria-hidden="true" /> Highest {stats.highest}%</span>
          </div>
        </div>
      </section>

      {!loading && !error && !!attempts.length && (
        <div className="ms-toolbar">
          <label className="ms-search">
            <Search size={16} aria-hidden="true" />
            <input
              type="search"
              value={search}
              onChange={event => setSearch(event.target.value)}
              placeholder="Search by title or subject"
              aria-label="Search by title or subject"
            />
            {search && (
              <button type="button" className="ms-clear-icon" onClick={() => setSearch("")} aria-label="Clear search">
                <X size={15} aria-hidden="true" />
              </button>
            )}
          </label>

          <label className="ms-field">
            <span>Score range</span>
            <select value={range} onChange={event => setRange(event.target.value)}>
              {RANGES.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
          </label>

          <label className="ms-field">
            <span>Sort by</span>
            <select value={sort} onChange={event => setSort(event.target.value)}>
              {SORTS.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
            </select>
          </label>

          <button type="button" className="ms-clear" onClick={clearFilters} disabled={!filtersActive}>
            <RotateCcw size={14} aria-hidden="true" /> Clear filters
          </button>
        </div>
      )}

      {loading ? (
        <div className="ms-grid" aria-label="Loading exam results">
          {[1, 2, 3, 4].map(n => <SkeletonBlock key={n} />)}
        </div>
      ) : error ? (
        <EmptyState
          Icon={AlertCircle}
          title="Couldn't load your scores"
          text={error}
        />
      ) : !attempts.length ? (
        <EmptyState
          Icon={ClipboardList}
          title="You haven't taken any tests yet."
          text="Your completed exams and results will appear here after you submit a test."
        />
      ) : !rows.length ? (
        <EmptyState
          Icon={Search}
          title="No results match your search or filters."
          text="Try another title, change the score range, or clear the filters."
        >
          <button type="button" className="btn sm ms-empty-action" onClick={clearFilters}>
            <RotateCcw size={14} aria-hidden="true" /> Clear filters
          </button>
        </EmptyState>
      ) : (
        <>
          <div className="ms-table-wrap">
            <table className="ms-table">
              <thead>
                <tr>
                  <th>Test Name</th>
                  <th>Score</th>
                  <th>Percentage</th>
                  <th>Completion Date</th>
                  <th>Result Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(attempt => {
                  const percent = percentOf(attempt);
                  const pass = passInfo(attempt);
                  return (
                    <tr key={attempt._id}>
                      <td>
                        <div className="ms-test-name">{titleOf(attempt)}</div>
                        {subjectOf(attempt) && <div className="ms-test-subject">{subjectOf(attempt)}</div>}
                      </td>
                      <td><strong className="ms-score">{attempt.score}/{attempt.totalPoints}</strong></td>
                      <td>
                        <span className={"pct " + pctClass(percent)}>{percent}%</span>
                        <span className="ms-inline-bar"><span style={{ width: `${percent}%` }} /></span>
                      </td>
                      <td><span className="ms-date"><CalendarDays size={13} aria-hidden="true" /> {fmtDate(attempt.submittedAt)}</span></td>
                      <td>
                        {pass.available ? (
                          <span className={`ms-badge ${pass.passed ? "pass" : "fail"}`}>
                            {pass.passed ? <CheckCircle2 size={13} aria-hidden="true" /> : <AlertCircle size={13} aria-hidden="true" />}
                            {pass.label}
                          </span>
                        ) : (
                          <span className="ms-badge neutral" title="No pass mark or result status is available">{percent}% recorded</span>
                        )}
                      </td>
                      <td>
                        <button type="button" className="btn sm ms-view" onClick={() => onReview(attempt)}>
                          <Eye size={14} aria-hidden="true" /> View Details
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="ms-mobile-list">
            {rows.map(attempt => {
              const percent = percentOf(attempt);
              const pass = passInfo(attempt);
              return (
                <article className="ms-result-card" key={attempt._id}>
                  <div className="ms-result-top">
                    <span className="ms-result-title">{titleOf(attempt)}</span>
                    {pass.available ? (
                      <span className={`ms-badge ${pass.passed ? "pass" : "fail"}`}>{pass.label}</span>
                    ) : (
                      <span className="ms-badge neutral">{percent}% recorded</span>
                    )}
                  </div>
                  {subjectOf(attempt) && <div className="ms-test-subject">{subjectOf(attempt)}</div>}
                  <div className="ms-result-score">
                    <strong className={"pct " + pctClass(percent)}>{percent}%</strong>
                    <span>{attempt.score}/{attempt.totalPoints} points</span>
                  </div>
                  <div className="ms-result-meta"><CalendarDays size={13} aria-hidden="true" /> {fmtDate(attempt.submittedAt)}</div>
                  <button type="button" className="btn sm ms-view" onClick={() => onReview(attempt)}>
                    <Eye size={14} aria-hidden="true" /> View Details
                  </button>
                </article>
              );
            })}
          </div>
        </>
      )}
    </section>
  );
}
```

---

## frontend\src\Leaderboard.jsx

```jsx
import React, { useEffect, useState } from "react";
import { api, fmtDate, pctClass } from "./api";
import {
  AlertCircle,
  Award,
  BookOpen,
  CalendarDays,
  CheckCircle2,
  ClipboardList,
  Download,
  FileSpreadsheet,
  GraduationCap,
  Loader2,
  Target,
  Trophy,
  X
} from "lucide-react";

const EXPORT_RANGE_LABELS = {
  top5: "Top 5",
  top10: "Top 10",
  top20: "Top 20",
  all: "All ranked students"
};

function StatCard({ Icon, label, value, tone }) {
  return (
    <div className={`lb-stat ${tone}`}>
      <span className="lb-stat-icon"><Icon size={16} aria-hidden="true" /></span>
      <span className="lb-stat-label">{label}</span>
      <strong className="lb-stat-value">{value}</strong>
    </div>
  );
}

function SkeletonCard() {
  return (
    <div className="lb-skeleton" aria-hidden="true">
      <div className="lb-sk-line short" />
      <div className="lb-sk-line wide" />
      <div className="lb-sk-line medium" />
    </div>
  );
}

function EmptyState({ Icon, title, text }) {
  return (
    <div className="lb-empty">
      <span className="lb-empty-icon"><Icon size={24} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}

function ErrorState({ message }) {
  return (
    <div className="lb-alert" role="alert">
      <AlertCircle size={18} aria-hidden="true" />
      <div>
        <strong>Something went wrong</strong>
        <p>{message}</p>
      </div>
    </div>
  );
}

function RankBadge({ rank }) {
  const top = rank <= 3;
  return (
    <span className={`lb-rank${top ? ` top top-${rank}` : ""}`} aria-label={`Rank ${rank}`}>
      {top ? <Award size={15} aria-hidden="true" /> : null}
      {rank}
    </span>
  );
}

function PercentCell({ value }) {
  const percent = Number.isFinite(Number(value)) ? Math.max(0, Math.min(100, Number(value))) : 0;
  return (
    <div className="lb-pct">
      <span className={"pct " + pctClass(percent)}>{percent}%</span>
      <span className="lb-pct-bar"><span style={{ width: `${percent}%` }} /></span>
    </div>
  );
}

export default function Leaderboard({ refresh, focusTestId, isTeacher, onToast }) {
  const [overview, setOverview] = useState({ rows: [], testCount: 0 });
  const [tests, setTests] = useState([]);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState(null);
  const [eligible, setEligible] = useState(null);

  const [loadingTests, setLoadingTests] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [eligibleLoading, setEligibleLoading] = useState(false);
  const [overviewError, setOverviewError] = useState("");
  const [testsError, setTestsError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [eligibleError, setEligibleError] = useState("");
  const [exportOpen, setExportOpen] = useState(false);
  const [exportRange, setExportRange] = useState("top10");
  const [exportFormat, setExportFormat] = useState("xlsx");
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState("");
  const [exportSuccess, setExportSuccess] = useState("");

  useEffect(() => {
    let alive = true;
    setLoadingTests(true);
    setOverviewError("");
    setTestsError("");

    api("/api/results/overview")
      .then(data => {
        if (!alive) return;
        setOverview(data && Array.isArray(data.rows) ? data : { rows: [], testCount: 0 });
      })
      .catch(e => {
        if (!alive) return;
        setOverview({ rows: [], testCount: 0 });
        setOverviewError(e.message || "Unable to load the leaderboard overview.");
      });

    api("/api/tests")
      .then(all => {
        if (!alive) return;
        const visible = isTeacher ? all : all.filter(t => t.published);
        setTests(visible);
        setSelected(focusTestId || (visible.length ? visible[0]._id : ""));
      })
      .catch(e => {
        if (!alive) return;
        setTests([]);
        setSelected("");
        setTestsError(e.message || "Unable to load tests.");
      })
      .finally(() => { if (alive) setLoadingTests(false); });

    return () => { alive = false; };
  }, [refresh, focusTestId, isTeacher]);

  useEffect(() => {
    if (!selected) {
      setDetail(null);
      setDetailError("");
      return;
    }
    let alive = true;
    setDetailLoading(true);
    setDetailError("");
    api(`/api/results/${selected}`)
      .then(data => { if (alive) setDetail(data); })
      .catch(e => {
        if (!alive) return;
        setDetail(null);
        setDetailError(e.message || "Unable to load this leaderboard.");
      })
      .finally(() => { if (alive) setDetailLoading(false); });
    return () => { alive = false; };
  }, [selected]);

  // Eligible students follow the test picked in "Leaderboard by test".
  // This is a name list only â€” no scores are fetched or displayed here.
  useEffect(() => {
    if (!isTeacher || !selected) {
      setEligible(null);
      setEligibleError("");
      return;
    }
    let alive = true;
    setEligibleLoading(true);
    setEligibleError("");
    api(`/api/results/${selected}/eligible`)
      .then(data => { if (alive) setEligible(data && data.test ? data : null); })
      .catch(e => {
        if (!alive) return;
        setEligible(null);
        setEligibleError(e.message || "Unable to load allowed students.");
      })
      .finally(() => { if (alive) setEligibleLoading(false); });
    return () => { alive = false; };
  }, [selected, isTeacher]);

  const selectedTest = tests.find(t => t._id === selected);
  const testTitle = (detail && detail.test && detail.test.title) || (selectedTest && selectedTest.title) || "";
  const rows = (detail && Array.isArray(detail.rows) ? detail.rows : []);
  const attemptedCount = detail ? (detail.attemptedCount ?? rows.length) : 0;
  const totalPoints = detail && detail.test ? detail.test.totalPoints : 0;
  const eligibleRows = eligible && Array.isArray(eligible.rows) ? eligible.rows : [];
  const eligibleTitle = (eligible && eligible.test && eligible.test.title) || testTitle;
  const topError = overviewError || testsError;

  // The export is generated by the teacher-only results endpoint. The browser
  // receives a file (not JSON), so this uses fetch directly instead of api().
  async function handleExport() {
    if (!selected) return;
    setExporting(true);
    setExportError("");
    setExportSuccess("");
    try {
      const params = new URLSearchParams({
        testId: selected,
        range: exportRange,
        format: exportFormat
      });
      const response = await fetch(`/api/results/export?${params.toString()}`, {
        credentials: "same-origin"
      });
      if (!response.ok) {
        const data = await response.json().catch(() => ({}));
        throw new Error(data.message || "Unable to prepare the export.");
      }
      const blob = await response.blob();
      const disposition = response.headers.get("Content-Disposition") || "";
      const fileNameMatch = disposition.match(/filename="?([^";]+)"?/);
      const fileName = fileNameMatch ? fileNameMatch[1] : `Top_Performing_Students.${exportFormat}`;
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);

      const message = `${exportFormat.toUpperCase()} export downloaded Â· ${EXPORT_RANGE_LABELS[exportRange]}`;
      setExportSuccess(message);
      if (onToast) onToast(message);
    } catch (error) {
      const message = error.message || "Unable to prepare the export.";
      setExportError(message);
      if (onToast) onToast(message, true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="leaderboard" aria-labelledby="leaderboardTitle">
      <header className="lb-hero">
        <div className="lb-hero-copy">
          <span className="lb-eyebrow"><Trophy size={14} aria-hidden="true" /> Examination rankings</span>
          <h2 id="leaderboardTitle">Leaderboard</h2>
          <p>Compare exam results by test and review the students allowed to take each exam.</p>
        </div>
        <span className="lb-hero-icon" aria-hidden="true"><Trophy size={28} /></span>
      </header>

      {topError && <ErrorState message={topError} />}

      <section className="lb-card lb-picker" aria-labelledby="lbPickerTitle">
        <div className="lb-card-head">
          <div>
            <h3 id="lbPickerTitle">Leaderboard by test</h3>
            <p>Choose a test to see its ranking and summary.</p>
          </div>
          <div className="lb-picker-actions">
            <span className="lb-scope-pill">
              {overview.testCount} {overview.testCount === 1 ? "test" : "tests"} Â· {overview.rows.length} ranked
            </span>
            {isTeacher && (
              <button
                type="button"
                className="btn sm lb-export-toggle"
                onClick={() => setExportOpen(value => !value)}
                disabled={!selected || !rows.length}
                aria-expanded={exportOpen}
                title="Download the ranked students for this test"
              >
                <Download size={14} aria-hidden="true" /> Export
              </button>
            )}
          </div>
        </div>

        {loadingTests ? (
          <div className="lb-skeleton-inline" aria-hidden="true">
            <div className="lb-sk-line short" />
            <div className="lb-sk-block" />
          </div>
        ) : !tests.length ? (
          <EmptyState
            Icon={ClipboardList}
            title="No tests are available right now."
            text="Tests will appear here once they are published for your account."
          />
        ) : (
          <>
            <label className="lb-select">
              <span>Select a test</span>
              <select
                aria-label="Select a test"
                value={selected}
                onChange={event => {
                  setSelected(event.target.value);
                  setExportSuccess("");
                  setExportError("");
                }}
              >
                {tests.map(t => <option value={t._id} key={t._id}>{t.title}</option>)}
              </select>
            </label>
            {testTitle && (
              <div className="lb-selected-test">
                <BookOpen size={15} aria-hidden="true" />
                <span>{testTitle}</span>
              </div>
            )}
          </>
        )}

        {isTeacher && exportOpen && selected && (
          <div className="lb-export-panel" aria-label="Export leaderboard">
            <div className="lb-export-head">
              <div>
                <strong>Download ranked students</strong>
                <p>Exports the ranking shown above. Teacher access only.</p>
              </div>
              <button
                type="button"
                className="lb-export-close"
                onClick={() => setExportOpen(false)}
                aria-label="Close export options"
                title="Close export options"
              >
                <X size={15} aria-hidden="true" />
              </button>
            </div>

            {exportError && (
              <div className="lb-export-message error" role="alert">
                <AlertCircle size={14} aria-hidden="true" /> {exportError}
              </div>
            )}
            {exportSuccess && (
              <div className="lb-export-message success" role="status">
                <CheckCircle2 size={14} aria-hidden="true" /> {exportSuccess}
              </div>
            )}

            <div className="lb-export-controls">
              <label className="lb-export-field">
                <span>Test</span>
                <select
                  value={selected}
                  onChange={event => {
                    setSelected(event.target.value);
                    setExportSuccess("");
                    setExportError("");
                  }}
                  aria-label="Test to export"
                >
                  {tests.map(t => <option key={t._id} value={t._id}>{t.title}</option>)}
                </select>
              </label>
              <label className="lb-export-field">
                <span>Range</span>
                <select
                  value={exportRange}
                  onChange={event => setExportRange(event.target.value)}
                  aria-label="Export range"
                >
                  <option value="top5">Top 5</option>
                  <option value="top10">Top 10</option>
                  <option value="top20">Top 20</option>
                  <option value="all">All ranked students</option>
                </select>
              </label>
              <label className="lb-export-field">
                <span>Format</span>
                <select
                  value={exportFormat}
                  onChange={event => setExportFormat(event.target.value)}
                  aria-label="Export format"
                >
                  <option value="xlsx">Excel (.xlsx)</option>
                  <option value="csv">CSV (.csv)</option>
                  <option value="pdf">PDF (.pdf)</option>
                </select>
              </label>
              <button
                type="button"
                className="btn sm lb-export-download"
                onClick={handleExport}
                disabled={exporting || !selected}
              >
                {exporting
                  ? <Loader2 size={14} className="lb-spin" aria-hidden="true" />
                  : <FileSpreadsheet size={14} aria-hidden="true" />}
                {exporting ? "Preparing..." : "Download"}
              </button>
            </div>

            <p className="lb-export-note">
              Includes rank, full name, student identification code, school, class, test title, subject, total marks,
              obtained marks, percentage and completion date. The header and footer show the system and school name,
              generation date and selected range.
            </p>
          </div>
        )}
      </section>

      {detailLoading ? (
        <div className="lb-grid" aria-label="Loading leaderboard">
          {[1, 2, 3].map(n => <SkeletonCard key={n} />)}
        </div>
      ) : detailError ? (
        <ErrorState message={detailError} />
      ) : !detail ? (
        <EmptyState
          Icon={ClipboardList}
          title="No test selected"
          text="Choose a test above to load its leaderboard."
        />
      ) : (
        <>
          <div className="lb-stats" aria-label="Leaderboard summary">
            <StatCard Icon={ClipboardList} label="Total Attempts" value={attemptedCount} tone="blue" />
            <StatCard Icon={Award} label="Total Points" value={totalPoints} tone="amber" />
            <StatCard Icon={GraduationCap} label="Students Shown" value={rows.length} tone="green" />
          </div>

          <section className="lb-card" aria-labelledby="lbResultsTitle">
            <div className="lb-card-head">
              <div>
                <h3 id="lbResultsTitle">Top performers</h3>
                <p>{testTitle} Â· {attemptedCount} {attemptedCount === 1 ? "attempt" : "attempts"} recorded</p>
              </div>
              <span className="lb-count-pill">{rows.length} ranked</span>
            </div>

            {rows.length ? (
              <>
                <div className="lb-table-wrap">
                  <table className="lb-table">
                    <thead>
                      <tr>
                        <th>Rank</th>
                        <th>Student Name</th>
                        <th>Student Code</th>
                        <th>Class</th>
                        <th>School</th>
                        <th>Score</th>
                        <th>Percentage</th>
                        <th>Submission Date</th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(r => (
                        <tr key={r.studentId}>
                          <td><RankBadge rank={r.rank} /></td>
                          <td><span className="lb-student">{r.name}</span></td>
                          <td>{r.code || "-"}</td>
                          <td>{r.className || "-"}</td>
                          <td>{r.school || "-"}</td>
                          <td><strong className="lb-score">{r.score}/{r.totalPoints}</strong></td>
                          <td><PercentCell value={r.percentage} /></td>
                          <td><span className="lb-date"><CalendarDays size={13} aria-hidden="true" /> {fmtDate(r.submittedAt)}</span></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="lb-mobile-list">
                  {rows.map(r => (
                    <article className="lb-rank-card" key={r.studentId}>
                      <div className="lb-rank-card-top">
                        <RankBadge rank={r.rank} />
                        <span className="lb-student">{r.name}</span>
                      </div>
                      <div className="lb-rank-card-meta">
                        <span>{r.code || "-"}</span>
                        <span>{r.className || "-"}</span>
                        <span>{r.school || "-"}</span>
                      </div>
                      <div className="lb-rank-card-score">
                        <strong className="lb-score">{r.score}/{r.totalPoints}</strong>
                        <PercentCell value={r.percentage} />
                      </div>
                      <div className="lb-rank-card-date"><CalendarDays size={13} aria-hidden="true" /> {fmtDate(r.submittedAt)}</div>
                    </article>
                  ))}
                </div>
              </>
            ) : (
              <EmptyState
                Icon={Target}
                title="No student has taken it yet."
                text="Attempts will appear here as soon as students submit this test."
              />
            )}
          </section>
        </>
      )}

      {isTeacher && (
        <section className="lb-card" aria-labelledby="lbEligibleTitle">
          <div className="lb-card-head">
            <div>
              <h3 id="lbEligibleTitle">Students allowed for this test</h3>
              <p>
                Students permitted to take <strong>{eligibleTitle || "the selected test"}</strong>, based on its class
                selection. This list does not display scores.
              </p>
            </div>
            <span className="lb-count-pill">{eligibleRows.length} eligible</span>
          </div>

          {!selected ? (
            <EmptyState
              Icon={GraduationCap}
              title="No test selected"
              text="Choose a test above to see the students allowed to take it."
            />
          ) : eligibleLoading ? (
            <div className="lb-grid" aria-label="Loading allowed students">
              {[1, 2].map(n => <SkeletonCard key={n} />)}
            </div>
          ) : eligibleError ? (
            <ErrorState message={eligibleError} />
          ) : !eligible || !eligibleRows.length ? (
            <EmptyState
              Icon={GraduationCap}
              title="No student matches the selected classes."
              text="Update the class selection on the test to allow students to take it."
            />
          ) : (
            <>
              <div className="lb-table-wrap">
                <table className="lb-table">
                  <thead>
                    <tr>
                      <th>Number</th>
                      <th>Student Name</th>
                      <th>Student Code</th>
                      <th>Class</th>
                      <th>School</th>
                    </tr>
                  </thead>
                  <tbody>
                    {eligibleRows.map((r, index) => (
                      <tr key={r.studentId}>
                        <td><span className="lb-number">{index + 1}</span></td>
                        <td><span className="lb-student">{r.name}</span></td>
                        <td>{r.code || "-"}</td>
                        <td>{r.className || "-"}</td>
                        <td>{r.school || "-"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="lb-mobile-list">
                {eligibleRows.map((r, index) => (
                  <article className="lb-rank-card lb-eligible-card" key={r.studentId}>
                    <div className="lb-rank-card-top">
                      <span className="lb-number">{index + 1}</span>
                      <span className="lb-student">{r.name}</span>
                    </div>
                    <div className="lb-rank-card-meta">
                      <span>{r.code || "-"}</span>
                      <span>{r.className || "-"}</span>
                      <span>{r.school || "-"}</span>
                    </div>
                  </article>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </section>
  );
}
```

---

## frontend\src\TeacherMonitoring.jsx

```jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, fmtDate } from "./api";
import {
  Activity,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  Filter,
  GraduationCap,
  Layers,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  ScanFace,
  Search,
  ShieldCheck,
  Timer,
  Wifi,
  WifiOff,
  X,
  XCircle
} from "lucide-react";

const ACTIVE_WINDOW_MS = 2 * 60 * 1000;
const RECENT_WINDOW_MS = 10 * 60 * 1000;
const POLL_MS = 20000;
const CLOCK_MS = 1000;
const PAGE_SIZE = 6;

const DEFAULT_COUNTS = {
  monitoredTests: 0,
  active: 0,
  activeStudents: 0,
  sessions: 0,
  warned: 0,
  autoSubmitted: 0,
  incidents: 0,
  cameraIssues: 0,
  cameraIssueStudents: 0,
  completed: 0
};

function display(value, fallback = "-") {
  return value === null || value === undefined || value === "" ? fallback : String(value);
}

function person(entity) {
  return entity && entity.studentId ? entity.studentId : null;
}

function studentName(entity) {
  const value = person(entity);
  return display(value && (value.name || value.email), "Unknown student");
}

function studentCode(entity) {
  const value = person(entity);
  return display(value && value.code, "No code");
}

function studentEmail(entity) {
  const value = person(entity);
  return display(value && value.email, "No email");
}

function studentSchool(entity) {
  const value = person(entity);
  return display(value && value.school, "No school");
}

function studentClass(entity) {
  const value = person(entity);
  return display(value && value.className, "No class");
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map(part => part[0]).join("").toUpperCase() || "?";
}

function statusLabel(status) {
  const labels = {
    in_progress: "Taking test",
    warning: "Warned",
    auto_submit_required: "Auto-submit required",
    auto_submitted: "Auto-submitted",
    completed: "Completed",
    abandoned: "Terminated"
  };
  return labels[status] || display(status);
}

function statusTone(status) {
  if (status === "in_progress") return "success";
  if (status === "warning" || status === "auto_submit_required") return "warning";
  if (status === "auto_submitted" || status === "completed") return "info";
  if (status === "abandoned") return "danger";
  return "neutral";
}

function incidentLabel(type) {
  const labels = {
    face_missing: "Face disappeared",
    multiple_faces: "Multiple faces detected",
    camera_disconnected: "Camera disconnected",
    camera_permission_denied: "Camera permission denied",
    student_returned: "Student returned to camera",
    auto_submitted: "Exam auto-submitted"
  };
  return labels[type] || display(type);
}

function incidentTone(type) {
  if (["camera_disconnected", "camera_permission_denied", "multiple_faces", "auto_submitted"].includes(type)) return "danger";
  if (type === "face_missing") return "warning";
  if (type === "student_returned") return "success";
  return "info";
}

function recent(timestamp, now) {
  if (!timestamp) return false;
  return now - new Date(timestamp).getTime() < RECENT_WINDOW_MS;
}

function isLive(status, lastSeen, now) {
  if (!["in_progress", "warning"].includes(status)) return false;
  if (!lastSeen) return false;
  return now - new Date(lastSeen).getTime() < ACTIVE_WINDOW_MS;
}

function incidentsFor(incidents, session) {
  if (!session) return [];
  const sessionId = String(session._id || "");
  const student = person(session);
  return (incidents || []).filter(item => {
    if (item.sessionId && sessionId) return String(item.sessionId) === sessionId;
    const eventStudent = person(item);
    return student && eventStudent && String(student._id) === String(eventStudent._id);
  });
}

function firstMatching(incidents, types) {
  return (incidents || []).find(item => types.includes(item.incidentType)) || null;
}

function cameraState(session, incidents, now) {
  const live = isLive(session.status, session.lastSeen, now);
  const issue = firstMatching(incidents, ["camera_disconnected", "camera_permission_denied"]);
  if (issue && live && recent(issue.timestamp, now)) {
    return {
      key: "disconnected",
      label: issue.incidentType === "camera_permission_denied" ? "Permission denied" : "Camera disconnected",
      tone: "danger",
      Icon: CameraOff,
      tip: "Based on the latest real camera incident for this session"
    };
  }
  if (live) {
    return {
      key: "connected",
      label: "Connected",
      tone: "success",
      Icon: Camera,
      tip: "Inferred from the latest heartbeat; no video is uploaded"
    };
  }
  return {
    key: "offline",
    label: "No live signal",
    tone: "neutral",
    Icon: CameraOff,
    tip: "No recent heartbeat from this student"
  };
}

function faceState(session, incidents, now) {
  const live = isLive(session.status, session.lastSeen, now);
  const issue = firstMatching(incidents, ["face_missing", "multiple_faces"]);
  if (issue && live && recent(issue.timestamp, now)) {
    return {
      key: issue.incidentType,
      label: issue.incidentType === "face_missing" ? "Face not detected" : "Multiple faces",
      tone: "danger",
      Icon: ScanFace,
      tip: incidentLabel(issue.incidentType)
    };
  }
  if (live) {
    return {
      key: "clear",
      label: "No face alert",
      tone: "success",
      Icon: ScanFace,
      tip: "No face incident has been reported for this live session"
    };
  }
  return {
    key: "unknown",
    label: "Not available",
    tone: "neutral",
    Icon: ScanFace,
    tip: "Face results are computed on the student device and are not uploaded"
  };
}

function connectionState(session, now) {
  const live = isLive(session.status, session.lastSeen, now);
  return live
    ? {
      key: "connected",
      label: "Connected",
      tone: "success",
      Icon: Wifi,
      tip: "A heartbeat was received within the last 2 minutes"
    }
    : {
      key: "offline",
      label: "No live signal",
      tone: "neutral",
      Icon: WifiOff,
      tip: "No recent heartbeat from this student"
    };
}

function microphoneState(testDetail, session, now) {
  const policy = testDetail && testDetail.antiCheating ? testDetail.antiCheating : {};
  const required = policy.requireMicrophone === true;
  if (!required) {
    return {
      key: "not_required",
      label: "Not required",
      tone: "neutral",
      Icon: MicOff,
      tip: "This examination did not request a microphone"
    };
  }
  if (!isLive(session.status, session.lastSeen, now)) {
    return {
      key: "offline",
      label: "Required Â· no signal",
      tone: "neutral",
      Icon: MicOff,
      tip: "Microphone was requested, but there is no recent heartbeat"
    };
  }
  return {
    key: "required",
    label: "Required",
    tone: "info",
    Icon: Mic,
    tip: "The examination requested a microphone; live audio is not uploaded"
  };
}

function reviewState(incidents) {
  if (!incidents || !incidents.length) {
    return {
      key: "clear",
      label: "No alerts",
      tone: "success",
      Icon: CheckCircle2,
      title: "No monitoring incident was recorded for this student"
    };
  }
  return {
    key: "review",
    label: "For review",
    tone: "warning",
    Icon: AlertTriangle,
    title: "Alerts are recorded for teacher review; no accusation is made automatically"
  };
}

function formatClock(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function remainingTime(session, durationMinutes, now) {
  if (!session || !durationMinutes) return { key: "unknown", label: "-" };
  if (session.endedAt || ["completed", "auto_submitted", "abandoned"].includes(session.status)) {
    return { key: "finished", label: "Finished" };
  }
  if (!session.startedAt) return { key: "unknown", label: "-" };
  const deadline = new Date(session.startedAt).getTime() + Number(durationMinutes) * 60 * 1000;
  const left = Math.max(0, Math.round((deadline - now) / 1000));
  return { key: left === 0 ? "ended" : "running", label: formatClock(left) };
}

function examState(session) {
  if (session.status === "auto_submitted") {
    return { key: "auto", label: "Auto-submitted", tone: "info", Icon: Timer, title: "Answers were saved by an approved monitoring rule" };
  }
  if (session.status === "completed") {
    return { key: "submitted", label: "Submitted", tone: "info", Icon: CheckCircle2, title: "The student submitted this examination normally" };
  }
  if (session.status === "abandoned") {
    return { key: "terminated", label: "Terminated", tone: "danger", Icon: XCircle, title: "The examination was left before submission" };
  }
  if (session.status === "auto_submit_required") {
    return { key: "pending", label: "Auto-submit pending", tone: "danger", Icon: AlertTriangle, title: "The server is waiting to approve automatic submission" };
  }
  if (session.status === "warning") {
    return { key: "warning", label: "Under warning", tone: "warning", Icon: AlertTriangle, title: "A monitoring warning is active on this examination" };
  }
  return { key: "active", label: "In progress", tone: "success", Icon: Activity, title: "The examination is currently in progress" };
}

function progressFor(session, durationMinutes, now) {
  if (!session || !durationMinutes || !session.startedAt) return 0;
  const started = new Date(session.startedAt).getTime();
  const end = session.endedAt ? new Date(session.endedAt).getTime() : now;
  const elapsed = Math.max(0, Math.round((end - started) / 1000));
  return Math.min(100, Math.round((elapsed / (Number(durationMinutes) * 60)) * 100));
}

function answersState(session, attempt) {
  if (attempt) return { label: `Saved Â· ${attempt.percentage}%`, tone: "info" };
  if (session && session.status === "auto_submitted") return { label: "Submission in progress", tone: "warning" };
  return { label: "Not submitted yet", tone: "neutral" };
}

function terminationReason(session, incidents, attempt) {
  if (session && session.autoSubmitReason) return session.autoSubmitReason;
  if (session && session.status === "abandoned") return "The student left the exam before submitting.";
  const auto = firstMatching(incidents, ["auto_submitted"]);
  if (auto) return auto.incidentDescription;
  if (attempt && attempt.autoSubmitReason) return attempt.autoSubmitReason;
  return "";
}

function buildRow(session, incidents, durationMinutes, now) {
  const ownIncidents = incidentsFor(incidents, session);
  return {
    id: String(session._id),
    session,
    incidents: ownIncidents,
    live: isLive(session.status, session.lastSeen, now),
    camera: cameraState(session, ownIncidents, now),
    face: faceState(session, ownIncidents, now),
    connection: connectionState(session, now),
    review: reviewState(ownIncidents),
    remaining: remainingTime(session, durationMinutes, now),
    exam: examState(session),
    progress: progressFor(session, durationMinutes, now)
  };
}

function Badge({ tone = "neutral", Icon, title, children }) {
  return (
    <span className={`mon-badge mon-${tone}`} title={title}>
      {Icon && <Icon size={13} aria-hidden="true" />}
      {children}
    </span>
  );
}

function Skeleton({ className = "" }) {
  return <span className={`mon-skeleton ${className}`} aria-hidden="true" />;
}

function EmptyState({ Icon, title, children }) {
  return (
    <div className="mon-empty">
      <span className="mon-empty-icon"><Icon size={22} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

export default function TeacherMonitoring({ refresh, onToast }) {
  const [overview, setOverview] = useState(null);
  const [detail, setDetail] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now());

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [cameraFilter, setCameraFilter] = useState("all");
  const [examFilter, setExamFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [modalId, setModalId] = useState(null);

  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoadingOverview(true);
    try {
      const data = await api("/api/monitoring/overview");
      if (!alive.current) return;
      setOverview(data);
      setSelectedId(current => {
        const stillThere = data.tests.some(test => String(test.testId) === current);
        return stillThere ? current : (data.tests[0] ? String(data.tests[0].testId) : "");
      });
      if (!silent) setError("");
    } catch (e) {
      if (alive.current && !silent) {
        setError(e.message);
        setOverview(null);
      }
    } finally {
      if (alive.current && !silent) setLoadingOverview(false);
    }
  }, []);

  const loadDetail = useCallback(async (id, silent = false) => {
    if (!id) return;
    if (!silent) {
      setLoadingDetail(true);
      setDetail(null);
    }
    try {
      const data = await api(`/api/monitoring/${id}`);
      if (alive.current) setDetail(data);
    } catch (e) {
      if (alive.current && !silent) {
        setError(e.message);
        setDetail(null);
      }
    } finally {
      if (alive.current && !silent) setLoadingDetail(false);
    }
  }, []);

  useEffect(() => { loadOverview(); }, [refresh, loadOverview]);

  useEffect(() => {
    if (!selectedId) { setDetail(null); return undefined; }
    loadDetail(selectedId);
    return undefined;
  }, [selectedId, refresh, loadDetail]);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    const poll = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      loadOverview(true);
      if (selectedId) loadDetail(selectedId, true);
    }, POLL_MS);
    return () => { window.clearInterval(clock); window.clearInterval(poll); };
  }, [selectedId, loadOverview, loadDetail]);

  useEffect(() => { setPage(1); }, [selectedId, query, statusFilter, cameraFilter, examFilter, reviewFilter]);

  useEffect(() => {
    if (!modalId) return undefined;
    const onKey = event => { if (event.key === "Escape") setModalId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalId]);

  async function refreshNow() {
    setRefreshing(true);
    await loadOverview();
    if (selectedId) await loadDetail(selectedId);
    setRefreshing(false);
    if (onToast) onToast("Monitoring data refreshed");
  }

  const counts = overview ? { ...DEFAULT_COUNTS, ...overview.totals } : DEFAULT_COUNTS;
  const tests = overview ? overview.tests : [];
  const incidents = detail ? detail.incidents : [];
  const attempts = detail ? detail.autoSubmitted : [];
  const durationMinutes = detail && detail.test ? detail.test.durationMinutes : 0;

  const stats = [
    { label: "Students taking exams", value: counts.activeStudents, Icon: Activity, tone: "primary", hint: "Live in monitored tests" },
    { label: "Active monitoring sessions", value: counts.active, Icon: ShieldCheck, tone: "success", hint: `of ${counts.sessions} recorded` },
    { label: "Students with warnings", value: counts.warned, Icon: AlertTriangle, tone: "warning", hint: "Warnings recorded" },
    { label: "Automatically submitted", value: counts.autoSubmitted, Icon: Timer, tone: "info", hint: "Policy submissions" },
    { label: "Students with camera issues", value: counts.cameraIssueStudents, Icon: CameraOff, tone: "danger", hint: `${counts.cameraIssues} disconnect event${counts.cameraIssues === 1 ? "" : "s"}` },
    { label: "Completed examinations", value: counts.completed, Icon: CheckCircle2, tone: "success", hint: "Finished normally" }
  ];

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (detail ? detail.sessions : []).map(session => buildRow(session, incidents, durationMinutes, now)).filter(row => {
      if (needle) {
        const haystack = [studentName(row.session), studentCode(row.session), studentEmail(row.session)].join(" ").toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (statusFilter !== "all" && row.session.status !== statusFilter) return false;
      if (cameraFilter !== "all" && row.camera.key !== cameraFilter) return false;
      if (examFilter !== "all" && row.exam.key !== examFilter) return false;
      if (reviewFilter !== "all" && row.review.key !== reviewFilter) return false;
      return true;
    });
  }, [detail, incidents, durationMinutes, now, query, statusFilter, cameraFilter, examFilter, reviewFilter]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const visibleIncidents = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return incidents.filter(item => {
      if (!needle) return true;
      return studentName(item).toLowerCase().includes(needle) || studentCode(item).toLowerCase().includes(needle);
    });
  }, [incidents, query]);

  const visibleAttempts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return attempts.filter(item => !needle || studentName(item).toLowerCase().includes(needle));
  }, [attempts, query]);

  const modalRow = useMemo(() => {
    if (!modalId || !detail) return null;
    const session = detail.sessions.find(item => String(item._id) === String(modalId));
    return session ? buildRow(session, incidents, durationMinutes, now) : null;
  }, [modalId, detail, incidents, durationMinutes, now]);
  const modalAttempt = useMemo(() => {
    if (!modalRow) return null;
    const student = person(modalRow.session);
    return attempts.find(item => {
      const attemptStudent = person(item);
      return student && attemptStudent && String(student._id) === String(attemptStudent._id);
    }) || null;
  }, [modalRow, attempts]);

  const config = detail && detail.test ? detail.test.cameraMonitoring || {} : null;
  const microphone = useMemo(
    () => modalRow ? microphoneState(detail && detail.test, modalRow.session, now) : null,
    [modalRow, detail, now]
  );
  const hasFilters = query || statusFilter !== "all" || cameraFilter !== "all" ||
    examFilter !== "all" || reviewFilter !== "all";

  return (
    <div className="monitoring-dashboard">
      <header className="monitor-header">
        <div>
          <div className="monitor-eyebrow"><ShieldCheck size={14} aria-hidden="true" /> AI examination proctoring</div>
          <h2>Camera monitoring</h2>

        </div>
        <div className="monitor-header-actions">
          <Badge tone="primary" Icon={Layers}>{counts.monitoredTests} monitored exam{counts.monitoredTests === 1 ? "" : "s"}</Badge>
          <button type="button" className="btn sm monitor-refresh" onClick={refreshNow} disabled={refreshing} title="Refresh monitoring data now">
            {refreshing ? <Loader2 size={15} className="mon-spin" /> : <RefreshCw size={15} />}
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <div className="monitor-error" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>Could not load monitoring data</strong>
            <p>{error}</p>
          </div>
          <button type="button" className="btn sm" onClick={() => { loadOverview(); if (selectedId) loadDetail(selectedId); }}>Retry</button>
        </div>
      )}

      <section className="monitor-stats" aria-label="Monitoring overview">
        {loadingOverview && !overview
          ? stats.map((item, index) => (
            <div className="monitor-stat" key={index}>
              <Skeleton className="mon-sk-icon" />
              <Skeleton className="mon-sk-value" />
              <Skeleton className="mon-sk-line" />
              <Skeleton className="mon-sk-line short" />
            </div>
          ))
          : stats.map(item => (
            <div className={`monitor-stat tone-${item.tone}`} key={item.label}>
              <span className="monitor-stat-icon"><item.Icon size={19} aria-hidden="true" /></span>
              <strong>{item.value}</strong>
              <span className="monitor-stat-label">{item.label}</span>
              <span className="monitor-stat-hint">{item.hint}</span>
            </div>
          ))}
      </section>

      <section className="monitor-panel">
        <div className="panel-head">
          <div>
            <h3>Live student monitoring</h3>
            <p>Real heartbeat, incident and submission data from the monitoring API.</p>
          </div>
          <div className="live-chip" title="The page refreshes automatically every 20 seconds">
            <span className="live-dot" /> Live Â· 20s
          </div>
        </div>

        <div className="monitor-toolbar">
          <label className="monitor-search">
            <Search size={16} aria-hidden="true" />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Search by student name, code or email"
              aria-label="Search by student name"
            />
          </label>
          <label className="monitor-select">
            <span><Filter size={13} aria-hidden="true" /> Examination</span>
            <select value={selectedId} onChange={event => setSelectedId(event.target.value)} aria-label="Filter by examination">
              {!tests.length && <option value="">No monitored tests</option>}
              {tests.map(test => <option key={String(test.testId)} value={String(test.testId)}>{test.title}</option>)}
            </select>
          </label>
          <label className="monitor-select">
            <span>Monitoring status</span>
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filter by monitoring status">
              <option value="all">All statuses</option>
              <option value="in_progress">Taking test</option>
              <option value="warning">Warned</option>
              <option value="auto_submit_required">Auto-submit required</option>
              <option value="auto_submitted">Auto-submitted</option>
              <option value="completed">Completed</option>
              <option value="abandoned">Terminated</option>
            </select>
          </label>
          <label className="monitor-select">
            <span>Camera status</span>
            <select value={cameraFilter} onChange={event => setCameraFilter(event.target.value)} aria-label="Filter by camera status">
              <option value="all">All cameras</option>
              <option value="connected">Connected</option>
              <option value="disconnected">Camera issue</option>
              <option value="offline">No live signal</option>
            </select>
          </label>
          <label className="monitor-select">
            <span>Examination status</span>
            <select value={examFilter} onChange={event => setExamFilter(event.target.value)} aria-label="Filter by examination status">
              <option value="all">All exam states</option>
              <option value="active">In progress</option>
              <option value="warning">Under warning</option>
              <option value="pending">Auto-submit pending</option>
              <option value="submitted">Submitted</option>
              <option value="auto">Auto-submitted</option>
              <option value="terminated">Terminated</option>
            </select>
          </label>
          <label className="monitor-select">
            <span>Anti-cheating status</span>
            <select value={reviewFilter} onChange={event => setReviewFilter(event.target.value)} aria-label="Filter by anti-cheating status">
              <option value="all">All alerts</option>
              <option value="review">For review</option>
              <option value="clear">No alerts</option>
            </select>
          </label>
          {hasFilters && (
            <button
              type="button"
              className="btn sm monitor-clear"
              onClick={() => { setQuery(""); setStatusFilter("all"); setCameraFilter("all"); setExamFilter("all"); setReviewFilter("all"); }}
            >
              Clear filters
            </button>
          )}
        </div>

        {!overview ? (
          <div className="monitor-skeleton-rows">
            {[0, 1, 2].map(item => <Skeleton key={item} className="mon-sk-row" />)}
          </div>
        ) : !tests.length ? (
          <EmptyState Icon={ShieldCheck} title="No monitored examinations yet">
            Turn on <b>Enable Camera Monitoring</b> in Create test or Edit test. Tests without it keep working exactly as before.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap monitor-table-wrap">
              <table className="monitor-table">
                <thead>
                  <tr>
                    <th>Student profile</th>
                    <th>Student ID</th>
                    <th>Examination</th>
                    <th>Started</th>
                    <th>Remaining</th>
                    <th>Camera</th>
                    <th>Face detection</th>
                    <th>Anti-cheating</th>
                    <th>Monitoring status</th>
                    <th>Examination status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(row => (
                    <tr key={row.id} onClick={() => setModalId(row.id)} className="monitor-row">
                      <td data-label="Student profile">
                        <div className="mon-person">
                          <span className="mon-avatar">{initials(studentName(row.session))}</span>
                          <span>
                            <strong>{studentName(row.session)}</strong>
                            <small>{studentEmail(row.session)}</small>
                          </span>
                        </div>
                      </td>
                      <td data-label="Student ID"><code>{studentCode(row.session)}</code></td>
                      <td data-label="Examination">{detail && detail.test ? detail.test.title : "-"}</td>
                      <td data-label="Started">{fmtDate(row.session.startedAt)}</td>
                      <td data-label="Remaining"><span className={`mon-remaining ${row.remaining.key}`}>{row.remaining.label}</span></td>
                      <td data-label="Camera">
                        <Badge tone={row.camera.tone} Icon={row.camera.Icon} title={row.camera.tip}>{row.camera.label}</Badge>
                      </td>
                      <td data-label="Face detection">
                        <Badge tone={row.face.tone} Icon={row.face.Icon} title={row.face.tip}>{row.face.label}</Badge>
                      </td>
                      <td data-label="Anti-cheating">
                        <Badge tone={row.review.tone} Icon={row.review.Icon} title={row.review.title}>{row.review.label}</Badge>
                      </td>
                      <td data-label="Monitoring status">
                        <div className="mon-status-cell">
                          {row.live && <span className="mon-live-dot" title="Recent heartbeat received" />}
                          <Badge tone={statusTone(row.session.status)}>{statusLabel(row.session.status)}</Badge>
                        </div>
                      </td>
                      <td data-label="Examination status"><Badge tone={row.exam.tone} Icon={row.exam.Icon} title={row.exam.title}>{row.exam.label}</Badge></td>
                      <td data-label="Actions">
                        <button
                          type="button"
                          className="btn sm"
                          onClick={event => { event.stopPropagation(); setModalId(row.id); }}
                          title="Open student monitoring details"
                        >
                          <Eye size={14} /> Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!rows.length ? (
              <EmptyState Icon={Search} title="No students match these filters">
                Try a different name, examination or status. The data shown is always read from your monitoring API.
              </EmptyState>
            ) : rows.length > PAGE_SIZE ? (
              <div className="mon-pagination">
                <span>Showing {(safePage - 1) * PAGE_SIZE + 1}â€“{Math.min(safePage * PAGE_SIZE, rows.length)} of {rows.length}</span>
                <div>
                  <button type="button" className="btn sm" disabled={safePage <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={14} /> Previous</button>
                  <span className="mon-page-count">Page {safePage} / {pageCount}</span>
                  <button type="button" className="btn sm" disabled={safePage >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>Next <ChevronRight size={14} /></button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="monitor-panel policy-panel">
        <div className="panel-head compact">
          <div>
            <h3>Test policy</h3>
            <p>Rules saved with the selected examination.</p>
          </div>
          <ShieldCheck size={18} aria-hidden="true" />
        </div>
        {loadingDetail && !detail ? (
          <div className="monitor-skeleton-rows"><Skeleton className="mon-sk-row" /><Skeleton className="mon-sk-row" /></div>
        ) : !detail ? (
          <p className="mon-muted">Select a monitored examination to see its rules.</p>
        ) : (
          <>
            <div className="policy-grid">
              <div><span>Monitoring</span><Badge tone="success">On</Badge></div>
              <div><span>Camera permission</span><strong>{config && config.requireCamera ? "Required" : "Optional"}</strong></div>
              <div><span>Face detection</span><strong>{config && config.faceDetectionEnabled ? "Enabled" : "Disabled"}</strong></div>
              <div><span>One face only</span><strong>{config && config.allowSingleFace ? "Yes" : "No"}</strong></div>
              <div><span>Timeout</span><strong>{config ? config.faceMissingTimeout : "-"} s</strong></div>
              <div><span>Auto-submit</span><strong>{config && config.autoSubmitOnFaceMissing ? "Enabled" : "Disabled"}</strong></div>
              <div><span>Reconnection</span><strong>{config && config.allowCameraReconnection ? "Allowed" : "Not allowed"}</strong></div>
            </div>
            {config && config.warningMessage && (
              <blockquote className="policy-warning">â€œ{config.warningMessage}â€</blockquote>
            )}
          </>
        )}
      </section>

      <section className="monitor-panel">
        <div className="panel-head">
          <div>
            <h3>Incidents and warnings</h3>
            <p>Supported events with student, school, class, test, time, status and stored evidence.</p>
          </div>
          <Badge tone="neutral" Icon={FileText}>{visibleIncidents.length} event{visibleIncidents.length === 1 ? "" : "s"}</Badge>
        </div>
        <div className="mon-review-note">
          <ShieldCheck size={14} aria-hidden="true" />
          Alerts require teacher review. The system records events; it does not accuse a student automatically.
        </div>
        {loadingDetail && !detail ? (
          <div className="monitor-skeleton-rows"><Skeleton className="mon-sk-row" /><Skeleton className="mon-sk-row" /></div>
        ) : !visibleIncidents.length ? (
          <EmptyState Icon={CheckCircle2} title="No incidents recorded">
            Face, camera and submission events will appear here as the server records them.
          </EmptyState>
        ) : (
          <ol className="incident-timeline">
            {visibleIncidents.map(incident => (
              <li key={String(incident._id)} className={`incident-item ${incidentTone(incident.incidentType)}`}>
                <span className="incident-dot" aria-hidden="true" />
                <div className="incident-body">
                  <div className="incident-top">
                    <Badge tone={incidentTone(incident.incidentType)}>{incidentLabel(incident.incidentType)}</Badge>
                    <strong>{studentName(incident)}</strong>
                    <span className="incident-time"><Clock size={12} /> {fmtDate(incident.timestamp)}</span>
                  </div>
                  <p className="incident-evidence">
                    <strong>Evidence:</strong>{" "}
                    {incident.incidentDescription || "Text record only; no image or audio is uploaded"}
                  </p>
                  <div className="incident-meta">
                    <span>ID {studentCode(incident)}</span>
                    <span className="mon-dot">Â·</span>
                    <span>{studentSchool(incident)}</span>
                    <span className="mon-dot">Â·</span>
                    <span>{studentClass(incident)}</span>
                    <span className="mon-dot">Â·</span>
                    <span>{detail && detail.test ? detail.test.title : "Examination"}</span>
                    <span className="mon-dot">Â·</span>
                    <span>{statusLabel(incident.examinationStatus)}</span>
                    {incident.durationSeconds ? <><span className="mon-dot">Â·</span><span>{incident.durationSeconds}s</span></> : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="monitor-panel">
        <div className="panel-head">
          <div>
            <h3>Automatically submitted Test</h3>
            <p>Answers saved by a teacher-approved monitoring policy.</p>
          </div>
          <Badge tone="info" Icon={Timer}>{visibleAttempts.length} submission{visibleAttempts.length === 1 ? "" : "s"}</Badge>
        </div>
        {loadingDetail && !detail ? (
          <div className="monitor-skeleton-rows"><Skeleton className="mon-sk-row" /></div>
        ) : !visibleAttempts.length ? (
          <EmptyState Icon={Timer} title="No automatic submissions">
            Nothing was submitted by a monitoring rule for this examination yet.
          </EmptyState>
        ) : (
          <div className="table-wrap monitor-table-wrap">
            <table className="monitor-table compact-table">
              <thead>
                <tr><th>Student</th><th>Reason</th><th>Score</th><th>Submitted</th></tr>
              </thead>
              <tbody>
                {visibleAttempts.map(attempt => (
                  <tr key={String((attempt.studentId && attempt.studentId._id) || attempt._id)}>
                    <td data-label="Student">
                      <div className="mon-person">
                        <span className="mon-avatar">{initials(studentName(attempt))}</span>
                        <span><strong>{studentName(attempt)}</strong><small>{studentCode(attempt)}</small></span>
                      </div>
                    </td>
                    <td data-label="Reason" className="mon-wrap">{attempt.autoSubmitReason || "Monitoring policy"}</td>
                    <td data-label="Score"><span className="mon-score">{attempt.percentage}% Â· {attempt.score} pts</span></td>
                    <td data-label="Submitted">{fmtDate(attempt.submittedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalRow && (
        <div className="mon-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setModalId(null); }}>
          <section className="mon-modal" role="dialog" aria-modal="true" aria-label="Student monitoring details">
            <header className="mon-modal-head">
              <div className="mon-person">
                <span className="mon-avatar large">{initials(studentName(modalRow.session))}</span>
                <div>
                  <h3>{studentName(modalRow.session)}</h3>
                  <p>{studentEmail(modalRow.session)} Â· {studentCode(modalRow.session)}</p>
                  <p className="mon-modal-sub">{studentSchool(modalRow.session)} Â· {studentClass(modalRow.session)}</p>
                </div>
              </div>
              <button type="button" className="btn sm" onClick={() => setModalId(null)} title="Close details" aria-label="Close details"><X size={16} /></button>
            </header>

            <div className="mon-modal-body">
              <div className="mon-detail-grid">
                <div className="mon-detail-card">
                  <h4><GraduationCap size={15} /> Student information</h4>
                  <dl>
                    <div><dt>Full name</dt><dd>{studentName(modalRow.session)}</dd></div>
                    <div><dt>Student ID</dt><dd><code>{studentCode(modalRow.session)}</code></dd></div>
                    <div><dt>Email</dt><dd>{studentEmail(modalRow.session)}</dd></div>
                  </dl>
                </div>
                <div className="mon-detail-card">
                  <h4><GraduationCap size={15} /> School & class</h4>
                  <dl>
                    <div><dt>School</dt><dd>{studentSchool(modalRow.session)}</dd></div>
                    <div><dt>Class</dt><dd>{studentClass(modalRow.session)}</dd></div>
                    <div><dt>Examination</dt><dd>{detail && detail.test ? detail.test.title : "-"}</dd></div>
                  </dl>
                </div>
                <div className="mon-detail-card">
                  <h4><Camera size={15} /> Camera, microphone & preview</h4>
                  <dl>
                    <div><dt>Camera</dt><dd><Badge tone={modalRow.camera.tone} Icon={modalRow.camera.Icon} title={modalRow.camera.tip}>{modalRow.camera.label}</Badge></dd></div>
                    <div><dt>Microphone</dt><dd>{microphone && <Badge tone={microphone.tone} Icon={microphone.Icon} title={microphone.tip}>{microphone.label}</Badge>}</dd></div>
                    <div><dt>Connection</dt><dd><Badge tone={modalRow.connection.tone} Icon={modalRow.connection.Icon} title={modalRow.connection.tip}>{modalRow.connection.label}</Badge></dd></div>
                    <div><dt>Face status</dt><dd><Badge tone={modalRow.face.tone} Icon={modalRow.face.Icon} title={modalRow.face.tip}>{modalRow.face.label}</Badge></dd></div>
                    <div><dt>Anti-cheating</dt><dd><Badge tone={modalRow.review.tone} Icon={modalRow.review.Icon} title={modalRow.review.title}>{modalRow.review.label}</Badge></dd></div>
                    <div><dt>Warnings</dt><dd>{modalRow.session.warningCount || 0}</dd></div>
                  </dl>
                  <div className="mon-preview-note">
                    <Camera size={16} aria-hidden="true" />
                    <span>The live camera preview stays on the student's device. No video or audio is uploaded, so there is no teacher-side image to display.</span>
                  </div>
                </div>
                <div className="mon-detail-card">
                  <h4><FileText size={15} /> Examination information</h4>
                  <dl>
                    <div><dt>Started</dt><dd>{fmtDate(modalRow.session.startedAt)}</dd></div>
                    <div><dt>Remaining</dt><dd>{modalRow.remaining.label}</dd></div>
                    <div><dt>Last activity</dt><dd>{fmtDate(modalRow.session.lastSeen)}</dd></div>
                    <div><dt>Subject</dt><dd>{detail && detail.test ? (detail.test.subject || "-") : "-"}</dd></div>
                  </dl>
                </div>
                <div className="mon-detail-card">
                  <h4><Activity size={15} /> Examination progress</h4>
                  <div className="mon-progress"><span style={{ width: `${modalRow.progress}%` }} /></div>
                  <p className="mon-muted">{modalRow.progress}% of the allowed time elapsed Â· {statusLabel(modalRow.session.status)}</p>
                  <dl>
                    <div><dt>Answers</dt><dd><Badge tone={answersState(modalRow.session, modalAttempt).tone}>{answersState(modalRow.session, modalAttempt).label}</Badge></dd></div>
                    <div><dt>Examination status</dt><dd><Badge tone={modalRow.exam.tone} Icon={modalRow.exam.Icon} title={modalRow.exam.title}>{modalRow.exam.label}</Badge></dd></div>
                  </dl>
                  {terminationReason(modalRow.session, modalRow.incidents, modalAttempt) && (
                    <p className="mon-termination"><XCircle size={14} /> {terminationReason(modalRow.session, modalRow.incidents, modalAttempt)}</p>
                  )}
                </div>
              </div>

              <div className="mon-modal-section">
                <h4><ScanFace size={15} /> Face detection history</h4>
                {modalRow.incidents.filter(item => ["face_missing", "multiple_faces"].includes(item.incidentType)).length ? (
                  <ul className="mon-mini-list">
                    {modalRow.incidents.filter(item => ["face_missing", "multiple_faces"].includes(item.incidentType)).map(item => (
                      <li key={String(item._id)}><Badge tone={incidentTone(item.incidentType)}>{incidentLabel(item.incidentType)}</Badge><span>{fmtDate(item.timestamp)}</span><p><strong>Evidence:</strong> {item.incidentDescription || "Text record only"}</p></li>
                    ))}
                  </ul>
                ) : <p className="mon-muted">No face incident was reported for this session.</p>}
              </div>

              <div className="mon-modal-section">
                <h4><AlertTriangle size={15} /> Warning and incident timeline</h4>
                {modalRow.incidents.length ? (
                  <ol className="incident-timeline compact-timeline">
                    {modalRow.incidents.map(item => (
                      <li key={String(item._id)} className={`incident-item ${incidentTone(item.incidentType)}`}>
                        <span className="incident-dot" aria-hidden="true" />
                        <div className="incident-body">
                          <div className="incident-top">
                            <Badge tone={incidentTone(item.incidentType)}>{incidentLabel(item.incidentType)}</Badge>
                            <span className="incident-time">{fmtDate(item.timestamp)}</span>
                          </div>
                          <p className="incident-evidence"><strong>Evidence:</strong> {item.incidentDescription || "Text record only; no image or audio is uploaded"}</p>
                          <div className="incident-meta"><span>{statusLabel(item.examinationStatus)}</span></div>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <p className="mon-muted">No warning or incident was recorded for this student.</p>}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
```

---

## frontend\src\styles.css

```js
* { box-sizing: border-box; margin: 0; padding: 0; }
:root {
  --bg: #f4f6fb;
  --card: #ffffff;
  --ink: #1b2340;
  --muted: #68708c;
  --line: #e4e8f2;
  --primary: #4f46e5;
  --primary-dark: #3f37c9;
  --ok: #16a34a;
  --bad: #dc2626;
  --warn: #d97706;
  --header-h: 74px;
}
body { font-family: "Segoe UI", system-ui, -apple-system, sans-serif; background: var(--bg); color: var(--ink); line-height: 1.5; }
button, input, select, textarea { font: inherit; }
button { cursor: pointer; }
a { color: var(--primary); }

/* Auth â€” minimalist SaaS styling, scoped to the existing login/sign-up page.
   Fields, state, navigation and API calls stay exactly as they are. */
.auth-wrap {
  position: relative;
  isolation: isolate;
  min-height: 100vh;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  padding: clamp(18px, 4vw, 52px);
  overflow: hidden;
  color: #0f172a;
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  background:
    radial-gradient(circle at 12% 10%, rgba(37, 99, 235, .14), transparent 34%),
    radial-gradient(circle at 88% 88%, rgba(15, 23, 42, .08), transparent 38%),
    linear-gradient(145deg, #f8fafc 0%, #eef2f9 52%, #f8fafc 100%);
}
.auth-wrap::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background-image: radial-gradient(rgba(15, 23, 42, .09) 1px, transparent 1px);
  background-size: 26px 26px;
  -webkit-mask-image: linear-gradient(to bottom, rgba(0, 0, 0, .55), transparent 72%);
  mask-image: linear-gradient(to bottom, rgba(0, 0, 0, .55), transparent 72%);
}
.auth-layout {
  position: relative;
  z-index: 1;
  width: 100%;
  max-width: 1080px;
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(360px, 440px);
  align-items: center;
  gap: clamp(28px, 6vw, 72px);
}
.auth-brand { min-width: 0; color: #0f172a; }
.auth-brand h1 {
  margin: 0;
  color: #0f172a;
  font-size: clamp(34px, 4.8vw, 58px);
  line-height: 1.05;
  font-weight: 800;
  letter-spacing: -.025em;
  text-transform: uppercase;
}
@supports ((-webkit-background-clip: text) or (background-clip: text)) {
  .auth-brand h1 {
    background: linear-gradient(120deg, #0f172a 0%, #1d4ed8 74%, #2563eb 100%);
    -webkit-background-clip: text;
    background-clip: text;
    -webkit-text-fill-color: transparent;
  }
}
.auth-brand h1::after {
  content: "";
  display: block;
  width: 62px;
  height: 4px;
  margin-top: 18px;
  border-radius: 99px;
  background: linear-gradient(90deg, #2563eb, #0f172a);
}
.auth-brand .sub {
  margin-top: 16px;
  max-width: 440px;
  color: #475569;
  font-size: clamp(14px, 1.2vw, 16px);
  line-height: 1.7;
}
.auth-card {
  position: relative;
  width: 100%;
  min-width: 0;
  max-width: 440px;
  padding: clamp(24px, 3.2vw, 36px);
  background: linear-gradient(180deg, #ffffff 0%, #fbfdff 100%);
  border: 1px solid #e2e8f0;
  border-radius: 22px;
  box-shadow: 0 1px 2px rgba(15, 23, 42, .04), 0 22px 55px -28px rgba(15, 23, 42, .32), 0 10px 24px -16px rgba(37, 99, 235, .35);
  transition: transform .35s ease, box-shadow .35s ease, border-color .35s ease;
}
.auth-card:hover, .auth-card:focus-within {
  transform: translateY(-4px);
  border-color: rgba(37, 99, 235, .35);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .04), 0 30px 70px -30px rgba(15, 23, 42, .36), 0 14px 30px -18px rgba(37, 99, 235, .42);
}
.auth-card h2 {
  margin: 0;
  color: #0f172a;
  font-size: 24px;
  font-weight: 750;
  letter-spacing: -.02em;
  text-align: center;
}
.auth-card h2::after {
  content: "";
  display: block;
  width: 34px;
  height: 3px;
  margin: 10px auto 0;
  border-radius: 99px;
  background: #2563eb;
}
.auth-card .sub { color: #64748b; font-size: 14px; line-height: 1.55; }
.auth-card label {
  display: block;
  margin: 14px 0 7px;
  color: #334155;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: .01em;
}
.auth-card form > label:first-child { margin-top: 0; }
.auth-card input:not([type="checkbox"]):not([type="radio"]),
.auth-card select {
  width: 100%;
  min-width: 0;
  max-width: 100%;
  padding: 12px 14px;
  border: 1px solid #dbe2ee;
  border-radius: 11px;
  background: #fff;
  color: #0f172a;
  font-size: 14px;
  line-height: 1.4;
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03);
  transition: border-color .2s ease, box-shadow .2s ease, background .2s ease, transform .2s ease;
}
.auth-card input::placeholder { color: #94a3b8; }
.auth-card input:not([type="checkbox"]):not([type="radio"]):hover,
.auth-card select:hover { border-color: #b9c6da; background: #fbfdff; }
.auth-card input:not([type="checkbox"]):not([type="radio"]):focus,
.auth-card select:focus {
  border-color: #2563eb;
  background: #fff;
  box-shadow: 0 0 0 4px rgba(37, 99, 235, .12);
  outline: none;
}
.auth-card input:not([type="checkbox"]):not([type="radio"]):focus-visible,
.auth-card select:focus-visible {
  outline: 3px solid rgba(37, 99, 235, .2);
  outline-offset: 2px;
}
.auth-card select {
  appearance: none;
  padding-right: 38px;
  background-image:
    linear-gradient(45deg, transparent 50%, #64748b 50%),
    linear-gradient(135deg, #64748b 50%, transparent 50%);
  background-position: calc(100% - 18px) 50%, calc(100% - 13px) 50%;
  background-size: 5px 5px, 5px 5px;
  background-repeat: no-repeat;
}
.auth-card .row { gap: 12px; }
.auth-card .row > div { min-width: 0; }
.auth-card .row.three { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.auth-card .row.three > div:last-child { grid-column: 1 / -1; }
.auth-card p.sub { margin-top: 8px; }
.auth-card .tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 4px;
  margin: 20px 0 22px;
  padding: 4px;
  border: 1px solid #e2e8f0;
  border-bottom: 0;
  border-radius: 12px;
  background: #f1f5f9;
}
.auth-card .tabs button {
  min-width: 0;
  min-height: 42px;
  padding: 9px 12px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #64748b;
  font-size: 14px;
  font-weight: 650;
  transition: background .2s ease, color .2s ease, box-shadow .2s ease, transform .2s ease;
}
.auth-card .tabs button:hover { color: #1d4ed8; background: rgba(255, 255, 255, .65); }
.auth-card .tabs button.active {
  background: #fff;
  color: #1d4ed8;
  box-shadow: 0 1px 3px rgba(15, 23, 42, .12), 0 0 0 1px rgba(37, 99, 235, .14);
}
.auth-card .form-actions { display: block; margin-top: 24px; text-align: center; }
.auth-card .btn.primary {
  width: 100%;
  min-height: 48px;
  padding: 12px 18px;
  border: 0;
  border-radius: 12px;
  background: linear-gradient(135deg, #1d4ed8 0%, #2563eb 55%, #1e40af 100%);
  color: #fff;
  font-size: 15px;
  font-weight: 700;
  letter-spacing: .01em;
  box-shadow: 0 10px 22px -10px rgba(37, 99, 235, .75), inset 0 1px 0 rgba(255, 255, 255, .25);
  transition: transform .2s ease, box-shadow .2s ease, filter .2s ease;
}
.auth-card .btn.primary:hover:not(:disabled) {
  transform: translateY(-2px);
  filter: brightness(1.04);
  box-shadow: 0 16px 30px -12px rgba(37, 99, 235, .8), inset 0 1px 0 rgba(255, 255, 255, .3);
}
.auth-card .btn.primary:active:not(:disabled) { transform: translateY(0) scale(.99); }
.auth-card .btn.primary:focus-visible { outline: 3px solid rgba(37, 99, 235, .25); outline-offset: 3px; }
.auth-card .btn.primary:disabled { opacity: .65; transform: none; box-shadow: none; cursor: not-allowed; }
.auth-wrap button::after {
  background: linear-gradient(105deg, transparent 15%, rgba(255, 255, 255, .26) 42%, rgba(255, 255, 255, .5) 50%, rgba(255, 255, 255, .26) 58%, transparent 85%);
}
@media (prefers-reduced-motion: reduce) {
  .auth-card, .auth-card:hover, .auth-card:focus-within { animation: none; transform: none; transition: none; }
  .auth-card .btn.primary { transition: none; }
}
@media (max-width: 900px) {
  .auth-layout { grid-template-columns: 1fr; max-width: 520px; gap: 24px; }
  .auth-brand { text-align: center; }
  .auth-brand h1 { font-size: clamp(30px, 7vw, 44px); }
  .auth-brand h1::after { margin-left: auto; margin-right: auto; }
  .auth-brand .sub { margin: 10px auto 0; }
  .auth-card { max-width: 520px; margin: 0 auto; }
}
@media (max-width: 560px) {
  .auth-wrap { padding: 16px 12px 24px; place-items: start center; }
  .auth-layout { gap: 18px; }
  .auth-card { padding: 22px 18px; border-radius: 18px; }
  .auth-card h2 { font-size: 21px; }
  .auth-card .tabs { margin: 16px 0 18px; }
  .auth-card input:not([type="checkbox"]):not([type="radio"]),
  .auth-card select { padding: 11px 12px; font-size: 16px; }
  .auth-card .row, .auth-card .row.three { grid-template-columns: 1fr; }
  .auth-card .row.three > div:last-child { grid-column: auto; }
  .auth-brand .sub { font-size: 13px; }
}
.form-actions{ text-align: center;}

/* Layout â€” the header/navbar styles are defined in the scoped block at the end
   of this file so they also override the older global button/touch rules. */
.badge { display: inline-block; padding: 3px 9px; border-radius: 20px; font-size: 12px; font-weight: 700; background: #eef2ff; color: var(--primary); }
.badge.ok { background: #dcfce7; color: var(--ok); }
.badge.off { background: #f1f5f9; color: var(--muted); }
.badge.bad { background: #fee2e2; color: var(--bad); }
.container { max-width: 1080px; margin: 0 auto; padding: calc(24px + var(--header-h)) 20px 60px; }

/* Footer on every page â€” black background, all system features and quick links. */
.site-footer { background: #000; color: #fff; padding: 28px 20px 18px; }
.footer-inner { max-width: 1080px; margin: 0 auto; display: grid; grid-template-columns: 1.4fr .9fr 1.6fr 1fr; gap: 26px; }
.footer-about strong { display: block; font-size: 17px; color: #fff; margin-bottom: 8px; }
.footer-about p, .footer-col p { font-size: 13px; color: rgba(255, 255, 255, .78); line-height: 1.6; }
.site-footer h3 { font-size: 12px; text-transform: uppercase; letter-spacing: .7px; color: #ffcc00; margin-bottom: 10px; }
.site-footer .footer-col { display: flex; flex-direction: column; align-items: flex-start; }
.site-footer .footer-col button {
  border: 0; background: transparent; color: #fff; padding: 5px 0;
  font-size: 13px; text-align: left;
}
.site-footer .footer-col button:hover, .site-footer .footer-col button:focus-visible { color: #ffcc00; }
.footer-features ul { list-style: none; display: grid; gap: 6px; }
.footer-features li { font-size: 13px; color: rgba(255, 255, 255, .78); padding-left: 16px; position: relative; }
.footer-features li::before { content: "â€¢"; position: absolute; left: 0; color: #00843d; }
.footer-hint { margin-top: 10px !important; color: rgba(255, 255, 255, .55) !important; font-size: 12px !important; }
.footer-bottom { max-width: 1080px; margin: 22px auto 0; padding-top: 14px; border-top: 1px solid rgba(255, 255, 255, .18); font-size: 12px; color: rgba(255, 255, 255, .6); }
@media (max-width: 760px) {
  .footer-inner { grid-template-columns: 1fr 1fr; }
}
@media (max-width: 480px) {
  .footer-inner { grid-template-columns: 1fr; }
}

/* Cards */
.card { background: var(--card); border: 1px solid var(--line); border-radius: 14px; padding: 22px; margin-bottom: 18px; box-shadow: 0 3px 14px rgba(40,50,90,.04); }
.create-card { border: 2px solid #00843d; box-shadow: 0 0 0 5px rgba(0, 132, 61, .12), 0 12px 30px rgba(0, 80, 40, .12); }
.card h2 { font-size: 18px; margin-bottom: 14px; }
.card h3 { font-size: 15px; margin-bottom: 10px; }
.profile-note { font-style: italic; }
.eligible-box { margin-top: 20px; padding-top: 16px; border-top: 1px solid var(--line); }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 14px; }
.empty { text-align: center; color: var(--muted); padding: 44px 20px; }
.empty .big { font-size: 42px; margin-bottom: 10px; }

/* Forms */
label { display: block; font-size: 13px; font-weight: 600; margin: 12px 0 5px; color: #374151; }
input, select, textarea { width: 100%; border: 1px solid #d7dce8; border-radius: 9px; padding: 10px 12px; background: #fff; color: var(--ink); outline: none; }
input:focus, select:focus, textarea:focus { border-color: var(--primary); box-shadow: 0 0 0 3px rgba(79,70,229,.12); }
textarea { resize: vertical; min-height: 70px; }
.row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.row.three { grid-template-columns: 1fr 1fr 1fr; }
@media (max-width: 640px) { .row, .row.three { grid-template-columns: 1fr; } }
.upload-box { background: #f8fafc; border: 1px dashed #c7d2fe; border-radius: 12px; padding: 14px 16px; margin-bottom: 18px; text-align: left; }
.upload-box label { margin-top: 0; }
.upload-box input[type=file] { padding: 8px; background: #fff; }
.upload-box .meta { margin: 8px 0 0; font-size: 12px; }
.upload-box a { color: var(--primary); font-weight: 700; }
.validation-box { margin-top: 16px; background: #fff7ed; border: 1px solid #fed7aa; border-radius: 10px; padding: 12px 16px; color: #9a3412; font-size: 13px; text-align: left; }
.audience-box { margin-top: 16px; padding: 12px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; text-align: left; }
.class-picks { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.class-picks .pick { display: inline-flex; align-items: center; gap: 6px; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 5px 12px; font-size: 13px; cursor: pointer; transition: background .2s ease, border-color .2s ease, color .2s ease, transform .15s ease; }
.class-picks .pick:hover { background: #f8fafc; border-color: var(--primary); }
.class-picks .pick:has(input:checked) { background: #eef2ff; border-color: var(--primary); color: var(--primary); font-weight: 700; }
.class-picks .pick input { accent-color: var(--primary); }
.anti-cheat-box { margin-top: 16px; padding: 12px 16px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; text-align: left; }
.security-picks { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 6px; }
.security-picks .pick { display: inline-flex; align-items: center; gap: 6px; background: #fff; border: 1px solid #cbd5e1; border-radius: 8px; padding: 5px 12px; font-size: 13px; cursor: pointer; transition: background .2s ease, border-color .2s ease, color .2s ease; }
.security-picks .pick:hover { border-color: var(--primary); }
.security-picks .pick:has(input:checked) { background: #eef2ff; border-color: var(--primary); color: var(--primary); font-weight: 700; }
.security-picks .pick.disabled-pick { opacity: .55; cursor: not-allowed; }
.security-picks .pick input { accent-color: var(--primary); }
.monitoring-box { margin-top: 16px; padding: 12px 16px; background: #f0fdf4; border: 1px solid #86efac; border-radius: 10px; text-align: left; }
.monitoring-box > label { font-size: 14px; color: #166534; }
.monitoring-box .meta { margin: 4px 0 8px; font-size: 12px; color: #4b5563; }
.monitor-toggle { display: inline-flex !important; align-items: center; gap: 8px; margin: 6px 0 !important; font-weight: 700; }
.monitor-settings { transition: opacity .2s ease; }
.monitor-settings.is-disabled { opacity: .55; }
.monitoring-box .pick { min-height: 46px; }
.monitor-fields { align-items: start; margin-top: 12px; }
.monitor-message { grid-column: span 1; }
.monitor-message textarea { min-height: 58px; }
.validation-box ul { margin: 6px 0 0 18px; padding: 0; }
.validation-box li { margin: 2px 0; }
.btn:disabled { opacity: .6; cursor: not-allowed; }
.btn { border: 0; border-radius: 9px; padding: 10px 16px; font-weight: 700; font-size: 14px; background: #eef2ff; color: var(--primary); }
.btn:hover { filter: brightness(.97); }
.btn.primary { background: var(--primary); color: #fff; }
.btn.ok { background: var(--ok); color: #fff; }
.btn.danger { background: #fee2e2; color: var(--bad); }
.btn.ghost { background: red; color: black; border: 1px solid var(--line); }
.btn.sm { padding: 6px 10px; font-size: 12px; }
.actions { display: flex; gap: 7px; flex-wrap: wrap; margin-top: 12px; }
.form-actions { display: flex; gap: 10px; justify-content: center; margin-top: 22px; flex-wrap: wrap; }

/* Test card */
.card,h2{ text-align: center;}
.test-card { border: 1px solid var(--line); border-radius: 12px; padding: 18px; background: #fff; }
.test-card .title { font-size: 16px; font-weight: 700; margin-bottom: 4px; }
.test-card .meta { color: var(--muted); font-size: 12px; display: flex; gap: 10px; flex-wrap: wrap; margin: 8px 0; }
.test-card .desc { font-size: 13px; color: #4b5563; margin: 8px 0; }

/* Question builder */
.q-card { border: 1px solid var(--line); border-radius: 11px; padding: 14px; margin: 12px 0; background: #fbfcff; }
.q-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; font-weight: 700; font-size: 13px; color: var(--primary); }
.opt-row { display: flex; align-items: center; gap: 7px; margin: 6px 0; }
.opt-row .q-opt { flex: 1; min-width: 0; }
.opt-row input[type=radio] { width: 17px; height: 17px; accent-color: var(--ok); flex: 0 0 auto; }
.opt-row.correct input[type=text] { border-color: var(--ok); background: #f0fdf4; }

.opt-row .letter { width: 22px; font-weight: 700; color: var(--muted); }

/* Exam */
.exam-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap; margin-bottom: 16px; }
.timer { font-size: 20px; font-weight: 800; color: var(--primary); background: #eef2ff; padding: 8px 14px; border-radius: 10px; }
.timer.low { color: var(--bad); background: #fee2e2; }
.security-gate { max-width: 620px; margin: 0 auto; }
.device-list { text-align: left; display: inline-block; margin: 10px 0; padding-left: 20px; color: #4b5563; font-size: 13px; }
.proctor-bar { display: flex; align-items: center; gap: 14px; padding: 10px 12px; margin-bottom: 16px; border: 1px solid #c7d2fe; background: #f8fafc; border-radius: 10px; text-align: left; }
.proctor-preview { width: 120px; height: 80px; object-fit: cover; border-radius: 8px; background: #0f172a; transform: scaleX(-1); }
.proctor-state { flex: 1; min-width: 0; }
.proctor-state .meta { margin: 2px 0; }
.monitor-bar { border-color: #fed7aa; background: #fff7ed; }
.monitor-warning { margin: 8px 0; padding: 8px 10px; border-radius: 8px; background: #fff1f2; border: 1px solid #fecdd3; color: #be123c; font-weight: 700; font-size: 13px; }
.q-block { border: 1px solid var(--line); border-radius: 11px; padding: 16px; margin-bottom: 12px; background: #fff; }
.question-list.no-question-copy .q-block,
.question-list.no-question-copy .q-block * { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; }
.q-block .qtitle { font-weight: 700; margin-bottom: 10px; }
.q-block label.opt { display: flex; align-items: center; gap: 10px; padding: 8px 10px; border: 1px solid var(--line); border-radius: 8px; margin: 6px 0; cursor: pointer; font-weight: 500; }
.q-block label.opt:has(input:checked) { border-color: var(--primary); background: #eef2ff; }
.q-block input[type=radio] { width: 17px; height: 17px; accent-color: var(--primary); }

/* Result */
.score-hero { text-align: center; padding: 26px 16px; border-radius: 14px; background: linear-gradient(135deg, #eef2ff, #dbeafe); margin-bottom: 18px; }
.score-hero .num { font-size: 50px; font-weight: 900; color: var(--primary); }
.score-hero .lbl { color: var(--muted); font-size: 14px; }
.review { border-left: 4px solid var(--bad); padding: 10px 14px; margin: 10px 0; background: #fff; border-radius: 0 9px 9px 0; border-top: 1px solid var(--line); border-right: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.review.good { border-left-color: var(--ok); }

/* Tables */
.table-wrap { overflow-x: auto; }
table { width: 100%; border-collapse: collapse; font-size: 13px; }
th, td { padding: 10px 12px; border-bottom: 1px solid var(--line); text-align: left; white-space: nowrap; }
th { background: hsl(147, 89%, 48%); color: white; font-size: 12px; text-transform: uppercase; letter-spacing: .03em; }
tr:hover td { background: #fafbff; }
.rank { font-weight: 800; color: var(--primary); }
.rank.first { color: #d97706; }
.pct { font-weight: 700; }
.pct.hi { color: var(--ok); }
.pct.lo { color: var(--bad); }

/* Teacher monitoring dashboard */
.stat-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin: 14px 0 20px; }
.stat { padding: 14px; border: 1px solid var(--line); border-radius: 10px; background: #f8fafc; text-align: center; }
.stat b { display: block; font-size: 24px; color: var(--primary); }
.stat span { font-size: 12px; color: var(--muted); }
.monitor-detail { margin-top: 22px; padding-top: 18px; border-top: 1px solid var(--line); }
.monitor-detail h4 { margin: 18px 0 8px; font-size: 14px; color: #166534; }
.monitor-settings-summary { display: flex; flex-wrap: wrap; gap: 8px 14px; font-size: 12px; color: #4b5563; }

/* Toast */
.toast { position: fixed; right: 22px; bottom: 22px; background: #1b2340; color: #fff; padding: 13px 18px; border-radius: 10px; box-shadow: 0 10px 30px rgba(0,0,0,.2); opacity: 0; transform: translateY(12px); pointer-events: none; transition: .25s; z-index: 99; max-width: 360px; }
.toast.show { opacity: 1; transform: translateY(0); }
.toast.ok { background: var(--ok); }
.toast.err { background: var(--bad); }

/* Universal input: mouse, pen, touch screen and phone all use the same click
   handlers. Nothing depends on hover, and every tap target is finger-sized. */
html { -webkit-text-size-adjust: 100%; }
button, a, label, select, input, textarea { touch-action: manipulation; -webkit-tap-highlight-color: rgba(79,70,229,.2); }
.btn, .tabs button { min-height: 44px; }
.btn.sm { min-height: 44px; padding: 8px 14px; }
.tabs button { min-height: 44px; padding: 11px 18px; }
input[type="radio"], input[type="checkbox"] { width: 24px; height: 24px; accent-color: var(--primary); }
.opt-row input[type="radio"], .q-block input[type="radio"] { width: 24px; height: 24px; }
.q-block label.opt, .class-picks .pick, .security-picks .pick { min-height: 46px; }
.opt-hint { font-size: 11px; font-weight: 700; white-space: nowrap; color: var(--ok); }
.btn:not(:disabled):active, .tabs button:active { transform: scale(.97); }
.btn:focus-visible, .tabs button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 3px solid rgba(79,70,229,.45); outline-offset: 2px; }

/* Sliding highlight on every button. Hover, keyboard focus and touch all run
   the same short shine, so the effect works with a mouse, pen or finger. */
button { position: relative; isolation: isolate; overflow: hidden; }
button::after {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  pointer-events: none;
  background: linear-gradient(105deg, transparent 14%, rgba(255,255,255,.5) 40%, rgba(255,204,0,.65) 50%, rgba(255,255,255,.5) 60%, transparent 86%);
  transform: translateX(-120%);
  transition: transform .6s ease;
}
button:hover::after, button:focus-visible::after, button:active::after { transform: translateX(120%); }
@media (prefers-reduced-motion: reduce) {
  button::after { transition-duration: .01ms; }
}

.table-wrap { -webkit-overflow-scrolling: touch; }

/* Devices that actually have a touch screen get even larger targets. */
.touch-capable .btn, .touch-capable .tabs button { min-height: 48px; }
.touch-capable input[type="radio"], .touch-capable input[type="checkbox"],
.touch-capable .opt-row input[type="radio"], .touch-capable .q-block input[type="radio"] { width: 28px; height: 28px; }
.touch-capable .class-picks .pick, .touch-capable .security-picks .pick, .touch-capable .monitoring-box .pick { padding: 10px 14px; }
.touch-capable .actions { gap: 10px; }

@media (max-width: 640px) {
  :root { --header-h: 64px; }
  .container { padding: calc(14px + var(--header-h)) 12px 40px; }
  .card { padding: 16px; }
  .exam-head { align-items: flex-start; }
  .proctor-bar { flex-wrap: wrap; }
  .proctor-preview { width: 100%; height: 150px; }
  .form-actions .btn { flex: 1 1 150px; }
  .btn { padding: 11px 14px; }
}

/* Teacher monitoring â€” premium SaaS proctoring dashboard. Scoped so other
   pages keep their existing styling. All values come from the monitoring API. */
.monitoring-dashboard {
  --mon-primary: #2563eb;
  --mon-navy: #0f172a;
  --mon-bg: #f8fafc;
  --mon-card: #ffffff;
  --mon-ok: #16a34a;
  --mon-warn: #f59e0b;
  --mon-danger: #dc2626;
  --mon-muted: #64748b;
  --mon-line: #e2e8f0;
  min-width: 0;
  padding: 4px 0 28px;
  color: var(--mon-navy);
  font-family: Inter, ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
}

.monitor-header {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 14px 20px;
  margin-bottom: 20px;
}
.monitor-header > div:first-child { min-width: 0; }
.monitor-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  margin-bottom: 8px;
  padding: 4px 10px;
  border: 1px solid #bfdbfe;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 700;
  letter-spacing: .04em;
  text-transform: uppercase;
}
.monitor-header h2 {
  margin: 0 0 5px;
  font-size: clamp(24px, 3vw, 32px);
  font-weight: 750;
  line-height: 1.15;
  letter-spacing: -.03em;
}
.monitor-header p { margin: 0; color: var(--mon-muted); font-size: 14px; line-height: 1.55; }
.monitor-header-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.monitor-refresh {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 1px solid var(--mon-line) !important;
  background: #fff !important;
  color: var(--mon-navy) !important;
  box-shadow: 0 1px 2px rgba(15, 23, 42, .05);
  transition: border-color .2s ease, box-shadow .2s ease, transform .15s ease;
}
.monitor-refresh:hover:not(:disabled) { border-color: #93c5fd !important; box-shadow: 0 4px 12px rgba(37, 99, 235, .12); }

.monitor-error {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 12px;
  margin-bottom: 18px;
  padding: 14px 16px;
  border: 1px solid #fecaca;
  border-radius: 12px;
  background: #fef2f2;
  color: #991b1b;
}
.monitor-error > div { flex: 1 1 260px; }
.monitor-error strong { display: block; font-size: 14px; }
.monitor-error p { margin: 2px 0 0; font-size: 13px; color: #b91c1c; }

.monitor-stats {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 18px;
}
.monitor-stat {
  position: relative;
  min-width: 0;
  padding: 16px 15px 14px;
  overflow: hidden;
  border: 1px solid var(--mon-line);
  border-radius: 14px;
  background: var(--mon-card);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .04), 0 8px 22px rgba(15, 23, 42, .035);
  transition: transform .2s ease, box-shadow .2s ease, border-color .2s ease;
}
.monitor-stat::before {
  content: "";
  position: absolute;
  inset: 0 auto 0 0;
  width: 3px;
  background: var(--stat-tone, var(--mon-primary));
}
.monitor-stat:hover { transform: translateY(-2px); border-color: #cbd5e1; box-shadow: 0 8px 24px rgba(15, 23, 42, .09); }
.monitor-stat.tone-primary { --stat-tone: var(--mon-primary); }
.monitor-stat.tone-success { --stat-tone: var(--mon-ok); }
.monitor-stat.tone-warning { --stat-tone: var(--mon-warn); }
.monitor-stat.tone-info { --stat-tone: #2563eb; }
.monitor-stat.tone-danger { --stat-tone: var(--mon-danger); }
.monitor-stat-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  margin-bottom: 10px;
  border-radius: 10px;
  background: #eff6ff;
  color: var(--stat-tone);
}
.monitor-stat.tone-success .monitor-stat-icon { background: #f0fdf4; }
.monitor-stat.tone-warning .monitor-stat-icon { background: #fffbeb; }
.monitor-stat.tone-info .monitor-stat-icon { background: #eff6ff; }
.monitor-stat.tone-danger .monitor-stat-icon { background: #fef2f2; }
.monitor-stat strong {
  display: block;
  font-size: clamp(24px, 2.4vw, 30px);
  font-weight: 750;
  line-height: 1.1;
  letter-spacing: -.03em;
  font-variant-numeric: tabular-nums;
}
.monitor-stat-label {
  display: block;
  margin-top: 6px;
  color: #334155;
  font-size: 12px;
  font-weight: 650;
  line-height: 1.35;
}
.monitor-stat-hint { display: block; margin-top: 3px; color: var(--mon-muted); font-size: 11px; line-height: 1.35; }

.monitor-panel {
  min-width: 0;
  margin-bottom: 18px;
  border: 1px solid var(--mon-line);
  border-radius: 16px;
  background: var(--mon-card);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .04), 0 10px 28px rgba(15, 23, 42, .035);
  overflow: hidden;
}
.panel-head {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  justify-content: space-between;
  gap: 10px 16px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid var(--mon-line);
  background: linear-gradient(180deg, #fff 0%, #fbfdff 100%);
}
.panel-head.compact { padding: 15px 18px 12px; }
.panel-head h3 { margin: 0 0 3px; font-size: 15px; font-weight: 700; letter-spacing: -.01em; }
.panel-head p { margin: 0; color: var(--mon-muted); font-size: 12px; }
.panel-head > svg { color: #94a3b8; }
.live-chip {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  padding: 5px 10px;
  border: 1px solid #bbf7d0;
  border-radius: 999px;
  background: #f0fdf4;
  color: #15803d;
  font-size: 11px;
  font-weight: 700;
}
.live-dot, .mon-live-dot {
  width: 7px;
  height: 7px;
  flex: 0 0 auto;
  border-radius: 50%;
  background: var(--mon-ok);
  box-shadow: 0 0 0 3px rgba(22, 163, 74, .15);
  animation: monPulse 2s ease-in-out infinite;
}
@keyframes monPulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }

.monitor-toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  padding: 14px 20px;
  border-bottom: 1px solid var(--mon-line);
  background: #fbfdff;
}
.monitor-search, .monitor-select { display: flex; min-width: 0; }
.monitor-search {
  flex: 2 1 250px;
  align-items: center;
  gap: 8px;
  padding: 0 11px;
  border: 1px solid var(--mon-line);
  border-radius: 10px;
  background: #fff;
  color: #94a3b8;
  transition: border-color .2s ease, box-shadow .2s ease;
}
.monitor-search:focus-within { border-color: #93c5fd; box-shadow: 0 0 0 3px rgba(37, 99, 235, .12); }
.monitor-search input {
  min-width: 0;
  border: 0;
  padding: 10px 0;
  background: transparent;
  box-shadow: none !important;
  font-size: 13px;
}
.monitor-search input:focus { border: 0; box-shadow: none; }
.monitor-select {
  flex: 1 1 165px;
  flex-direction: column;
  gap: 4px;
  padding: 6px 10px 7px;
  border: 1px solid var(--mon-line);
  border-radius: 10px;
  background: #fff;
  transition: border-color .2s ease, box-shadow .2s ease;
}
.monitor-select:focus-within { border-color: #93c5fd; box-shadow: 0 0 0 3px rgba(37, 99, 235, .12); }
.monitor-select span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  color: var(--mon-muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .03em;
  text-transform: uppercase;
}
.monitor-select select {
  min-width: 0;
  border: 0;
  padding: 0;
  background: transparent;
  box-shadow: none !important;
  font-size: 12px;
  font-weight: 600;
}
.monitor-select select:focus { border: 0; box-shadow: none; }
.monitor-clear { align-self: flex-end; border: 1px solid var(--mon-line) !important; background: #fff !important; color: #475569 !important; }

.mon-badge {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 4px 9px;
  border: 1px solid transparent;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.25;
  white-space: nowrap;
}
.mon-success { border-color: #bbf7d0; background: #f0fdf4; color: #15803d; }
.mon-warning { border-color: #fde68a; background: #fffbeb; color: #b45309; }
.mon-danger { border-color: #fecaca; background: #fef2f2; color: #b91c1c; }
.mon-info { border-color: #bfdbfe; background: #eff6ff; color: #1d4ed8; }
.mon-neutral { border-color: var(--mon-line); background: #f8fafc; color: #475569; }
.mon-badge svg { flex: 0 0 auto; }
.monitor-table td[data-label="Examination status"] .mon-badge,
.mon-detail-card dd .mon-badge { padding: 5px 10px; font-size: 11.5px; }
.monitor-table td[data-label="Examination status"] { min-width: 130px; }

.monitor-table-wrap { overflow-x: visible; }
.monitor-table { width: 100%; border-collapse: collapse; table-layout: auto; }
.monitor-table th {
  padding: 11px 14px;
  border-bottom: 1px solid var(--mon-line);
  background: #f8fafc;
  color: #475569;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: .05em;
  text-transform: uppercase;
  white-space: nowrap;
}
.monitor-table td {
  padding: 12px 14px;
  border-bottom: 1px solid #eef2f7;
  color: #334155;
  font-size: 12px;
  vertical-align: middle;
  white-space: normal;
}
.monitor-table tbody tr:last-child td { border-bottom: 0; }
.monitor-row { cursor: pointer; transition: background .15s ease; }
.monitor-row:hover td, .monitor-row:focus-within td { background: #f8fbff; }
.mon-person { display: flex; align-items: center; gap: 9px; min-width: 0; }
.mon-person > span:last-child { min-width: 0; }
.mon-person strong { display: block; color: var(--mon-navy); font-size: 12px; font-weight: 700; line-height: 1.3; }
.mon-person small { display: block; max-width: 180px; overflow: hidden; color: var(--mon-muted); font-size: 11px; text-overflow: ellipsis; white-space: nowrap; }
.mon-avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  border-radius: 10px;
  background: linear-gradient(135deg, #dbeafe, #eff6ff);
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 800;
}
.mon-avatar.large { width: 44px; height: 44px; border-radius: 13px; font-size: 14px; }
.monitor-table code { color: #1e293b; font-size: 11px; background: #f1f5f9; padding: 3px 6px; border-radius: 6px; }
.mon-status-cell { display: inline-flex; align-items: center; gap: 7px; }
.mon-status-cell .mon-live-dot { width: 6px; height: 6px; }
.mon-remaining { font-variant-numeric: tabular-nums; font-weight: 750; }
.mon-remaining.ended, .mon-remaining.finished { color: var(--mon-muted); }
.mon-remaining.running { color: #1d4ed8; }
.mon-wrap { white-space: normal !important; }
.mon-score { color: #1d4ed8; font-weight: 700; }
.mon-muted { color: var(--mon-muted); font-size: 12px; }
.mon-dot { color: #cbd5e1; }

.mon-pagination {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 13px 20px;
  border-top: 1px solid var(--mon-line);
  color: var(--mon-muted);
  font-size: 12px;
}
.mon-pagination > div { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.mon-page-count { font-variant-numeric: tabular-nums; }

.mon-empty { display: flex; flex-direction: column; align-items: center; padding: 42px 20px; text-align: center; }
.mon-empty-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 46px;
  height: 46px;
  margin-bottom: 12px;
  border-radius: 14px;
  background: #eff6ff;
  color: var(--mon-primary);
}
.mon-empty strong { color: var(--mon-navy); font-size: 14px; }
.mon-empty p { max-width: 460px; margin: 5px 0 0; color: var(--mon-muted); font-size: 12px; line-height: 1.55; }
.monitor-skeleton-rows { display: grid; gap: 10px; padding: 16px 20px; }
.mon-skeleton {
  display: block;
  border-radius: 8px;
  background: linear-gradient(90deg, #f1f5f9 25%, #e2e8f0 50%, #f1f5f9 75%);
  background-size: 200% 100%;
  animation: monShimmer 1.3s linear infinite;
}
@keyframes monShimmer { to { background-position: -200% 0; } }
.mon-sk-icon { width: 34px; height: 34px; border-radius: 10px; }
.mon-sk-value { width: 54%; height: 26px; margin-top: 4px; }
.mon-sk-line { width: 82%; height: 10px; margin-top: 8px; }
.mon-sk-line.short { width: 56%; }
.mon-sk-row { height: 46px; }
.mon-spin { animation: monSpin .9s linear infinite; }
@keyframes monSpin { to { transform: rotate(360deg); } }

.policy-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 14px; padding: 16px 18px; }
.policy-grid > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; min-width: 0; padding-bottom: 8px; border-bottom: 1px dashed #e2e8f0; }
.policy-grid span { color: var(--mon-muted); font-size: 11px; font-weight: 650; }
.policy-grid strong { color: #1e293b; font-size: 11px; text-align: right; }
.policy-warning { margin: 0 18px 16px; padding: 10px 12px; border-left: 3px solid var(--mon-warn); border-radius: 0 8px 8px 0; background: #fffbeb; color: #92400e; font-size: 12px; font-style: italic; }

.incident-timeline { list-style: none; margin: 0; padding: 16px 20px 20px; }
.incident-item { position: relative; display: flex; gap: 13px; padding: 0 0 18px 0; }
.incident-item:not(:last-child)::before {
  content: "";
  position: absolute;
  top: 16px;
  bottom: 0;
  left: 5px;
  width: 1px;
  background: var(--mon-line);
}
.incident-dot { position: relative; z-index: 1; width: 11px; height: 11px; flex: 0 0 auto; margin-top: 3px; border: 2px solid #fff; border-radius: 50%; background: #94a3b8; box-shadow: 0 0 0 1px var(--mon-line); }
.incident-item.warning .incident-dot { background: var(--mon-warn); box-shadow: 0 0 0 1px #fcd34d; }
.incident-item.danger .incident-dot { background: var(--mon-danger); box-shadow: 0 0 0 1px #fca5a5; }
.incident-item.success .incident-dot { background: var(--mon-ok); box-shadow: 0 0 0 1px #86efac; }
.incident-item.info .incident-dot { background: var(--mon-primary); box-shadow: 0 0 0 1px #93c5fd; }
.incident-body { min-width: 0; flex: 1; }
.incident-top { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.incident-top strong { font-size: 12px; }
.incident-time { display: inline-flex; align-items: center; gap: 4px; color: var(--mon-muted); font-size: 11px; }
.incident-body p { margin: 6px 0 0; color: #334155; font-size: 12px; line-height: 1.5; }
.incident-meta { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; color: var(--mon-muted); font-size: 11px; }
.compact-timeline { padding: 0; }
.compact-timeline .incident-item { padding-bottom: 14px; }
.compact-timeline .incident-body p { font-size: 11px; }

.mon-modal-backdrop {
  position: fixed;
  inset: 0;
  z-index: 200;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 20px;
  background: rgba(15, 23, 42, .55);
  backdrop-filter: blur(3px);
  animation: monFade .18s ease;
}
@keyframes monFade { from { opacity: 0; } to { opacity: 1; } }
.mon-modal {
  width: min(940px, 100%);
  max-height: calc(100dvh - 40px);
  display: flex;
  flex-direction: column;
  border: 1px solid var(--mon-line);
  border-radius: 18px;
  background: #fff;
  box-shadow: 0 30px 80px rgba(15, 23, 42, .28);
  overflow: hidden;
}
.mon-modal-head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 16px 20px;
  border-bottom: 1px solid var(--mon-line);
  background: linear-gradient(180deg, #fff, #f8fbff);
}
.mon-modal-head h3 { margin: 0; font-size: 17px; font-weight: 750; letter-spacing: -.02em; }
.mon-modal-head p { margin: 2px 0 0; color: var(--mon-muted); font-size: 12px; }
.mon-modal-body { overflow-y: auto; padding: 18px 20px 22px; }
.mon-detail-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.mon-detail-card { min-width: 0; padding: 14px; border: 1px solid var(--mon-line); border-radius: 12px; background: #fbfdff; }
.mon-detail-card h4, .mon-modal-section h4 { display: flex; align-items: center; gap: 7px; margin: 0 0 10px; font-size: 12px; font-weight: 750; color: #0f172a; }
.mon-detail-card h4 svg, .mon-modal-section h4 svg { color: var(--mon-primary); }
.mon-detail-card dl { display: grid; gap: 7px; margin: 0; }
.mon-detail-card dl > div { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
.mon-detail-card dt { color: var(--mon-muted); font-size: 11px; }
.mon-detail-card dd { margin: 0; color: #1e293b; font-size: 11px; font-weight: 650; text-align: right; }
.mon-progress { height: 7px; margin-bottom: 8px; border-radius: 999px; background: #e2e8f0; overflow: hidden; }
.mon-progress span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #2563eb, #60a5fa); transition: width .4s ease; }
.mon-termination { display: flex; align-items: flex-start; gap: 6px; margin: 10px 0 0; padding: 8px 10px; border: 1px solid #fecaca; border-radius: 8px; background: #fef2f2; color: #b91c1c; font-size: 11px; }
.mon-termination svg { flex: 0 0 auto; margin-top: 1px; }
.mon-modal-section { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--mon-line); }
.mon-mini-list { list-style: none; margin: 0; padding: 0; display: grid; gap: 8px; }
.mon-mini-list li { padding: 9px 11px; border: 1px solid var(--mon-line); border-radius: 9px; background: #fbfdff; }
.mon-mini-list li > span { display: block; margin-top: 4px; color: var(--mon-muted); font-size: 11px; }
.mon-mini-list li p { margin: 4px 0 0; color: #334155; font-size: 11px; }

@media (max-width: 1180px) {
  .monitor-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .monitor-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .monitor-table th, .monitor-table td { padding: 10px; }
  .mon-person small { max-width: 130px; }
}
/* The live session list always uses readable cards: ten columns cannot fit a
   teacher's container without hiding the status fields behind a scrollbar. */
.monitor-table-wrap { overflow-x: visible; }
.monitor-table:not(.compact-table), .monitor-table:not(.compact-table) tbody,
.monitor-table:not(.compact-table) tr, .monitor-table:not(.compact-table) td { display: block; width: 100%; }
.monitor-table:not(.compact-table) thead { display: none; }
.monitor-table:not(.compact-table) tbody {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 12px;
  padding: 14px;
}
.monitor-table:not(.compact-table) tr {
  margin: 0;
  padding: 12px 14px 14px;
  border: 1px solid var(--mon-line);
  border-radius: 12px;
  background: #fff;
  transition: border-color .2s ease, box-shadow .2s ease;
}
.monitor-table:not(.compact-table) tr:hover,
.monitor-table:not(.compact-table) tr:focus-within { border-color: #93c5fd; box-shadow: 0 6px 18px rgba(37, 99, 235, .08); }
.monitor-table:not(.compact-table) tbody tr:last-child { border-bottom: 1px solid var(--mon-line); }
.monitor-table:not(.compact-table) td {
  display: grid;
  grid-template-columns: minmax(105px, 32%) minmax(0, 1fr);
  align-items: start;
  gap: 8px;
  padding: 6px 0;
  border: 0;
  white-space: normal;
}
.monitor-table:not(.compact-table) td::before {
  content: attr(data-label);
  color: var(--mon-muted);
  font-size: 10px;
  font-weight: 750;
  letter-spacing: .03em;
  text-transform: uppercase;
}
.monitor-table:not(.compact-table) td[data-label="Student profile"] { padding-top: 2px; }
.monitor-table:not(.compact-table) td[data-label="Actions"] { padding-top: 10px; }
.monitor-table:not(.compact-table) td[data-label="Actions"] .btn { width: 100%; justify-content: center; }
.mon-person small { max-width: none; white-space: normal; }
.mon-pagination { padding: 12px; }
@media (min-width: 1181px) {
  .monitor-table:not(.compact-table) tbody { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 900px) {
  .monitor-header { margin-bottom: 16px; }
  .monitor-header-actions { width: 100%; }
  .monitor-toolbar { padding: 12px; }
  .monitor-search { flex: 1 1 100%; }
  .monitor-select { flex: 1 1 calc(50% - 5px); }
  .policy-grid { grid-template-columns: minmax(0, 1fr); }
  .mon-detail-grid { grid-template-columns: minmax(0, 1fr); }
  .incident-timeline { padding: 14px 12px 18px; }
  .mon-modal-backdrop { padding: 0; }
  .mon-modal { width: 100%; max-height: 100dvh; height: 100dvh; border: 0; border-radius: 0; }
  .mon-modal-head, .mon-modal-body { padding-left: 14px; padding-right: 14px; }
}
@media (max-width: 520px) {
  .monitor-stats { grid-template-columns: minmax(0, 1fr); }
  .monitor-select { flex: 1 1 100%; }
  .monitor-stat { padding: 13px 14px; }
  .monitor-table td { grid-template-columns: minmax(90px, 35%) minmax(0, 1fr); }
  .incident-top { gap: 5px; }
  .incident-time { width: 100%; }
  .monitor-header h2 { font-size: 24px; }
}
@media (prefers-reduced-motion: reduce) {
  .monitoring-dashboard *, .monitoring-dashboard *::before, .monitoring-dashboard *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}

/* Header / navbar â€” the existing Shell header, restyled as a premium SaaS bar.
   It keeps every original tab, role rule and logout action. */
.topbar {
  --hdr-navy: #14213d;
  --hdr-blue: #2563eb;
  --hdr-soft: #eff6ff;
  --hdr-line: #e2e8f0;
  --hdr-muted: #64748b;
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  z-index: 40;
  width: 100%;
  overflow: visible;
  background: rgba(255, 255, 255, .97);
  color: #1e293b;
  border-bottom: 1px solid var(--hdr-line);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .04), 0 10px 28px -22px rgba(20, 33, 61, .55);
  backdrop-filter: blur(12px);
}
.topbar::before {
  content: "";
  position: absolute;
  inset: 0 0 auto;
  height: 3px;
  background: linear-gradient(90deg, var(--hdr-navy), var(--hdr-blue));
}
.topbar-inner {
  max-width: 1200px;
  min-height: 72px;
  margin: 0 auto;
  padding: 0 28px;
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 22px;
}
.topbar button::after {
  background: linear-gradient(105deg, transparent 15%, rgba(255, 255, 255, .35) 43%, rgba(37, 99, 235, .18) 50%, rgba(255, 255, 255, .35) 57%, transparent 85%);
}
.topbar button:focus-visible {
  outline: 3px solid rgba(37, 99, 235, .28);
  outline-offset: 2px;
}

.brand {
  display: inline-flex;
  align-items: center;
  gap: 11px;
  min-width: 0;
  color: var(--hdr-navy);
}
.brand-mark {
  flex: 0 0 auto;
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  border-radius: 11px;
  background: var(--hdr-navy);
  color: #fff;
  box-shadow: 0 6px 14px -8px rgba(20, 33, 61, .8);
}
.brand-copy { display: flex; flex-direction: column; min-width: 0; }
.brand-copy strong {
  font-size: 16px;
  line-height: 1.2;
  font-weight: 750;
  letter-spacing: -.015em;
  white-space: nowrap;
}
.brand-copy small {
  margin-top: 2px;
  color: var(--hdr-muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .07em;
  text-transform: uppercase;
  white-space: nowrap;
}

.topnav {
  justify-self: center;
  display: flex;
  align-items: center;
  gap: 4px;
  min-width: 0;
  margin: 0;
  padding: 4px;
  border: 1px solid var(--hdr-line);
  border-radius: 12px;
  background: #f8fafc;
  box-shadow: inset 0 1px 0 #fff;
}
.topnav button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-width: 0;
  min-height: 38px;
  padding: 7px 12px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--hdr-muted);
  font-size: 12.5px;
  font-weight: 650;
  white-space: nowrap;
  transition: background .2s ease, color .2s ease, box-shadow .2s ease, transform .2s ease;
}
.topnav button svg { flex: 0 0 auto; opacity: .9; }
.topnav button:hover { background: var(--hdr-soft); color: #1d4ed8; transform: translateY(-1px); }
.topnav button:active { transform: translateY(0) scale(.98); }
.topnav button.active {
  background: #fff;
  color: #1d4ed8;
  box-shadow: 0 1px 3px rgba(15, 23, 42, .1), inset 0 0 0 1px rgba(37, 99, 235, .18);
}
.topnav button.active svg { opacity: 1; }

.topbar-actions {
  justify-self: end;
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}
.header-popover { position: relative; }
.icon-btn {
  width: 38px;
  height: 38px;
  display: grid;
  place-items: center;
  border: 1px solid var(--hdr-line);
  border-radius: 11px;
  background: #fff;
  color: #475569;
  transition: background .2s ease, border-color .2s ease, color .2s ease, transform .2s ease;
}
.icon-btn:hover,
.icon-btn[aria-expanded="true"] {
  background: var(--hdr-soft);
  border-color: #bfdbfe;
  color: var(--hdr-blue);
  transform: translateY(-1px);
}
.profile-trigger {
  display: flex;
  align-items: center;
  gap: 9px;
  min-height: 38px;
  padding: 3px 8px 3px 3px;
  border: 1px solid transparent;
  border-radius: 11px;
  background: transparent;
  color: #1e293b;
  transition: background .2s ease, border-color .2s ease;
}
.profile-trigger:hover,
.profile-trigger[aria-expanded="true"] {
  background: #f8fafc;
  border-color: var(--hdr-line);
}
.avatar {
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--hdr-soft);
  color: #1d4ed8;
  font-size: 12px;
  font-weight: 800;
}
.avatar.large { width: 38px; height: 38px; border-radius: 12px; font-size: 13px; }
.profile-meta { display: flex; flex-direction: column; align-items: flex-start; min-width: 0; }
.profile-meta strong {
  max-width: 132px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 700;
  line-height: 1.2;
}
.profile-meta small {
  margin-top: 2px;
  color: var(--hdr-muted);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: .05em;
  text-transform: uppercase;
}
.profile-chevron { flex: 0 0 auto; color: #94a3b8; transition: transform .2s ease; }
.profile-trigger[aria-expanded="true"] .profile-chevron { transform: rotate(180deg); }
.menu-toggle { display: none; }

.header-menu {
  position: absolute;
  top: calc(100% + 10px);
  right: 0;
  z-index: 60;
  width: 248px;
  padding: 8px;
  border: 1px solid var(--hdr-line);
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 18px 45px -20px rgba(15, 23, 42, .38), 0 4px 12px -8px rgba(37, 99, 235, .3);
  animation: headerMenuIn .18s ease both;
}
.notice-menu { width: 268px; }
.menu-heading {
  padding: 8px 10px 4px;
  color: var(--hdr-navy);
  font-size: 12px;
  font-weight: 800;
  letter-spacing: .03em;
  text-transform: uppercase;
}
.menu-note { margin: 0; padding: 4px 10px 10px; color: var(--hdr-muted); font-size: 12px; line-height: 1.55; }
.menu-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  padding: 10px;
  border-radius: 10px;
  background: #f8fafc;
}
.menu-head div { min-width: 0; }
.menu-head strong,
.menu-head small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.menu-head strong { color: var(--hdr-navy); font-size: 13px; font-weight: 750; }
.menu-head small { margin-top: 2px; color: var(--hdr-muted); font-size: 11px; }
.header-role {
  display: inline-block;
  padding: 3px 9px;
  border: 1px solid #bfdbfe;
  border-radius: 999px;
  background: var(--hdr-soft);
  color: #1d4ed8;
  font-size: 10px;
  font-weight: 750;
  letter-spacing: .04em;
  text-transform: uppercase;
}
.menu-role { display: block; width: max-content; margin: 9px 8px 5px; }
.menu-divider { height: 1px; margin: 6px 4px; background: var(--hdr-line); }
.menu-action {
  display: flex;
  align-items: center;
  gap: 9px;
  width: 100%;
  min-height: 40px;
  padding: 9px 10px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: #334155;
  font-size: 13px;
  font-weight: 650;
  text-align: left;
  transition: background .2s ease, color .2s ease;
}
.menu-action svg { color: var(--hdr-muted); }
.menu-action:hover { background: var(--hdr-soft); color: #1d4ed8; }
.menu-action:hover svg { color: #2563eb; }
.menu-action.danger:hover { background: #fef2f2; color: #dc2626; }
.menu-action.danger:hover svg { color: #dc2626; }
@keyframes headerMenuIn {
  from { opacity: 0; transform: translateY(-8px); }
  to { opacity: 1; transform: translateY(0); }
}

@media (max-width: 960px) {
  :root { --header-h: 68px; }
  .topbar-inner {
    min-height: var(--header-h);
    grid-template-columns: auto minmax(0, 1fr) auto;
    gap: 12px;
    padding: 0 16px;
  }
  .brand-copy small { display: none; }
  .brand-copy strong { font-size: 15px; }
  .profile-meta { display: none; }
  .profile-chevron { display: none; }
  .profile-trigger { padding: 3px; }
  .menu-toggle {
    display: grid;
    place-items: center;
    width: 38px;
    height: 38px;
    border: 1px solid var(--hdr-line);
    border-radius: 11px;
    background: #fff;
    color: var(--hdr-navy);
    transition: background .2s ease, border-color .2s ease, color .2s ease;
  }
  .menu-toggle[aria-expanded="true"] { background: var(--hdr-soft); border-color: #bfdbfe; color: var(--hdr-blue); }
  .topnav {
    position: absolute;
    top: calc(100% + 8px);
    left: 16px;
    right: 16px;
    justify-self: stretch;
    display: grid;
    gap: 4px;
    max-height: calc(100dvh - var(--header-h) - 24px);
    overflow-y: auto;
    padding: 8px;
    border: 1px solid var(--hdr-line);
    border-radius: 14px;
    background: #fff;
    box-shadow: 0 20px 45px -22px rgba(15, 23, 42, .45);
    opacity: 0;
    visibility: hidden;
    transform: translateY(-8px);
    pointer-events: none;
    transition: opacity .22s ease, transform .22s ease, visibility .22s ease;
  }
  .topnav.open { opacity: 1; visibility: visible; transform: translateY(0); pointer-events: auto; }
  .topnav button {
    width: 100%;
    min-height: 44px;
    justify-content: flex-start;
    padding: 10px 12px;
    font-size: 14px;
  }
  .topnav button:hover { transform: none; }
  .container { padding-top: calc(16px + var(--header-h)); }
}
@media (max-width: 640px) {
  :root { --header-h: 64px; }
  .topbar-inner { gap: 8px; padding: 0 12px; }
  .brand { gap: 8px; }
  .brand-mark { width: 34px; height: 34px; border-radius: 10px; }
  .brand-mark svg { width: 18px; height: 18px; }
  .brand-copy strong { font-size: 14px; }
  .topbar-actions { gap: 6px; }
  .icon-btn, .menu-toggle { width: 36px; height: 36px; border-radius: 10px; }
  .icon-btn svg, .menu-toggle svg { width: 17px; height: 17px; }
  .avatar { width: 30px; height: 30px; border-radius: 9px; }
  .topnav { left: 12px; right: 12px; }
  .header-menu { width: min(260px, calc(100vw - 24px)); }
  .notice-menu { right: -4px; }
  .container { padding: calc(14px + var(--header-h)) 12px 40px; }
}
@media (prefers-reduced-motion: reduce) {
  .topbar *, .topbar *::before, .topbar *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}

/* Student Tests â€” the existing StudentTests component as a unified,
   responsive My Tests dashboard. Everything comes from /api/tests. */
.student-tests {
  --st-navy: #14213d;
  --st-blue: #2563eb;
  --st-soft: #eff6ff;
  --st-bg: #f8fafc;
  --st-ink: #1e293b;
  --st-muted: #64748b;
  --st-line: #e2e8f0;
  --st-green: #16a34a;
  --st-amber: #d97706;
  color: var(--st-ink);
}
.student-tests button:focus-visible,
.student-tests input:focus-visible {
  outline: 3px solid rgba(37, 99, 235, .25);
  outline-offset: 2px;
}
.student-tests button::after {
  background: linear-gradient(105deg, transparent 15%, rgba(255, 255, 255, .35) 43%, rgba(37, 99, 235, .18) 50%, rgba(255, 255, 255, .35) 57%, transparent 85%);
}
.st-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 24px;
  border: 1px solid var(--st-line);
  border-radius: 18px;
  background: linear-gradient(135deg, #ffffff 0%, var(--st-bg) 100%);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 14px 30px -26px rgba(20, 33, 61, .45);
}
.st-hero-copy { min-width: 0; }
.st-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--st-blue);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: .06em;
  text-transform: uppercase;
}
.st-hero h2 {
  margin: 6px 0 4px;
  color: var(--st-navy);
  font-size: clamp(24px, 3vw, 30px);
  font-weight: 800;
  letter-spacing: -.02em;
  line-height: 1.2;
}
.st-hero p { margin: 0; color: var(--st-muted); font-size: 13.5px; line-height: 1.6; }
.st-hero-icon {
  flex: 0 0 auto;
  width: 56px;
  height: 56px;
  display: grid;
  place-items: center;
  border: 1px solid #bfdbfe;
  border-radius: 16px;
  background: var(--st-soft);
  color: var(--st-blue);
}

.st-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-top: 18px; }
.st-stat {
  position: relative;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--st-line);
  border-radius: 14px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 10px 24px -22px rgba(20, 33, 61, .4);
  transition: transform .2s ease, box-shadow .2s ease, border-color .2s ease;
}
.st-stat:hover { transform: translateY(-2px); border-color: #bfdbfe; box-shadow: 0 10px 24px -18px rgba(37, 99, 235, .45); }
.st-stat-icon {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--st-soft);
  color: var(--st-blue);
}
.st-stat.green .st-stat-icon { background: #dcfce7; color: var(--st-green); }
.st-stat.amber .st-stat-icon { background: #fef3c7; color: var(--st-amber); }
.st-stat.navy .st-stat-icon { background: #e2e8f0; color: var(--st-navy); }
.st-stat-label {
  display: block;
  max-width: calc(100% - 40px);
  color: var(--st-muted);
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: .05em;
  text-transform: uppercase;
}
.st-stat-value { display: block; margin-top: 8px; color: var(--st-navy); font-size: 26px; line-height: 1.1; font-weight: 800; }

.st-toolbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; margin-top: 20px; }
.st-tabs {
  display: inline-flex;
  gap: 4px;
  padding: 4px;
  border: 1px solid var(--st-line);
  border-radius: 12px;
  background: var(--st-bg);
}
.st-tabs button {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  min-height: 36px;
  padding: 7px 12px;
  border: 0;
  border-radius: 9px;
  background: transparent;
  color: var(--st-muted);
  font-size: 13px;
  font-weight: 650;
  white-space: nowrap;
  transition: background .2s ease, color .2s ease, box-shadow .2s ease;
}
.st-tabs button:hover { color: #1d4ed8; background: var(--st-soft); }
.st-tabs button.active { background: #fff; color: #1d4ed8; box-shadow: 0 1px 3px rgba(15, 23, 42, .1), inset 0 0 0 1px rgba(37, 99, 235, .15); }
.st-tabs button span {
  min-width: 20px;
  padding: 1px 6px;
  border-radius: 999px;
  background: var(--st-line);
  color: #475569;
  font-size: 10px;
  font-weight: 800;
  text-align: center;
}
.st-tabs button.active span { background: #dbeafe; color: #1d4ed8; }
.st-search {
  position: relative;
  flex: 1 1 260px;
  max-width: 360px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid var(--st-line);
  border-radius: 11px;
  background: #fff;
  color: #94a3b8;
  transition: border-color .2s ease, box-shadow .2s ease;
}
.st-search:focus-within { border-color: var(--st-blue); box-shadow: 0 0 0 4px rgba(37, 99, 235, .12); }
.st-search input { min-width: 0; width: 100%; padding: 10px 0; border: 0; outline: 0; background: transparent; color: var(--st-ink); font-size: 13px; }
.st-search input::placeholder { color: #94a3b8; }
.st-search input::-webkit-search-cancel-button { display: none; }
.st-clear { display: grid; place-items: center; padding: 4px; border: 0; border-radius: 6px; background: transparent; color: #94a3b8; }
.st-clear:hover { color: #dc2626; background: #fef2f2; }

.st-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(290px, 1fr)); gap: 16px; margin-top: 16px; }
.st-card,
.st-skeleton {
  min-width: 0;
  padding: 18px;
  border: 1px solid var(--st-line);
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 12px 28px -24px rgba(20, 33, 61, .45);
  transition: transform .22s ease, box-shadow .22s ease, border-color .22s ease;
}
.st-card { display: flex; flex-direction: column; }
.st-card:hover { transform: translateY(-3px); border-color: #bfdbfe; box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 18px 36px -24px rgba(37, 99, 235, .55); }
.st-card-top { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
.st-status { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }
.st-status.available { border: 1px solid #bfdbfe; background: var(--st-soft); color: #1d4ed8; }
.st-status.completed { border: 1px solid #bbf7d0; background: #dcfce7; color: #15803d; }
.st-card-subject { display: inline-flex; align-items: center; gap: 5px; color: var(--st-muted); font-size: 11.5px; font-weight: 650; }
.st-card h3 { margin: 14px 0 6px; color: var(--st-navy); font-size: 17px; line-height: 1.35; font-weight: 750; }
.st-desc {
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  margin: 0 0 12px;
  color: var(--st-muted);
  font-size: 12.5px;
  line-height: 1.55;
}
.st-meta { display: flex; flex-wrap: wrap; gap: 8px 14px; margin-bottom: 14px; }
.st-meta span { display: inline-flex; align-items: center; gap: 5px; color: #475569; font-size: 11.5px; }
.st-meta svg { color: var(--st-blue); }
.st-score { margin: 4px 0 14px; padding: 12px; border: 1px solid var(--st-line); border-radius: 12px; background: var(--st-bg); }
.st-score-main { display: flex; align-items: center; gap: 8px; }
.st-score-main svg { color: var(--st-green); }
.st-score-main strong { color: var(--st-navy); font-size: 20px; line-height: 1; }
.st-score-main span { color: var(--st-muted); font-size: 12px; }
.st-score-bar { height: 6px; margin-top: 9px; border-radius: 999px; background: var(--st-line); overflow: hidden; }
.st-score-bar span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--st-blue), var(--st-green)); transition: width .35s ease; }
.st-available-note { margin: 4px 0 14px; padding: 10px 12px; border: 1px dashed #bfdbfe; border-radius: 10px; background: #f8fbff; color: var(--st-muted); font-size: 12px; line-height: 1.5; }
.st-actions { display: flex; margin-top: auto; }
.st-actions .btn { display: inline-flex; align-items: center; justify-content: center; gap: 7px; width: 100%; }

.st-skeleton { position: relative; overflow: hidden; }
.st-skeleton::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .75), transparent);
  transform: translateX(-100%);
  animation: stShimmer 1.4s ease infinite;
}
.st-sk-line { height: 12px; margin-bottom: 10px; border-radius: 6px; background: var(--st-line); }
.st-sk-line.short { width: 45%; }
.st-sk-line.wide { width: 72%; height: 16px; }
.st-sk-block { height: 64px; margin-top: 14px; border-radius: 12px; background: #f1f5f9; }
@keyframes stShimmer { to { transform: translateX(100%); } }

.st-empty { margin-top: 16px; padding: 48px 20px; text-align: center; border: 1px dashed var(--st-line); border-radius: 16px; background: #fff; }
.st-empty-icon { width: 52px; height: 52px; margin: 0 auto 14px; display: grid; place-items: center; border: 1px solid #bfdbfe; border-radius: 16px; background: var(--st-soft); color: var(--st-blue); }
.st-empty strong { display: block; color: var(--st-navy); font-size: 16px; }
.st-empty p { margin: 6px auto 0; max-width: 360px; color: var(--st-muted); font-size: 13px; line-height: 1.55; }

@media (max-width: 900px) {
  .st-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .st-hero { padding: 20px; }
}
@media (max-width: 640px) {
  .st-hero-icon { display: none; }
  .st-toolbar { align-items: stretch; }
  .st-tabs { width: 100%; justify-content: space-between; }
  .st-tabs button { flex: 1; justify-content: center; padding: 7px 8px; }
  .st-search { width: 100%; max-width: none; }
  .st-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 420px) {
  .st-stats { grid-template-columns: minmax(0, 1fr); }
  .st-tabs button { gap: 4px; font-size: 12px; }
}
@media (prefers-reduced-motion: reduce) {
  .student-tests *, .student-tests *::before, .student-tests *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}

/* My Scores â€” the existing MyScores component as a responsive performance
   dashboard. All values come from /api/tests/mine/all. */
.my-scores {
  --ms-navy: #14213d;
  --ms-blue: #2563eb;
  --ms-soft: #eff6ff;
  --ms-bg: #f8fafc;
  --ms-white: #ffffff;
  --ms-ink: #1e293b;
  --ms-muted: #64748b;
  --ms-line: #e2e8f0;
  --ms-green: #16a34a;
  --ms-orange: #d97706;
  --ms-red: #dc2626;
  color: var(--ms-ink);
}
.my-scores label { margin: 0; }
.my-scores button:focus-visible,
.my-scores input:focus-visible,
.my-scores select:focus-visible {
  outline: 3px solid rgba(37, 99, 235, .25);
  outline-offset: 2px;
}
.my-scores button::after {
  background: linear-gradient(105deg, transparent 15%, rgba(255, 255, 255, .35) 43%, rgba(37, 99, 235, .18) 50%, rgba(255, 255, 255, .35) 57%, transparent 85%);
}

.ms-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 24px;
  border: 1px solid var(--ms-line);
  border-radius: 18px;
  background: linear-gradient(135deg, #ffffff 0%, var(--ms-bg) 100%);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 14px 30px -26px rgba(20, 33, 61, .45);
}
.ms-hero-copy { min-width: 0; }
.ms-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ms-blue);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: .06em;
  text-transform: uppercase;
}
.ms-hero h2 {
  margin: 6px 0 4px;
  color: var(--ms-navy);
  font-size: clamp(24px, 3vw, 30px);
  font-weight: 800;
  letter-spacing: -.02em;
  line-height: 1.2;
  text-align: left;
}
.ms-hero p { margin: 0; color: var(--ms-muted); font-size: 13.5px; line-height: 1.6; }
.ms-hero-icon {
  flex: 0 0 auto;
  width: 56px;
  height: 56px;
  display: grid;
  place-items: center;
  border: 1px solid #bfdbfe;
  border-radius: 16px;
  background: var(--ms-soft);
  color: var(--ms-blue);
}

.ms-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-top: 18px; }
.ms-stat {
  position: relative;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--ms-line);
  border-radius: 14px;
  background: var(--ms-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 10px 24px -22px rgba(20, 33, 61, .4);
  transition: transform .2s ease, box-shadow .2s ease, border-color .2s ease;
}
.ms-stat:hover { transform: translateY(-2px); border-color: #bfdbfe; box-shadow: 0 10px 24px -18px rgba(37, 99, 235, .45); }
.ms-stat-icon {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--ms-soft);
  color: var(--ms-blue);
}
.ms-stat.navy .ms-stat-icon { background: #e2e8f0; color: var(--ms-navy); }
.ms-stat.green .ms-stat-icon { background: #dcfce7; color: var(--ms-green); }
.ms-stat.amber .ms-stat-icon { background: #fef3c7; color: var(--ms-orange); }
.ms-stat-label {
  display: block;
  max-width: calc(100% - 40px);
  color: var(--ms-muted);
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: .05em;
  text-transform: uppercase;
}
.ms-stat-value { display: block; margin-top: 8px; color: var(--ms-navy); font-size: 26px; line-height: 1.1; font-weight: 800; }
.ms-stat-note { display: block; margin-top: 4px; color: var(--ms-muted); font-size: 10.5px; }

.ms-overview {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.15fr);
  gap: 22px;
  margin-top: 16px;
  padding: 22px 24px;
  border-radius: 18px;
  background: linear-gradient(135deg, var(--ms-navy), #1d335c);
  color: #fff;
  box-shadow: 0 12px 30px -22px rgba(20, 33, 61, .8);
}
.ms-overview-label { color: #bfdbfe; font-size: 11px; font-weight: 750; letter-spacing: .06em; text-transform: uppercase; }
.ms-overview-value { margin: 4px 0 6px; font-size: 42px; line-height: 1; font-weight: 850; letter-spacing: -.03em; }
.ms-indicator {
  display: inline-flex;
  align-items: center;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 750;
}
.ms-indicator.hi { background: rgba(22, 163, 74, .18); color: #bbf7d0; }
.ms-indicator.mid { background: rgba(217, 119, 6, .18); color: #fed7aa; }
.ms-indicator.lo { background: rgba(220, 38, 38, .18); color: #fecaca; }
.ms-indicator.neutral { background: rgba(226, 232, 240, .14); color: #e2e8f0; }
.ms-overview-main p { margin: 10px 0 0; color: #cbd5e1; font-size: 12px; line-height: 1.55; }
.ms-overview-side { align-self: center; min-width: 0; padding: 16px; border: 1px solid rgba(255, 255, 255, .14); border-radius: 14px; background: rgba(255, 255, 255, .06); }
.ms-progress-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 12px; color: #e2e8f0; }
.ms-progress-head strong { color: #fff; font-size: 15px; }
.ms-progress { height: 9px; margin-top: 9px; border-radius: 999px; background: rgba(255, 255, 255, .16); overflow: hidden; }
.ms-progress span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, #60a5fa, #22c55e); transition: width .35s ease; }
.ms-overview-facts { display: flex; flex-wrap: wrap; gap: 8px 18px; margin-top: 14px; }
.ms-overview-facts span { display: inline-flex; align-items: center; gap: 6px; color: #dbeafe; font-size: 11.5px; }

.ms-toolbar { display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px; margin-top: 20px; }
.ms-search {
  flex: 1 1 260px;
  max-width: 360px;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 0 10px;
  border: 1px solid var(--ms-line);
  border-radius: 11px;
  background: var(--ms-white);
  color: #94a3b8;
  transition: border-color .2s ease, box-shadow .2s ease;
}
.ms-search:focus-within { border-color: var(--ms-blue); box-shadow: 0 0 0 4px rgba(37, 99, 235, .12); }
.ms-search input { min-width: 0; width: 100%; padding: 10px 0; border: 0; outline: 0; background: transparent; color: var(--ms-ink); font-size: 13px; }
.ms-search input::placeholder { color: #94a3b8; }
.ms-search input::-webkit-search-cancel-button { display: none; }
.ms-clear-icon { display: grid; place-items: center; padding: 4px; border: 0; border-radius: 6px; background: transparent; color: #94a3b8; }
.ms-clear-icon:hover { color: var(--ms-red); background: #fef2f2; }
.ms-field { flex: 0 1 160px; min-width: 0; }
.ms-field > span {
  display: block;
  margin-bottom: 5px;
  color: var(--ms-muted);
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: .04em;
  text-transform: uppercase;
}
.ms-field select { width: 100%; padding: 9px 10px; border: 1px solid var(--ms-line); border-radius: 10px; background: var(--ms-white); color: var(--ms-ink); font-size: 12.5px; }
.ms-field select:focus { border-color: var(--ms-blue); box-shadow: 0 0 0 4px rgba(37, 99, 235, .12); }
.ms-clear {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 8px 12px;
  border: 1px solid var(--ms-line);
  border-radius: 10px;
  background: var(--ms-white);
  color: var(--ms-muted);
  font-size: 12px;
  font-weight: 700;
  cursor: pointer;
  transition: color .2s ease, border-color .2s ease, background .2s ease;
}
.ms-clear:hover:not(:disabled) { border-color: #bfdbfe; background: var(--ms-soft); color: #1d4ed8; }
.ms-clear:disabled { opacity: .5; cursor: not-allowed; }

.ms-table-wrap {
  margin-top: 16px;
  border: 1px solid var(--ms-line);
  border-radius: 16px;
  background: var(--ms-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 12px 28px -24px rgba(20, 33, 61, .45);
  overflow: visible;
}
.ms-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12.5px; }
.ms-table th:nth-child(1) { width: 27%; }
.ms-table th:nth-child(2) { width: 12%; }
.ms-table th:nth-child(3) { width: 14%; }
.ms-table th:nth-child(4) { width: 18%; }
.ms-table th:nth-child(5) { width: 15%; }
.ms-table th:nth-child(6) { width: 14%; }
.ms-table th,
.ms-table td { padding: 12px 14px; border-bottom: 1px solid var(--ms-line); text-align: left; white-space: normal; vertical-align: middle; overflow-wrap: anywhere; }
.ms-table th { background: var(--ms-soft); color: var(--ms-navy); font-size: 10.5px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }
.ms-table tbody tr:last-child td { border-bottom: 0; }
.ms-table tbody tr:hover td { background: #f8fbff; }
.ms-test-name { color: var(--ms-navy); font-weight: 750; line-height: 1.35; }
.ms-test-subject { margin-top: 3px; color: var(--ms-muted); font-size: 11px; }
.ms-score { color: var(--ms-navy); white-space: nowrap; }
.ms-inline-bar { display: block; width: 54px; height: 5px; margin-top: 6px; border-radius: 999px; background: var(--ms-line); overflow: hidden; }
.ms-inline-bar > span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--ms-blue), var(--ms-green)); }
.ms-date { display: inline-flex; align-items: center; gap: 5px; color: var(--ms-muted); font-size: 11.5px; }
.ms-badge { display: inline-flex; align-items: center; gap: 5px; padding: 4px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; white-space: nowrap; }
.ms-badge.pass { border: 1px solid #bbf7d0; background: #dcfce7; color: #15803d; }
.ms-badge.fail { border: 1px solid #fecaca; background: #fee2e2; color: #b91c1c; }
.ms-badge.neutral { border: 1px solid var(--ms-line); background: var(--ms-bg); color: var(--ms-muted); }
.ms-view { display: inline-flex; align-items: center; justify-content: center; gap: 6px; width: 100%; white-space: nowrap; background: var(--ms-soft); color: #1d4ed8; }
.ms-view:hover { background: #dbeafe; }
.ms-mobile-list { display: none; }

.ms-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; margin-top: 16px; }
.ms-skeleton { min-height: 142px; padding: 16px; border: 1px solid var(--ms-line); border-radius: 14px; background: var(--ms-white); }
.ms-sk-line { height: 12px; margin-bottom: 10px; border-radius: 6px; background: var(--ms-line); }
.ms-sk-line.short { width: 42%; }
.ms-sk-line.wide { width: 78%; height: 16px; }
.ms-sk-line.medium { width: 60%; }
.ms-skeleton::after {
  content: "";
  display: block;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .75), transparent);
  animation: msShimmer 1.4s ease infinite;
}
@keyframes msShimmer { from { transform: translateX(-100%); } to { transform: translateX(100%); } }

.ms-empty { margin-top: 16px; padding: 48px 20px; text-align: center; border: 1px dashed var(--ms-line); border-radius: 16px; background: var(--ms-white); }
.ms-empty-icon { width: 52px; height: 52px; margin: 0 auto 14px; display: grid; place-items: center; border: 1px solid #bfdbfe; border-radius: 16px; background: var(--ms-soft); color: var(--ms-blue); }
.ms-empty strong { display: block; color: var(--ms-navy); font-size: 16px; }
.ms-empty p { margin: 6px auto 0; max-width: 420px; color: var(--ms-muted); font-size: 13px; line-height: 1.55; }
.ms-empty-action { display: inline-flex; align-items: center; gap: 6px; margin-top: 14px; }

@media (max-width: 900px) {
  .ms-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .ms-overview { grid-template-columns: minmax(0, 1fr); gap: 16px; }
  .ms-hero { padding: 20px; }
}
@media (max-width: 760px) {
  .ms-table-wrap { display: none; }
  .ms-mobile-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; margin-top: 16px; }
  .ms-result-card { min-width: 0; padding: 16px; border: 1px solid var(--ms-line); border-radius: 14px; background: var(--ms-white); box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 12px 28px -24px rgba(20, 33, 61, .45); }
  .ms-result-top { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
  .ms-result-title { color: var(--ms-navy); font-size: 15px; font-weight: 750; line-height: 1.35; overflow-wrap: anywhere; }
  .ms-result-score { display: flex; align-items: baseline; gap: 8px; margin-top: 12px; }
  .ms-result-score strong { font-size: 22px; }
  .ms-result-score span { color: var(--ms-muted); font-size: 12px; }
  .ms-result-meta { display: flex; align-items: center; gap: 6px; margin: 10px 0 12px; color: var(--ms-muted); font-size: 11.5px; }
  .ms-result-card .ms-view { width: 100%; }
}
@media (max-width: 640px) {
  .ms-hero-icon { display: none; }
  .ms-search { max-width: none; }
  .ms-field { flex: 1 1 140px; }
  .ms-grid { grid-template-columns: minmax(0, 1fr); }
}
@media (max-width: 420px) {
  .ms-stats { grid-template-columns: minmax(0, 1fr); }
  .ms-field { flex: 1 1 100%; }
  .ms-clear { width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .my-scores *, .my-scores *::before, .my-scores *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}

/* Leaderboard â€” the existing Leaderboard component as a modern ranking
   dashboard. Every value comes from the existing results/test API responses. */
.leaderboard {
  --lb-navy: #14213d;
  --lb-blue: #2563eb;
  --lb-soft: #eff6ff;
  --lb-bg: #f8fafc;
  --lb-white: #ffffff;
  --lb-ink: #1e293b;
  --lb-muted: #64748b;
  --lb-line: #e2e8f0;
  --lb-green: #16a34a;
  --lb-orange: #d97706;
  --lb-red: #dc2626;
  color: var(--lb-ink);
}
.leaderboard label { margin: 0; }
.leaderboard select:focus-visible { outline: 3px solid rgba(37, 99, 235, .25); outline-offset: 2px; }

.lb-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 18px;
  padding: 24px;
  border: 1px solid var(--lb-line);
  border-radius: 18px;
  background: linear-gradient(135deg, #ffffff 0%, var(--lb-bg) 100%);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 14px 30px -26px rgba(20, 33, 61, .45);
}
.lb-hero-copy { min-width: 0; }
.lb-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--lb-blue);
  font-size: 11px;
  font-weight: 750;
  letter-spacing: .06em;
  text-transform: uppercase;
}
.lb-hero h2 {
  margin: 6px 0 4px;
  color: var(--lb-navy);
  font-size: clamp(24px, 3vw, 30px);
  font-weight: 800;
  letter-spacing: -.02em;
  line-height: 1.2;
  text-align: left;
}
.lb-hero p { margin: 0; color: var(--lb-muted); font-size: 13.5px; line-height: 1.6; }
.lb-hero-icon {
  flex: 0 0 auto;
  width: 56px;
  height: 56px;
  display: grid;
  place-items: center;
  border: 1px solid #bfdbfe;
  border-radius: 16px;
  background: var(--lb-soft);
  color: var(--lb-blue);
}

.lb-card {
  min-width: 0;
  margin-top: 16px;
  padding: 20px;
  border: 1px solid var(--lb-line);
  border-radius: 16px;
  background: var(--lb-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 12px 28px -24px rgba(20, 33, 61, .45);
}
.lb-card-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  margin-bottom: 16px;
}
.lb-card-head > div { min-width: 0; }
.lb-card-head h3 { margin: 0; color: var(--lb-navy); font-size: 16px; font-weight: 800; }
.lb-card-head p { margin: 5px 0 0; color: var(--lb-muted); font-size: 12.5px; line-height: 1.55; }
.lb-card-head p strong { color: var(--lb-navy); }
.lb-scope-pill,
.lb-count-pill {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border: 1px solid #bfdbfe;
  border-radius: 999px;
  background: var(--lb-soft);
  color: #1d4ed8;
  font-size: 10.5px;
  font-weight: 800;
  white-space: nowrap;
}
.lb-count-pill { border-color: var(--lb-line); background: var(--lb-bg); color: var(--lb-muted); }

.lb-select { display: block; max-width: 420px; }
.lb-select > span {
  display: block;
  margin-bottom: 6px;
  color: var(--lb-muted);
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: .05em;
  text-transform: uppercase;
}
.lb-select select { width: 100%; padding: 10px 12px; border: 1px solid var(--lb-line); border-radius: 10px; background: var(--lb-white); color: var(--lb-ink); font-size: 13px; }
.lb-select select:focus { border-color: var(--lb-blue); box-shadow: 0 0 0 4px rgba(37, 99, 235, .12); }
.lb-selected-test {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  margin-top: 14px;
  padding: 8px 12px;
  border: 1px solid var(--lb-line);
  border-radius: 10px;
  background: var(--lb-bg);
  color: var(--lb-navy);
  font-size: 12.5px;
  font-weight: 700;
}
.lb-selected-test svg { color: var(--lb-blue); }

.lb-alert {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid #fecaca;
  border-radius: 12px;
  background: #fef2f2;
  color: #991b1b;
}
.lb-alert svg { flex: 0 0 auto; margin-top: 1px; color: var(--lb-red); }
.lb-alert strong { display: block; font-size: 12.5px; }
.lb-alert p { margin: 3px 0 0; font-size: 12px; line-height: 1.5; }

.lb-stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-top: 16px; }
.lb-stat {
  position: relative;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--lb-line);
  border-radius: 14px;
  background: var(--lb-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 10px 24px -22px rgba(20, 33, 61, .4);
  transition: transform .2s ease, box-shadow .2s ease, border-color .2s ease;
}
.lb-stat:hover { transform: translateY(-2px); border-color: #bfdbfe; box-shadow: 0 10px 24px -18px rgba(37, 99, 235, .45); }
.lb-stat-icon {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--lb-soft);
  color: var(--lb-blue);
}
.lb-stat.amber .lb-stat-icon { background: #fef3c7; color: var(--lb-orange); }
.lb-stat.green .lb-stat-icon { background: #dcfce7; color: var(--lb-green); }
.lb-stat-label {
  display: block;
  max-width: calc(100% - 40px);
  color: var(--lb-muted);
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: .05em;
  text-transform: uppercase;
}
.lb-stat-value { display: block; margin-top: 8px; color: var(--lb-navy); font-size: 26px; line-height: 1.1; font-weight: 800; }

.lb-table-wrap { margin-top: 4px; overflow-x: auto; -webkit-overflow-scrolling: touch; }
.lb-table { width: 100%; table-layout: fixed; border-collapse: collapse; font-size: 12.5px; }
.lb-table th:nth-child(1) { width: 7%; }
.lb-table th:nth-child(2) { width: 18%; }
.lb-table th:nth-child(3) { width: 11%; }
.lb-table th:nth-child(4) { width: 10%; }
.lb-table th:nth-child(5) { width: 14%; }
.lb-table th:nth-child(6) { width: 10%; }
.lb-table th:nth-child(7) { width: 13%; }
.lb-table th:nth-child(8) { width: 17%; }
.lb-table th,
.lb-table td {
  padding: 11px 12px;
  border-bottom: 1px solid var(--lb-line);
  text-align: left;
  white-space: normal;
  vertical-align: middle;
  overflow-wrap: anywhere;
}
.lb-table th { background: var(--lb-soft); color: var(--lb-navy); font-size: 10.5px; font-weight: 800; letter-spacing: .04em; text-transform: uppercase; }
.lb-table tbody tr:last-child td { border-bottom: 0; }
.lb-table tbody tr:hover td { background: #f8fbff; }
.lb-student { color: var(--lb-navy); font-weight: 750; }
.lb-score { color: var(--lb-navy); white-space: nowrap; }
.lb-date { display: inline-flex; align-items: center; gap: 5px; color: var(--lb-muted); font-size: 11.5px; }
.lb-number {
  display: inline-grid;
  place-items: center;
  min-width: 24px;
  height: 24px;
  padding: 0 6px;
  border-radius: 8px;
  background: var(--lb-bg);
  color: var(--lb-muted);
  font-size: 11px;
  font-weight: 800;
}
.lb-rank {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  min-width: 30px;
  padding: 4px 8px;
  border: 1px solid var(--lb-line);
  border-radius: 999px;
  background: var(--lb-bg);
  color: var(--lb-muted);
  font-size: 11px;
  font-weight: 850;
}
.lb-rank.top { border-color: transparent; color: #fff; box-shadow: 0 3px 8px -4px rgba(15, 23, 42, .5); }
.lb-rank.top-1 { background: #d97706; }
.lb-rank.top-2 { background: #64748b; }
.lb-rank.top-3 { background: #b45309; }
.lb-pct { display: block; min-width: 62px; }
.lb-pct .pct { font-size: 12.5px; }
.lb-pct-bar { display: block; width: 56px; height: 5px; margin-top: 5px; border-radius: 999px; background: var(--lb-line); overflow: hidden; }
.lb-pct-bar > span { display: block; height: 100%; border-radius: inherit; background: linear-gradient(90deg, var(--lb-blue), var(--lb-green)); }
.lb-mobile-list { display: none; }

.lb-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 14px; margin-top: 16px; }
.lb-skeleton,
.lb-skeleton-inline {
  min-height: 96px;
  padding: 16px;
  border: 1px solid var(--lb-line);
  border-radius: 14px;
  background: var(--lb-white);
}
.lb-skeleton-inline { min-height: 84px; margin-top: 4px; }
.lb-sk-line { height: 11px; margin-bottom: 10px; border-radius: 6px; background: var(--lb-line); }
.lb-sk-line.short { width: 42%; }
.lb-sk-line.wide { width: 78%; height: 15px; }
.lb-sk-line.medium { width: 60%; }
.lb-sk-block { height: 34px; margin-top: 12px; border-radius: 8px; background: #f1f5f9; }
.lb-skeleton::after,
.lb-skeleton-inline::after {
  content: "";
  display: block;
  height: 100%;
  background: linear-gradient(90deg, transparent, rgba(255, 255, 255, .75), transparent);
  animation: lbShimmer 1.4s ease infinite;
}
@keyframes lbShimmer { from { transform: translateX(-100%); } to { transform: translateX(100%); } }

.lb-empty { margin-top: 4px; padding: 40px 20px; text-align: center; border: 1px dashed var(--lb-line); border-radius: 14px; background: var(--lb-white); }
.lb-empty-icon { width: 48px; height: 48px; margin: 0 auto 12px; display: grid; place-items: center; border: 1px solid #bfdbfe; border-radius: 14px; background: var(--lb-soft); color: var(--lb-blue); }
.lb-empty strong { display: block; color: var(--lb-navy); font-size: 15px; }
.lb-empty p { margin: 6px auto 0; max-width: 420px; color: var(--lb-muted); font-size: 12.5px; line-height: 1.55; }

@media (max-width: 900px) {
  .lb-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .lb-hero { padding: 20px; }
}
@media (max-width: 860px) {
  .lb-table-wrap { display: none; }
  .lb-mobile-list { display: grid; grid-template-columns: minmax(0, 1fr); gap: 12px; margin-top: 12px; }
  .lb-rank-card { min-width: 0; padding: 14px; border: 1px solid var(--lb-line); border-radius: 13px; background: var(--lb-white); }
  .lb-rank-card-top { display: flex; align-items: center; gap: 10px; }
  .lb-rank-card-meta { display: flex; flex-wrap: wrap; gap: 6px 14px; margin-top: 10px; color: var(--lb-muted); font-size: 11.5px; }
  .lb-rank-card-score { display: flex; align-items: center; gap: 14px; margin-top: 12px; }
  .lb-rank-card-date { display: flex; align-items: center; gap: 6px; margin-top: 10px; color: var(--lb-muted); font-size: 11.5px; }
  .lb-eligible-card .lb-rank-card-meta { margin-top: 10px; }
}
@media (max-width: 640px) {
  .lb-hero-icon { display: none; }
  .lb-select { max-width: none; }
  .lb-grid { grid-template-columns: minmax(0, 1fr); }
  .lb-card { padding: 16px; }
}
@media (max-width: 420px) {
  .lb-stats { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .leaderboard *, .leaderboard *::before, .leaderboard *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}

/* Create Test â€” the existing CreateTest component as a modern teacher workspace.
   Every value shown here comes from the draft or the current user profile. */
.create-card.ct-page {
  --ct-navy: #14213d;
  --ct-blue: #2563eb;
  --ct-soft: #eff6ff;
  --ct-bg: #f8fafc;
  --ct-white: #ffffff;
  --ct-ink: #1e293b;
  --ct-muted: #64748b;
  --ct-line: #e2e8f0;
  --ct-green: #16a34a;
  --ct-warn: #d97706;
  --ct-danger: #dc2626;
  min-width: 0;
  padding: clamp(14px, 2vw, 24px);
  border: 1px solid var(--ct-line);
  border-radius: 18px;
  background: var(--ct-bg);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 18px 40px -30px rgba(20, 33, 61, .5);
  color: var(--ct-ink);
}
.create-card.ct-page h2,
.create-card.ct-page h3,
.create-card.ct-page h4 { text-align: left; color: var(--ct-navy); }
.create-card.ct-page label { margin: 0; }
.create-card.ct-page .ct-input {
  width: 100%;
  min-width: 0;
  border: 1px solid var(--ct-line);
  border-radius: 10px;
  background: var(--ct-white);
  color: var(--ct-ink);
  font-size: 13px;
  padding: 10px 12px;
}
.create-card.ct-page .ct-input:focus {
  border-color: var(--ct-blue);
  box-shadow: 0 0 0 4px rgba(37, 99, 235, .12);
}
.create-card.ct-page .ct-input:disabled {
  background: var(--ct-bg);
  color: var(--ct-muted);
  cursor: not-allowed;
}

.ct-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 18px;
  padding: 22px 24px;
  border: 1px solid var(--ct-line);
  border-radius: 16px;
  background: linear-gradient(135deg, #ffffff 0%, var(--ct-soft) 100%);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 14px 30px -26px rgba(20, 33, 61, .45);
}
.ct-hero-copy { min-width: 0; }
.ct-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--ct-blue);
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: .07em;
  text-transform: uppercase;
}
.ct-hero h2 {
  margin: 6px 0 4px;
  font-size: clamp(24px, 3vw, 30px);
  font-weight: 800;
  letter-spacing: -.02em;
  line-height: 1.2;
}
.ct-hero p { margin: 0; color: var(--ct-muted); font-size: 13px; line-height: 1.6; }
.ct-hero-side { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.ct-hero-icon {
  width: 52px;
  height: 52px;
  display: grid;
  place-items: center;
  border: 1px solid #bfdbfe;
  border-radius: 15px;
  background: var(--ct-white);
  color: var(--ct-blue);
}
.ct-hero-metrics { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.ct-hero-metrics > span {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 6px 10px;
  border: 1px solid var(--ct-line);
  border-radius: 999px;
  background: var(--ct-white);
  color: var(--ct-muted);
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}
.ct-hero-metrics strong { color: var(--ct-navy); font-size: 13px; }
.ct-hero-metrics .ct-edit-pill { border-color: #bfdbfe; background: var(--ct-soft); color: #1d4ed8; }

.ct-section {
  min-width: 0;
  margin-top: 14px;
  padding: 18px;
  border: 1px solid var(--ct-line);
  border-radius: 15px;
  background: var(--ct-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 12px 26px -24px rgba(20, 33, 61, .45);
}
.ct-section.security {
  border-color: #bfdbfe;
  background: linear-gradient(180deg, #f8fbff 0%, var(--ct-white) 42%);
}
.ct-section-head {
  display: flex;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  margin-bottom: 16px;
}
.ct-step {
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 9px;
  background: var(--ct-navy);
  color: var(--ct-white);
  font-size: 12px;
  font-weight: 800;
}
.ct-section-icon {
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border: 1px solid #bfdbfe;
  border-radius: 10px;
  background: var(--ct-soft);
  color: var(--ct-blue);
}
.ct-section-copy { flex: 1 1 220px; min-width: 0; }
.ct-section-copy h3 { margin: 0; font-size: 15px; font-weight: 800; }
.ct-section-copy p { margin: 3px 0 0; color: var(--ct-muted); font-size: 12px; line-height: 1.5; }
.ct-section-badge {
  display: inline-flex;
  align-items: center;
  padding: 5px 10px;
  border: 1px solid var(--ct-line);
  border-radius: 999px;
  background: var(--ct-bg);
  color: var(--ct-muted);
  font-size: 10.5px;
  font-weight: 800;
  white-space: normal;
}
.ct-section-body { min-width: 0; }
.ct-grid.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.ct-grid.two + .ct-grid.two,
.ct-grid.two + .ct-field,
.ct-field + .ct-field { margin-top: 14px; }
.ct-section-hint { margin: 8px 0 12px; color: var(--ct-muted); font-size: 12px; line-height: 1.55; }
.ct-note { margin: 12px 0 0; color: var(--ct-muted); font-size: 12px; line-height: 1.6; }

.ct-field { min-width: 0; }
.ct-field-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 6px; }
.ct-field-top label { color: var(--ct-navy); font-size: 12px; font-weight: 750; }
.ct-optional { color: var(--ct-muted); font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: .04em; }
.ct-field-hint { margin: 5px 0 0; color: var(--ct-muted); font-size: 11px; line-height: 1.45; }
.ct-field-error {
  display: flex;
  align-items: flex-start;
  gap: 5px;
  margin: 5px 0 0;
  color: var(--ct-danger);
  font-size: 11px;
  font-weight: 650;
  line-height: 1.45;
}
.ct-field-error svg { flex: 0 0 auto; margin-top: 1px; }
.ct-field.has-error .ct-input { border-color: #fca5a5; background: #fff7f7; }
.ct-duration { display: flex; align-items: center; gap: 10px; max-width: 260px; }
.ct-duration-unit { color: var(--ct-muted); font-size: 12px; font-weight: 700; }

.ct-dropzone {
  display: grid;
  justify-items: center;
  text-align: center;
  padding: 24px 18px;
  border: 1.5px dashed #bfdbfe;
  border-radius: 14px;
  background: var(--ct-soft);
  transition: border-color .2s ease, background .2s ease, transform .2s ease;
}
.ct-dropzone.is-dragging { border-color: var(--ct-blue); background: #dbeafe; transform: scale(1.005); }
.ct-drop-icon {
  width: 46px;
  height: 46px;
  display: grid;
  place-items: center;
  margin-bottom: 10px;
  border: 1px solid #bfdbfe;
  border-radius: 14px;
  background: var(--ct-white);
  color: var(--ct-blue);
}
.ct-dropzone strong { color: var(--ct-navy); font-size: 14px; }
.ct-dropzone p { margin: 4px 0 0; color: var(--ct-muted); font-size: 11.5px; }
.ct-file-input { max-width: 360px; margin-top: 12px; padding: 8px; font-size: 12px; }
.ct-file-chip {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: 100%;
  margin-top: 10px;
  padding: 6px 10px;
  border: 1px solid #bfdbfe;
  border-radius: 999px;
  background: var(--ct-white);
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 750;
  overflow-wrap: anywhere;
}
.ct-upload-actions { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 14px; }
.ct-upload-btn {
  min-height: 42px;
  padding: 9px 16px;
  border: 0;
  border-radius: 10px;
  background: var(--ct-blue);
  color: var(--ct-white);
  font-size: 12.5px;
  font-weight: 750;
}
.ct-upload-btn:disabled { opacity: .6; cursor: not-allowed; }
.ct-progress { flex: 1 1 180px; min-width: 140px; color: var(--ct-muted); font-size: 11px; font-weight: 650; }
.ct-progress-track {
  display: block;
  height: 6px;
  margin-bottom: 5px;
  border-radius: 999px;
  background: #dbeafe;
  overflow: hidden;
}
.ct-progress-track > span {
  display: block;
  width: 35%;
  height: 100%;
  border-radius: inherit;
  background: var(--ct-blue);
  animation: ctUploadProgress 1.1s ease-in-out infinite;
}
@keyframes ctUploadProgress { from { transform: translateX(-100%); } to { transform: translateX(300%); } }
.ct-upload-notice {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border: 1px solid;
  border-radius: 10px;
  font-size: 12px;
  line-height: 1.5;
}
.ct-upload-notice svg { flex: 0 0 auto; margin-top: 1px; }
.ct-upload-notice.ok { border-color: #bbf7d0; background: #f0fdf4; color: #166534; }
.ct-upload-notice.err { border-color: #fecaca; background: #fef2f2; color: #991b1b; }

.ct-school-note,
.ct-inline-warning,
.ct-inline-error,
.ct-inline-empty {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 11px 13px;
  border: 1px solid;
  border-radius: 11px;
  font-size: 12px;
  line-height: 1.55;
}
.ct-school-note { border-color: #bfdbfe; background: var(--ct-soft); color: #1e3a8a; }
.ct-school-note svg { flex: 0 0 auto; margin-top: 1px; }
.ct-inline-warning { margin-top: 12px; border-color: #fde68a; background: #fffbeb; color: #92400e; }
.ct-inline-error { margin-bottom: 12px; border-color: #fecaca; background: #fef2f2; color: #991b1b; }
.ct-inline-empty { border-color: var(--ct-line); background: var(--ct-bg); color: var(--ct-muted); }
.ct-class-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
.ct-class-card {
  display: flex;
  align-items: center;
  gap: 8px;
  min-height: 46px;
  padding: 10px 12px;
  border: 1px solid var(--ct-line);
  border-radius: 10px;
  background: var(--ct-white);
  color: var(--ct-ink);
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color .2s ease, background .2s ease, transform .15s ease;
}
.ct-class-card:hover { border-color: var(--ct-blue); }
.ct-class-card:active { transform: scale(.98); }
.ct-class-card.is-selected { border-color: var(--ct-blue); background: var(--ct-soft); color: var(--ct-navy); font-weight: 750; }
.ct-class-card input[type="checkbox"] { width: 17px; height: 17px; flex: 0 0 auto; accent-color: var(--ct-blue); }
.ct-class-check {
  width: 19px;
  height: 19px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border: 1px solid var(--ct-line);
  border-radius: 6px;
  background: var(--ct-white);
  color: transparent;
}
.ct-class-card.is-selected .ct-class-check { border-color: var(--ct-blue); background: var(--ct-blue); color: var(--ct-white); }

.ct-toggle-stack { display: grid; gap: 10px; }
.ct-toggle-stack.two { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.ct-toggle {
  position: relative;
  display: flex;
  align-items: flex-start;
  gap: 12px;
  min-height: 62px;
  padding: 12px;
  border: 1px solid var(--ct-line);
  border-radius: 12px;
  background: var(--ct-white);
  cursor: pointer;
  transition: border-color .2s ease, background .2s ease, box-shadow .2s ease;
}
.ct-toggle:hover { border-color: #bfdbfe; }
.ct-toggle:focus-within { outline: 3px solid rgba(37, 99, 235, .2); outline-offset: 2px; }
.ct-toggle.is-on { border-color: #bfdbfe; background: var(--ct-soft); }
.ct-toggle.is-disabled { opacity: .55; cursor: not-allowed; background: var(--ct-bg); }
.ct-toggle input[type="checkbox"] {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
  pointer-events: none;
}
.ct-switch {
  width: 38px;
  height: 22px;
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  padding: 3px;
  border-radius: 999px;
  background: #cbd5e1;
  transition: background .2s ease;
}
.ct-switch > span {
  width: 16px;
  height: 16px;
  display: block;
  border-radius: 50%;
  background: var(--ct-white);
  box-shadow: 0 1px 3px rgba(15, 23, 42, .25);
  transition: transform .2s ease;
}
.ct-toggle.is-on .ct-switch { background: var(--ct-blue); }
.ct-toggle.is-on .ct-switch > span { transform: translateX(16px); }
.ct-toggle-copy { min-width: 0; flex: 1; }
.ct-toggle-copy strong {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--ct-navy);
  font-size: 12px;
  font-weight: 750;
  line-height: 1.35;
}
.ct-toggle-copy strong svg { color: var(--ct-blue); flex: 0 0 auto; }
.ct-toggle-copy small { display: block; margin-top: 3px; color: var(--ct-muted); font-size: 11px; line-height: 1.45; }
.ct-toggle-check {
  width: 20px;
  height: 20px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: var(--ct-green);
  color: var(--ct-white);
}
.ct-explanation {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-top: 14px;
  padding: 12px 14px;
  border-left: 3px solid var(--ct-blue);
  border-radius: 0 10px 10px 0;
  background: var(--ct-soft);
  color: #1e3a8a;
}
.ct-explanation svg { flex: 0 0 auto; margin-top: 2px; }
.ct-explanation p { margin: 0; font-size: 11.5px; line-height: 1.6; }

.ct-monitor-master { padding-bottom: 14px; border-bottom: 1px solid var(--ct-line); }
.ct-monitor-master .ct-toggle { background: var(--ct-white); border-color: #bfdbfe; }
.ct-monitor-body { transition: opacity .2s ease; }
.ct-monitor-body.is-off { opacity: .62; }
.ct-subgroup {
  min-width: 0;
  margin-top: 14px;
  padding: 14px;
  border: 1px solid var(--ct-line);
  border-radius: 12px;
  background: var(--ct-white);
}
.ct-subgroup h4 {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 10px;
  font-size: 11.5px;
  font-weight: 800;
  letter-spacing: .03em;
  text-transform: uppercase;
}
.ct-subgroup h4 svg { color: var(--ct-blue); }
.ct-monitor-fields { margin-top: 14px; }

.ct-question-list { display: grid; gap: 14px; }
.ct-question {
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--ct-line);
  border-radius: 14px;
  background: var(--ct-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .02);
}
.ct-question.has-error { border-color: #fecaca; }
.ct-question-top { display: flex; align-items: center; gap: 12px; margin-bottom: 14px; }
.ct-question-badge {
  width: 40px;
  height: 40px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 12px;
  background: var(--ct-soft);
  color: var(--ct-blue);
  font-size: 12px;
  font-weight: 850;
}
.ct-question-meta { flex: 1; min-width: 0; }
.ct-question-meta strong { display: block; color: var(--ct-navy); font-size: 13px; }
.ct-question-meta span { display: block; margin-top: 2px; color: var(--ct-muted); font-size: 11px; }
.ct-icon-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  padding: 8px 11px;
  border: 1px solid #fecaca;
  border-radius: 9px;
  background: #fef2f2;
  color: var(--ct-danger);
  font-size: 11.5px;
  font-weight: 750;
}
.ct-options-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin: 14px 0 7px;
}
.ct-options-head strong { color: var(--ct-navy); font-size: 12px; }
.ct-options-head span { color: var(--ct-muted); font-size: 11px; }
.ct-options { display: grid; gap: 8px; }
.ct-option {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  padding: 8px 10px;
  border: 1px solid var(--ct-line);
  border-radius: 10px;
  background: var(--ct-white);
  transition: border-color .2s ease, background .2s ease;
}
.ct-option:focus-within { border-color: var(--ct-blue); }
.ct-option.is-correct {
  border-color: var(--ct-green);
  background: #f0fdf4;
  box-shadow: inset 3px 0 0 var(--ct-green);
}
.ct-option input[type="radio"] { width: 18px; height: 18px; flex: 0 0 auto; accent-color: var(--ct-green); }
.ct-option-letter { width: 20px; flex: 0 0 auto; color: var(--ct-muted); font-size: 12px; font-weight: 800; text-align: center; cursor: pointer; }
.ct-option.is-correct .ct-option-letter { color: var(--ct-green); }
.ct-option-input {
  flex: 1;
  min-width: 0;
  border: 0 !important;
  border-radius: 0;
  background: transparent !important;
  box-shadow: none !important;
  padding: 6px 4px !important;
  color: var(--ct-ink);
  font-size: 12.5px;
}
.ct-correct-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  flex: 0 0 auto;
  padding: 4px 8px;
  border-radius: 999px;
  background: var(--ct-green);
  color: var(--ct-white);
  font-size: 10px;
  font-weight: 800;
  white-space: nowrap;
}
.ct-option-remove {
  width: 30px;
  height: 30px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border: 1px solid var(--ct-line);
  border-radius: 8px;
  background: var(--ct-white);
  color: var(--ct-muted);
}
.ct-option-remove:hover { border-color: #fecaca; background: #fef2f2; color: var(--ct-danger); }
.ct-add-option {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 38px;
  margin-top: 10px;
  padding: 8px 12px;
  border: 1px dashed #bfdbfe;
  border-radius: 9px;
  background: var(--ct-soft);
  color: var(--ct-blue);
  font-size: 11.5px;
  font-weight: 750;
}
.ct-question-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  flex-wrap: wrap;
  margin-top: 14px;
  padding-top: 12px;
  border-top: 1px solid var(--ct-line);
}
.ct-question-footer label { color: var(--ct-navy); font-size: 12px; font-weight: 750; }
.ct-points-wrap { display: flex; align-items: center; gap: 8px; }
.ct-points-input { width: 92px; text-align: center; }
.ct-points-wrap > span { color: var(--ct-muted); font-size: 11px; }
.ct-add-question {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  width: 100%;
  min-height: 44px;
  margin-top: 14px;
  padding: 10px 16px;
  border: 1.5px dashed #bfdbfe;
  border-radius: 11px;
  background: var(--ct-soft);
  color: var(--ct-blue);
  font-size: 12.5px;
  font-weight: 800;
}
.ct-add-question:hover { border-color: var(--ct-blue); background: #dbeafe; }

.ct-validation {
  min-width: 0;
  margin-bottom: 12px;
  padding: 13px 15px;
  border: 1px solid;
  border-radius: 12px;
  font-size: 12px;
  line-height: 1.55;
}
.ct-validation-head { display: flex; align-items: center; gap: 7px; font-weight: 800; }
.ct-validation ul { margin: 7px 0 0 20px; padding: 0; }
.ct-validation li { margin: 2px 0; }
.ct-validation.error { border-color: #fecaca; background: #fef2f2; color: #991b1b; }
.ct-validation.warning { border-color: #fde68a; background: #fffbeb; color: #92400e; }
.ct-validation.ok { display: flex; align-items: center; gap: 7px; border-color: #bbf7d0; background: #f0fdf4; color: #166534; font-weight: 750; }
.ct-actions { display: flex; flex-wrap: wrap; gap: 12px; }
.ct-action-btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 46px;
  padding: 10px 18px;
  border: 1px solid transparent;
  border-radius: 10px;
  color: var(--ct-white);
  font-size: 12.5px;
  font-weight: 800;
}
.ct-action-btn.primary { background: var(--ct-blue); }
.ct-action-btn.success { background: var(--ct-green); }
.ct-action-btn:hover:not(:disabled) { filter: brightness(.96); }
.ct-action-btn:disabled { opacity: .5; cursor: not-allowed; }
.ct-action-note { margin: 10px 0 0; color: var(--ct-muted); font-size: 11.5px; }

@media (max-width: 900px) {
  .ct-toggle-stack.two,
  .ct-grid.two { grid-template-columns: minmax(0, 1fr); }
  .ct-hero { padding: 18px; }
}
@media (max-width: 640px) {
  .create-card.ct-page { padding: 12px; border-radius: 14px; }
  .ct-hero { flex-direction: column; align-items: stretch; }
  .ct-hero-side { justify-content: space-between; }
  .ct-section { padding: 14px; border-radius: 13px; }
  .ct-section-head { align-items: flex-start; }
  .ct-section-badge { margin-left: 40px; }
  .ct-class-grid { grid-template-columns: minmax(0, 1fr); }
  .ct-actions { flex-direction: column; }
  .ct-action-btn { width: 100%; }
  .ct-question-top { flex-wrap: wrap; }
  .ct-option { flex-wrap: wrap; }
  .ct-correct-tag { margin-left: 26px; }
  .ct-question-footer { align-items: flex-start; flex-direction: column; }
}
@media (max-width: 420px) {
  .ct-hero-metrics { width: 100%; }
  .ct-hero-metrics > span { flex: 1 1 auto; justify-content: center; }
  .ct-upload-actions { align-items: stretch; flex-direction: column; }
  .ct-option-remove { margin-left: auto; }
}
@media (prefers-reduced-motion: reduce) {
  .create-card.ct-page *, .create-card.ct-page *::before, .create-card.ct-page *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}

/* Teacher Tests â€” the existing TeacherTests component as a focused management
   dashboard. All numbers and test details come from GET /api/tests. */
.card.tt-page {
  --tt-navy: #14213d;
  --tt-blue: #2563eb;
  --tt-soft: #eff6ff;
  --tt-bg: #f8fafc;
  --tt-white: #ffffff;
  --tt-ink: #1e293b;
  --tt-muted: #64748b;
  --tt-line: #e2e8f0;
  --tt-green: #16a34a;
  --tt-warn: #d97706;
  --tt-danger: #dc2626;
  min-width: 0;
  padding: clamp(14px, 2vw, 24px);
  border: 1px solid var(--tt-line);
  border-radius: 18px;
  background: var(--tt-bg);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 18px 40px -30px rgba(20, 33, 61, .5);
  color: var(--tt-ink);
}
.card.tt-page h2,
.card.tt-page h3 { text-align: left; color: var(--tt-navy); }
.card.tt-page label { margin: 0; }
.card.tt-page input,
.card.tt-page select {
  min-width: 0;
  border: 1px solid var(--tt-line);
  border-radius: 9px;
  background: var(--tt-white);
  color: var(--tt-ink);
  font-size: 12.5px;
}
.card.tt-page input:focus,
.card.tt-page select:focus {
  border-color: var(--tt-blue);
  box-shadow: 0 0 0 4px rgba(37, 99, 235, .12);
}

.tt-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 18px;
  padding: 22px 24px;
  border: 1px solid var(--tt-line);
  border-radius: 16px;
  background: linear-gradient(135deg, #ffffff 0%, var(--tt-soft) 100%);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 14px 30px -26px rgba(20, 33, 61, .45);
}
.tt-hero-copy { min-width: 0; }
.tt-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tt-blue);
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: .07em;
  text-transform: uppercase;
}
.tt-hero h2 {
  margin: 6px 0 4px;
  font-size: clamp(24px, 3vw, 30px);
  font-weight: 800;
  letter-spacing: -.02em;
  line-height: 1.2;
}
.tt-hero p { margin: 0; color: var(--tt-muted); font-size: 13px; line-height: 1.6; }
.tt-hero-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.tt-total-pill {
  display: inline-flex;
  align-items: center;
  padding: 8px 12px;
  border: 1px solid var(--tt-line);
  border-radius: 999px;
  background: var(--tt-white);
  color: var(--tt-muted);
  font-size: 11px;
  font-weight: 750;
  white-space: nowrap;
}
.tt-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 14px; margin-top: 16px; }
.tt-stat {
  position: relative;
  min-width: 0;
  padding: 16px;
  border: 1px solid var(--tt-line);
  border-radius: 14px;
  background: var(--tt-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 10px 24px -22px rgba(20, 33, 61, .4);
  transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease;
}
.tt-stat:hover { transform: translateY(-2px); border-color: #bfdbfe; box-shadow: 0 10px 24px -18px rgba(37, 99, 235, .45); }
.tt-stat-icon {
  position: absolute;
  top: 14px;
  right: 14px;
  width: 32px;
  height: 32px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  background: var(--tt-soft);
  color: var(--tt-blue);
}
.tt-stat.green .tt-stat-icon { background: #dcfce7; color: var(--tt-green); }
.tt-stat.amber .tt-stat-icon { background: #fef3c7; color: var(--tt-warn); }
.tt-stat-label {
  display: block;
  max-width: calc(100% - 38px);
  color: var(--tt-muted);
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: .05em;
  line-height: 1.35;
  text-transform: uppercase;
}
.tt-stat-value { display: block; margin-top: 10px; color: var(--tt-navy); font-size: 26px; font-weight: 800; line-height: 1.1; }
.tt-stat-skeleton {
  display: block;
  width: 52px;
  height: 26px;
  margin-top: 10px;
  border-radius: 7px;
  background: var(--tt-line);
  animation: ttShimmer 1.4s ease infinite;
}
@keyframes ttShimmer { 0%, 100% { opacity: .55; } 50% { opacity: 1; } }

.tt-toolbar {
  display: grid;
  grid-template-columns: minmax(220px, 1fr) 170px 170px auto;
  align-items: end;
  gap: 12px;
  margin-top: 16px;
  padding: 14px;
  border: 1px solid var(--tt-line);
  border-radius: 14px;
  background: var(--tt-white);
}
.tt-search { position: relative; display: block; min-width: 0; }
.tt-search > svg { position: absolute; left: 11px; top: 50%; transform: translateY(-50%); color: var(--tt-muted); pointer-events: none; }
.tt-search input { width: 100%; height: 40px; padding: 9px 34px 9px 34px; }
.tt-search button {
  position: absolute;
  right: 6px;
  top: 50%;
  transform: translateY(-50%);
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 7px;
  background: transparent;
  color: var(--tt-muted);
}
.tt-search button:hover { background: var(--tt-bg); color: var(--tt-navy); }
.tt-filter { display: block; min-width: 0; }
.tt-filter > span {
  display: block;
  margin-bottom: 5px;
  color: var(--tt-muted);
  font-size: 10px;
  font-weight: 750;
  letter-spacing: .05em;
  text-transform: uppercase;
}
.tt-filter select { width: 100%; height: 40px; padding: 8px 10px; }
.tt-clear {
  height: 40px;
  padding: 8px 14px;
  border: 1px solid var(--tt-line);
  border-radius: 9px;
  background: var(--tt-bg);
  color: var(--tt-muted);
  font-size: 12px;
  font-weight: 750;
  white-space: nowrap;
}
.tt-clear:disabled { opacity: .55; cursor: not-allowed; }
.tt-clear:not(:disabled):hover { border-color: var(--tt-blue); color: var(--tt-blue); }

.tt-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px; margin-top: 16px; }
.tt-card {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 18px;
  border: 1px solid var(--tt-line);
  border-radius: 15px;
  background: var(--tt-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 12px 26px -24px rgba(20, 33, 61, .45);
  transition: transform .2s ease, border-color .2s ease, box-shadow .2s ease;
}
.tt-card:hover { transform: translateY(-2px); border-color: #bfdbfe; box-shadow: 0 14px 28px -20px rgba(37, 99, 235, .5); }
.tt-card-top { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; }
.tt-card-heading { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.tt-card-icon {
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border: 1px solid #bfdbfe;
  border-radius: 11px;
  background: var(--tt-soft);
  color: var(--tt-blue);
}
.tt-card-copy { min-width: 0; }
.tt-card h3 { margin: 0; font-size: 14px; font-weight: 800; line-height: 1.35; overflow-wrap: anywhere; }
.tt-card-copy p { margin: 3px 0 0; color: var(--tt-muted); font-size: 11.5px; overflow-wrap: anywhere; }
.tt-status {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  flex: 0 0 auto;
  padding: 5px 9px;
  border-radius: 999px;
  font-size: 10px;
  font-weight: 800;
  white-space: nowrap;
}
.tt-status.published { background: #dcfce7; color: #166534; }
.tt-status.draft { background: var(--tt-bg); color: var(--tt-muted); border: 1px solid var(--tt-line); }
.tt-desc {
  margin: 12px 0 0;
  color: var(--tt-muted);
  font-size: 11.5px;
  line-height: 1.55;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.tt-facts { display: flex; flex-wrap: wrap; gap: 6px 12px; margin-top: 14px; }
.tt-facts span { display: inline-flex; align-items: center; gap: 5px; color: var(--tt-muted); font-size: 11px; font-weight: 600; }
.tt-facts svg { color: var(--tt-blue); }
.tt-score-strip {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
  margin-top: 14px;
  padding: 10px 12px;
  border: 1px solid #bfdbfe;
  border-radius: 11px;
  background: var(--tt-soft);
}
.tt-score-strip > div { min-width: 0; }
.tt-score-strip span { display: block; color: var(--tt-muted); font-size: 10px; font-weight: 750; text-transform: uppercase; letter-spacing: .04em; }
.tt-score-strip strong { display: block; margin-top: 2px; color: var(--tt-navy); font-size: 16px; font-weight: 800; }
.tt-card-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: auto; padding-top: 14px; }
.tt-action {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  min-height: 38px;
  padding: 8px 11px;
  border: 1px solid var(--tt-line);
  border-radius: 9px;
  background: var(--tt-white);
  color: var(--tt-ink);
  font-size: 11.5px;
  font-weight: 750;
  transition: border-color .2s ease, background .2s ease, color .2s ease;
}
.tt-action.publish:hover { border-color: var(--tt-blue); background: var(--tt-soft); color: var(--tt-blue); }
.tt-action.edit:hover { border-color: var(--tt-blue); color: var(--tt-blue); }
.tt-action.delete { border-color: #fecaca; color: var(--tt-danger); }
.tt-action.delete:hover { background: #fef2f2; }

.tt-skeleton-card { min-height: 210px; padding: 18px; border: 1px solid var(--tt-line); border-radius: 15px; background: var(--tt-white); }
.tt-sk-line { height: 11px; margin-bottom: 10px; border-radius: 6px; background: var(--tt-line); animation: ttShimmer 1.4s ease infinite; }
.tt-sk-line.short { width: 40%; }
.tt-sk-line.wide { width: 78%; height: 16px; }
.tt-sk-line.medium { width: 58%; }
.tt-sk-block { height: 68px; margin-top: 18px; border-radius: 10px; background: #f1f5f9; animation: ttShimmer 1.4s ease infinite; }

.tt-empty { margin-top: 16px; padding: 48px 20px; text-align: center; border: 1px dashed var(--tt-line); border-radius: 15px; background: var(--tt-white); }
.tt-empty-icon { width: 52px; height: 52px; margin: 0 auto 14px; display: grid; place-items: center; border: 1px solid #bfdbfe; border-radius: 16px; background: var(--tt-soft); color: var(--tt-blue); }
.tt-empty strong { display: block; color: var(--tt-navy); font-size: 15px; }
.tt-empty p { margin: 6px auto 0; max-width: 420px; color: var(--tt-muted); font-size: 12.5px; line-height: 1.55; }
.tt-empty-action {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  min-height: 40px;
  margin-top: 14px;
  padding: 8px 14px;
  border: 0;
  border-radius: 9px;
  background: var(--tt-blue);
  color: var(--tt-white);
  font-size: 12px;
  font-weight: 800;
}
.tt-alert {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 16px;
  padding: 14px 16px;
  border: 1px solid #fecaca;
  border-radius: 12px;
  background: #fef2f2;
  color: #991b1b;
}
.tt-alert svg { flex: 0 0 auto; margin-top: 1px; color: var(--tt-danger); }
.tt-alert strong { display: block; font-size: 12.5px; }
.tt-alert p { margin: 3px 0 0; font-size: 12px; line-height: 1.5; }

@media (max-width: 1000px) {
  .tt-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .tt-toolbar { grid-template-columns: minmax(180px, 1fr) 160px 160px; }
  .tt-clear { grid-column: 1 / -1; justify-self: start; }
}
@media (max-width: 640px) {
  .card.tt-page { padding: 12px; border-radius: 14px; }
  .tt-hero { padding: 18px; flex-direction: column; align-items: stretch; }
  .tt-hero-actions { justify-content: space-between; }
  .tt-toolbar { grid-template-columns: minmax(0, 1fr); }
  .tt-clear { grid-column: auto; width: 100%; }
  .tt-grid { grid-template-columns: minmax(0, 1fr); }
  .tt-card-actions { flex-direction: column; }
  .tt-action { width: 100%; }
}
@media (max-width: 420px) {
  .tt-stats { grid-template-columns: minmax(0, 1fr); }
  .tt-score-strip { grid-template-columns: minmax(0, 1fr); }
}
@media (prefers-reduced-motion: reduce) {
  .card.tt-page *, .card.tt-page *::before, .card.tt-page *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}

/* Teacher Profile â€” the existing TeacherProfile component as a modern settings
   interface. School and classes always come from the authenticated profile. */
.card.tp-page {
  --tp-navy: #14213d;
  --tp-blue: #2563eb;
  --tp-soft: #eff6ff;
  --tp-bg: #f8fafc;
  --tp-white: #ffffff;
  --tp-ink: #1e293b;
  --tp-muted: #64748b;
  --tp-line: #e2e8f0;
  --tp-green: #16a34a;
  --tp-danger: #dc2626;
  min-width: 0;
  padding: clamp(14px, 2vw, 24px);
  border: 1px solid var(--tp-line);
  border-radius: 18px;
  background: var(--tp-bg);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 18px 40px -30px rgba(20, 33, 61, .5);
  color: var(--tp-ink);
}
.card.tp-page h2,
.card.tp-page h3 { text-align: left; color: var(--tp-navy); }
.card.tp-page h2 { margin: 6px 0 6px; }
.card.tp-page h3 { margin: 0; }

.tp-hero {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 18px;
  padding: 22px 24px;
  border: 1px solid var(--tp-line);
  border-radius: 16px;
  background: linear-gradient(135deg, #ffffff 0%, var(--tp-soft) 100%);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 14px 30px -26px rgba(20, 33, 61, .45);
}
.tp-hero-copy { min-width: 0; max-width: 720px; }
.tp-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--tp-blue);
  font-size: 10.5px;
  font-weight: 800;
  letter-spacing: .07em;
  text-transform: uppercase;
}
.tp-hero h2 {
  font-size: clamp(22px, 3vw, 28px);
  font-weight: 800;
  letter-spacing: -.02em;
  line-height: 1.25;
}
.tp-hero p { margin: 0; color: var(--tp-muted); font-size: 13px; line-height: 1.6; }
.tp-identity {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  max-width: 280px;
  padding: 10px 14px;
  border: 1px solid var(--tp-line);
  border-radius: 13px;
  background: var(--tp-white);
}
.tp-identity-icon {
  width: 36px;
  height: 36px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border-radius: 11px;
  background: var(--tp-soft);
  color: var(--tp-blue);
}
.tp-identity > div { min-width: 0; }
.tp-identity strong { display: block; color: var(--tp-navy); font-size: 12.5px; overflow-wrap: anywhere; }
.tp-identity > div > span { display: block; margin-top: 2px; color: var(--tp-muted); font-size: 11px; overflow-wrap: anywhere; }

.tp-form { margin-top: 16px; }
.tp-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.tp-panel {
  min-width: 0;
  padding: 20px;
  border: 1px solid var(--tp-line);
  border-radius: 15px;
  background: var(--tp-white);
  box-shadow: 0 1px 2px rgba(15, 23, 42, .03), 0 12px 26px -24px rgba(20, 33, 61, .4);
}
.tp-panel-head {
  display: flex;
  align-items: flex-start;
  gap: 11px;
  margin-bottom: 16px;
  padding-bottom: 14px;
  border-bottom: 1px solid var(--tp-line);
}
.tp-panel-icon {
  width: 34px;
  height: 34px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border: 1px solid #bfdbfe;
  border-radius: 10px;
  background: var(--tp-soft);
  color: var(--tp-blue);
}
.tp-panel-head h3 { font-size: 14px; font-weight: 800; }
.tp-panel-head p { margin: 3px 0 0; color: var(--tp-muted); font-size: 11.5px; line-height: 1.5; }

.card.tp-page label.tp-label {
  display: block;
  margin: 14px 0 6px;
  color: var(--tp-navy);
  font-size: 11.5px;
  font-weight: 800;
}
.tp-required { color: var(--tp-danger); }
.card.tp-page input.tp-input {
  width: 100%;
  min-height: 44px;
  padding: 10px 12px;
  border: 1px solid var(--tp-line);
  border-radius: 10px;
  background: var(--tp-white);
  color: var(--tp-ink);
  font-size: 13px;
  transition: border-color .2s ease, box-shadow .2s ease;
}
.card.tp-page input.tp-input::placeholder { color: #94a3b8; }
.card.tp-page input.tp-input:focus {
  border-color: var(--tp-blue);
  box-shadow: 0 0 0 4px rgba(37, 99, 235, .12);
}
.card.tp-page input.tp-input.invalid {
  border-color: #fca5a5;
  box-shadow: 0 0 0 3px rgba(220, 38, 38, .08);
}
.card.tp-page input.tp-input:disabled { background: var(--tp-bg); color: var(--tp-muted); }
.tp-help { margin: 7px 0 0; color: var(--tp-muted); font-size: 11px; line-height: 1.5; }
.tp-error { margin: 7px 0 0; color: #b91c1c; font-size: 11px; font-weight: 700; }
.tp-class-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 8px;
  color: var(--tp-muted);
  font-size: 10.5px;
}
.tp-count { color: var(--tp-blue); font-weight: 800; }
.tp-tags { display: flex; flex-wrap: wrap; gap: 7px; margin-top: 12px; }
.tp-tag {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  max-width: 100%;
  padding: 5px 5px 5px 10px;
  border: 1px solid #bfdbfe;
  border-radius: 999px;
  background: var(--tp-soft);
  color: #1e3a8a;
  font-size: 11px;
  font-weight: 750;
  overflow-wrap: anywhere;
}
.tp-tag button {
  width: 18px;
  height: 18px;
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  border: 0;
  border-radius: 50%;
  background: #dbeafe;
  color: var(--tp-blue);
}
.tp-tag button:hover { background: #bfdbfe; }
.tp-tag button:disabled { opacity: .5; cursor: not-allowed; }

.tp-notice {
  display: flex;
  align-items: flex-start;
  gap: 9px;
  margin-top: 16px;
  padding: 13px 15px;
  border-left: 3px solid var(--tp-blue);
  border-radius: 0 10px 10px 0;
  background: var(--tp-soft);
  color: #1e3a8a;
}
.tp-notice svg { flex: 0 0 auto; margin-top: 1px; }
.tp-notice p { margin: 0; font-size: 11.5px; line-height: 1.55; }

.tp-actions {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
  margin-top: 16px;
  padding-top: 16px;
  border-top: 1px solid var(--tp-line);
}
.tp-actions-copy { display: flex; align-items: center; gap: 7px; color: var(--tp-muted); font-size: 11.5px; }
.tp-actions-copy svg { flex: 0 0 auto; color: var(--tp-green); }
.tp-save {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  min-height: 44px;
  padding: 10px 22px;
  border: 0;
  border-radius: 10px;
  background: var(--tp-blue);
  color: var(--tp-white);
  font-size: 13px;
  font-weight: 800;
  box-shadow: 0 8px 18px -12px rgba(37, 99, 235, .9);
}
.tp-save:hover:not(:disabled) { filter: brightness(.96); }
.tp-save:disabled { opacity: .72; cursor: not-allowed; }
.tp-spin { animation: tpSpin .9s linear infinite; }
@keyframes tpSpin { to { transform: rotate(360deg); } }

@media (max-width: 900px) {
  .tp-grid { grid-template-columns: minmax(0, 1fr); }
  .tp-hero { align-items: flex-start; }
}
@media (max-width: 640px) {
  .card.tp-page { padding: 12px; border-radius: 14px; }
  .tp-hero { padding: 18px; flex-direction: column; align-items: stretch; }
  .tp-identity { width: 100%; max-width: none; }
  .tp-panel { padding: 16px; }
  .tp-actions { flex-direction: column; align-items: stretch; }
  .tp-save { width: 100%; }
}
@media (max-width: 420px) {
  .tp-actions-copy { align-items: flex-start; }
}
@media (prefers-reduced-motion: reduce) {
  .card.tp-page *, .card.tp-page *::before, .card.tp-page *::after {
    animation-duration: .01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: .01ms !important;
  }
}

/* Leaderboard export â€” teacher-only action kept inside the existing page. */
.lb-picker-actions { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.lb-export-toggle {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  border: 1px solid var(--lb-line) !important;
  background: #fff !important;
  color: var(--lb-navy) !important;
  box-shadow: 0 1px 2px rgba(15, 23, 42, .05);
  transition: border-color .2s ease, box-shadow .2s ease;
}
.lb-export-toggle:hover:not(:disabled) { border-color: #93c5fd !important; box-shadow: 0 4px 12px rgba(37, 99, 235, .12); }
.lb-export-toggle:disabled { opacity: .5; cursor: not-allowed; }
.lb-export-panel {
  margin-top: 16px;
  padding: 16px;
  border: 1px solid #bfdbfe;
  border-radius: 14px;
  background: linear-gradient(180deg, #f8fbff, #fff);
}
.lb-export-head { display: flex; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 10px; }
.lb-export-head strong { display: block; color: var(--lb-navy); font-size: 13.5px; }
.lb-export-head p { margin: 3px 0 0; color: var(--lb-muted); font-size: 12px; }
.lb-export-close {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  flex: 0 0 auto;
  border: 1px solid var(--lb-line);
  border-radius: 8px;
  background: #fff;
  color: var(--lb-muted);
  transition: color .2s ease, border-color .2s ease;
}
.lb-export-close:hover { color: var(--lb-red); border-color: #fecaca; }
.lb-export-controls {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr)) auto;
  gap: 12px;
  align-items: end;
  margin-top: 14px;
}
.lb-export-field { display: block; min-width: 0; }
.lb-export-field span {
  display: block;
  margin-bottom: 6px;
  color: var(--lb-muted);
  font-size: 10.5px;
  font-weight: 750;
  letter-spacing: .05em;
  text-transform: uppercase;
}
.lb-export-field select {
  width: 100%;
  min-width: 0;
  padding: 9px 10px;
  border: 1px solid var(--lb-line);
  border-radius: 9px;
  background: #fff;
  color: var(--lb-ink);
  font-size: 12.5px;
}
.lb-export-field select:focus { border-color: var(--lb-blue); box-shadow: 0 0 0 3px rgba(37, 99, 235, .12); }
.lb-export-download {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 7px;
  min-height: 36px;
  white-space: nowrap;
  background: var(--lb-blue) !important;
  color: #fff !important;
  border-color: var(--lb-blue) !important;
}
.lb-export-download:disabled { opacity: .6; cursor: not-allowed; }
.lb-export-message { display: flex; align-items: center; gap: 7px; margin-top: 12px; padding: 9px 11px; border-radius: 9px; font-size: 12px; }
.lb-export-message.error { border: 1px solid #fecaca; background: #fef2f2; color: #991b1b; }
.lb-export-message.success { border: 1px solid #bbf7d0; background: #f0fdf4; color: #15803d; }
.lb-export-note { margin: 12px 0 0; color: var(--lb-muted); font-size: 11.5px; line-height: 1.55; }
.lb-spin { animation: lbSpin .9s linear infinite; }
@keyframes lbSpin { to { transform: rotate(360deg); } }
@media (max-width: 900px) { .lb-export-controls { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 560px) {
  .lb-export-controls { grid-template-columns: minmax(0, 1fr); }
  .lb-export-download { width: 100%; }
}
@media (prefers-reduced-motion: reduce) {
  .lb-spin { animation-duration: .01ms !important; }
}

/* Live monitoring details â€” identity, school/class, devices and review. */
.mon-review-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  padding: 10px 20px;
  border-bottom: 1px solid var(--mon-line);
  background: #fffbeb;
  color: #92400e;
  font-size: 11.5px;
  line-height: 1.45;
}
.mon-review-note svg { flex: 0 0 auto; margin-top: 1px; }
.incident-evidence strong { color: #0f172a; }
.mon-modal-sub { margin-top: 2px !important; color: var(--mon-muted) !important; }
.mon-detail-card code { padding: 2px 5px; border-radius: 5px; background: #f1f5f9; color: #1e293b; font-size: 11px; }
.mon-preview-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 10px;
  padding: 9px 10px;
  border: 1px solid #bfdbfe;
  border-radius: 9px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11px;
  line-height: 1.45;
}
.mon-preview-note svg { flex: 0 0 auto; margin-top: 1px; }
.monitor-table td[data-label="Anti-cheating"] .mon-badge { white-space: nowrap; }
@media (max-width: 900px) { .mon-review-note { padding: 10px 12px; } }
/* HD SCORES auth additions â€” forgot/reset states stay inside the existing card. */
.auth-brand-badge { display: inline-flex; align-items: center; gap: 7px; margin-bottom: 14px; padding: 6px 11px; border: 1px solid rgba(37, 99, 235, .18); border-radius: 999px; background: rgba(255, 255, 255, .72); color: #1d4ed8; font-size: 11px; font-weight: 700; letter-spacing: .03em; box-shadow: 0 4px 16px -10px rgba(15, 23, 42, .35); }
.auth-heading { display: flex; align-items: center; justify-content: center; gap: 10px; }
.auth-heading-icon { display: grid; place-items: center; flex: 0 0 auto; width: 34px; height: 34px; border-radius: 10px; background: #eff6ff; color: #1d4ed8; }
.auth-card .auth-heading h2 { text-align: left; }
.auth-card .auth-back { display: inline-flex; align-items: center; gap: 6px; margin: 0 0 12px; padding: 4px 0; border: 0; background: transparent; color: #64748b; font-size: 12px; font-weight: 650; }
.auth-card .auth-back:hover, .auth-card .auth-back:focus-visible { color: #1d4ed8; }
.auth-intro { margin: 4px 0 2px !important; color: #475569 !important; font-size: 13px !important; line-height: 1.55 !important; }
.auth-card .auth-message { display: flex; align-items: flex-start; gap: 8px; margin-top: 14px; padding: 10px 12px; border: 1px solid #bfdbfe; border-radius: 10px; background: #eff6ff; color: #1e40af; font-size: 12px; line-height: 1.5; }
.auth-card .auth-message.ok { border-color: #bbf7d0; background: #f0fdf4; color: #166534; }
.auth-card .auth-message.err { border-color: #fecaca; background: #fef2f2; color: #991b1b; }
.auth-card .auth-message svg { flex: 0 0 auto; margin-top: 1px; }
.auth-field-error { margin-top: 5px !important; color: #b91c1c !important; font-size: 12px !important; line-height: 1.4 !important; }
.auth-hint { margin: 6px 0 0 !important; color: #64748b !important; font-size: 12px !important; line-height: 1.45 !important; }
.auth-link-row { display: flex; justify-content: flex-end; margin-top: 9px; }
.auth-link { border: 0; background: transparent; padding: 3px 0; color: #1d4ed8; font-size: 12px; font-weight: 650; }
.auth-link:hover, .auth-link:focus-visible { color: #1e40af; text-decoration: underline; }
.auth-success { padding: 18px 0 2px; text-align: center; }
.auth-success-icon { display: grid; place-items: center; width: 46px; height: 46px; margin: 0 auto 12px; border-radius: 14px; background: #dbeafe; color: #1d4ed8; }
.auth-success-icon.bad { background: #fee2e2; color: #b91c1c; }
.auth-success h3 { margin: 0 0 8px; color: #0f172a; font-size: 17px; }
.auth-success p { color: #64748b; font-size: 13px; line-height: 1.55; }
.auth-checking { display: flex; align-items: center; justify-content: center; gap: 9px; padding: 24px 0; color: #475569; font-size: 13px; }
.auth-card .btn.primary { display: inline-flex; align-items: center; justify-content: center; gap: 8px; }
.auth-card .btn.secondary { width: 100%; min-height: 44px; padding: 10px 16px; border: 1px solid #cbd5e1; border-radius: 12px; background: #fff; color: #1d4ed8; font-size: 14px; font-weight: 700; }
.auth-card .btn.secondary:hover:not(:disabled) { background: #f1f5f9; border-color: #93c5fd; }
.auth-card .auth-return { margin-top: 18px; }
.auth-spin { animation: auth-spin 1s linear infinite; }
@keyframes auth-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .auth-spin { animation: none; } }

.app-loading { display: flex; align-items: center; justify-content: center; min-height: 50vh; color: var(--muted); font-weight: 600; }
```

