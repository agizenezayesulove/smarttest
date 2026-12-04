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
// Backward compatible: questions without a "type" field are treated as MCQ.
function cleanQuestions(input) {
  if (!Array.isArray(input)) return [];
  return input.map(q => {
    const type = String(q.type || "mcq");
    const base = {
      type: type,
      text: String(q.text || "").trim(),
      points: Math.max(1, Number(q.points) || 1),
      explanation: String(q.explanation || "").trim()
    };
    if (type === "true_false") {
      return {
        ...base,
        options: ["True", "False"],
        correctIndex: Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex <= 1 ? q.correctIndex : 0
      };
    }
    if (type === "matching") {
      const pairs = Array.isArray(q.matchingPairs) ? q.matchingPairs : [];
      return {
        ...base,
        options: [],
        correctIndex: 0,
        matchingPairs: pairs.map(p => ({
          left: String(p.left || "").trim(),
          right: String(p.right || "").trim(),
          matchIndex: Number.isInteger(p.matchIndex) ? p.matchIndex : -1
        }))
      };
    }
    if (type === "fill_in_gaps") {
      const gaps = Array.isArray(q.gaps) ? q.gaps : [];
      return {
        ...base,
        options: [],
        correctIndex: 0,
        gaps: gaps.map(g => ({
          text: String(g.text || "").trim(),
          answers: Array.isArray(g.answers) ? g.answers.map(a => String(a || "").trim()).filter(Boolean) : [],
          points: Math.max(1, Number(g.points) || 1)
        }))
      };
    }
    if (type === "short_answer") {
      return {
        ...base,
        options: [],
        correctIndex: 0,
        expectedAnswers: Array.isArray(q.expectedAnswers) ? q.expectedAnswers.map(a => String(a || "").trim()).filter(Boolean) : [],
        markingGuide: String(q.markingGuide || "").trim()
      };
    }
    // MCQ (default, backward compatible)
    return {
      ...base,
      options: Array.isArray(q.options) ? q.options.map(o => String(o || "").trim()) : [],
      correctIndex: Number.isInteger(q.correctIndex) ? q.correctIndex : 0
    };
  });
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
// Backward compatible: questions without a "type" field are validated as MCQ.
function validateDraft(body, questions) {
  if (!String(body.title || "").trim()) return "Test name is required";
  if (!String(body.subject || "").trim()) return "Subject / Class is required";
  if (!(Number(body.durationMinutes) > 0)) return "Duration must be at least 1 minute";
  if (!questions.length) return "Test must have at least 1 question";
  for (let i = 0; i < questions.length; i++) {
    const q = questions[i];
    const type = String(q.type || "mcq");
    if (!q.text) return `Question ${i + 1}: text is required`;
    if (!(q.points > 0)) return `Question ${i + 1}: points must be at least 1`;

    if (type === "mcq") {
      if (q.options.length < 2) return `Question ${i + 1}: add at least 2 options`;
      if (q.options.some(option => !option)) return `Question ${i + 1}: fill every option`;
      if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex >= q.options.length) {
        return `Question ${i + 1}: select the correct answer`;
      }
    } else if (type === "true_false") {
      if (!Number.isInteger(q.correctIndex) || q.correctIndex < 0 || q.correctIndex > 1) {
        return `Question ${i + 1}: select True or False`;
      }
    } else if (type === "matching") {
      if (!Array.isArray(q.matchingPairs) || q.matchingPairs.length < 2) {
        return `Question ${i + 1}: add at least 2 matching pairs`;
      }
      const validPairs = q.matchingPairs.every(p => p.left && p.right);
      if (!validPairs) return `Question ${i + 1}: fill every matching pair`;
      const usedRight = new Set();
      const usedLeft = new Set();
      for (const p of q.matchingPairs) {
        if (usedLeft.has(p.left) || usedRight.has(p.right)) {
          return `Question ${i + 1}: matching items must be unique`;
        }
        usedLeft.add(p.left);
        usedRight.add(p.right);
      }
    } else if (type === "fill_in_gaps") {
      if (!Array.isArray(q.gaps) || q.gaps.length < 1) {
        return `Question ${i + 1}: add at least one gap`;
      }
      const validGaps = q.gaps.every(g => g.text && g.answers && g.answers.length > 0);
      if (!validGaps) return `Question ${i + 1}: every gap needs text and at least one answer`;
    } else if (type === "short_answer") {
      if (!Array.isArray(q.expectedAnswers) || q.expectedAnswers.length < 1) {
        return `Question ${i + 1}: add at least one expected answer`;
      }
      if (!q.markingGuide) return `Question ${i + 1}: marking guide is required`;
    }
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
    const skipped = draft.skippedOpenQuestions || 0;
    const loadedCount = draft.questions.length;
    const msgParts = [`Loaded ${loadedCount} question(s) from ${req.file.originalname}`];
    if (skipped > 0) msgParts.push(`Skipped ${skipped} open question(s)`);
    res.json({
      message: msgParts.join(". "),
      test: draft,
      skippedOpenQuestions: skipped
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
      const type = String(q.type || "mcq");
      const points = Number(q.points) || 1;
      const given = answers[i];
      let chosen = -1;
      let correct = false;
      let earned = 0;
      let correctIndex = q.correctIndex;
      let options = q.options;

      if (type === "mcq" || type === "true_false") {
        const g = Number(given);
        chosen = Number.isInteger(g) ? g : -1;
        correct = chosen === q.correctIndex;
        earned = correct ? points : 0;
        if (correct) correctCount++;
      } else if (type === "matching") {
        const pairs = Array.isArray(q.matchingPairs) ? q.matchingPairs : [];
        const studentMatches = Array.isArray(given) ? given : [];
        let matchCount = 0;
        pairs.forEach((pair, pIdx) => {
          const studentMatch = Number(studentMatches[pIdx]);
          if (Number.isInteger(studentMatch) && studentMatch === pair.matchIndex) {
            matchCount++;
          }
        });
        const pairPoints = pairs.length > 0 ? points / pairs.length : 0;
        earned = Math.round(matchCount * pairPoints * 100) / 100;
        score += earned;
        totalPoints += points;
        savedAnswers.push(studentMatches);
        review.push({
          question: i + 1,
          text: q.text,
          options: [],
          given: studentMatches,
          correctIndex: pairs.map(p => p.matchIndex),
          correct: matchCount === pairs.length,
          points: points,
          earned: earned,
          type: "matching",
          matchingPairs: pairs.map(p => ({ left: p.left, right: p.right, matchIndex: p.matchIndex, studentMatch: Number(studentMatches[pIdx]) || -1 }))
        });
        return;
      } else if (type === "fill_in_gaps") {
        const gaps = Array.isArray(q.gaps) ? q.gaps : [];
        const studentAnswers = Array.isArray(given) ? given : [];
        let gapEarned = 0;
        const gapResults = [];
        gaps.forEach((gap, gIdx) => {
          const studentAnswer = String(studentAnswers[gIdx] || "").trim().toLowerCase();
          const isCorrect = gap.answers.some(a => String(a).trim().toLowerCase() === studentAnswer);
          gapEarned += isCorrect ? gap.points : 0;
          gapResults.push({
            text: gap.text,
            answers: gap.answers,
            given: studentAnswers[gIdx] || "",
            correct: isCorrect,
            points: gap.points,
            earned: isCorrect ? gap.points : 0
          });
        });
        earned = Math.round(gapEarned * 100) / 100;
        score += earned;
        totalPoints += points;
        savedAnswers.push(studentAnswers);
        review.push({
          question: i + 1,
          text: q.text,
          options: [],
          given: studentAnswers,
          correctIndex: -1,
          correct: gapResults.every(r => r.correct),
          points: points,
          earned: earned,
          type: "fill_in_gaps",
          gaps: gapResults
        });
        return;
      } else if (type === "short_answer") {
        // Short answers require manual grading. No points awarded yet.
        earned = 0;
        chosen = -1;
        correct = false;
        const studentAnswer = String(given || "").trim();
        savedAnswers.push(studentAnswer);
        review.push({
          question: i + 1,
          text: q.text,
          options: [],
          given: studentAnswer,
          correctIndex: -1,
          correct: null,
          points: points,
          earned: 0,
          type: "short_answer",
          expectedAnswers: q.expectedAnswers,
          markingGuide: q.markingGuide,
          needsManualGrading: true
        });
        totalPoints += points;
        return;
      }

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
        earned: earned,
        type: type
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

module.exports = router;
