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
