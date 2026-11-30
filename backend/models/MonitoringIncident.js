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
