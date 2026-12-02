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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

module.exports = router;
