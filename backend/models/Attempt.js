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
