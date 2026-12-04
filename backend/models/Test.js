const mongoose = require("mongoose");

const questionSchema = new mongoose.Schema({
  text: { type: String, required: true },
  // Question type: "mcq" (default, backward compatible), "true_false",
  // "matching", "fill_in_gaps", "short_answer".
  type: { type: String, enum: ["mcq", "true_false", "matching", "fill_in_gaps", "short_answer"], default: "mcq" },
  options: { type: [String], default: [] },
  correctIndex: { type: Number, min: 0 },
  points: { type: Number, required: true, min: 1, default: 1 },
  // True/False: no options needed; correctIndex 0=True, 1=False.
  // Matching: pairs [{ left: String, right: String, matchIndex: Number }]
  matchingPairs: { type: [Object], default: [] },
  // Fill in the gaps: gaps [{ text: String, answers: [String], points: Number }]
  gaps: { type: [Object], default: [] },
  // Short answer: expected answers and marking guide (manual grading).
  expectedAnswers: { type: [String], default: [] },
  markingGuide: { type: String, default: "" },
  // Optional explanation shown after submission.
  explanation: { type: String, default: "" }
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
