const express = require("express");
const Test = require("../models/Test");
const Attempt = require("../models/Attempt");
const User = require("../models/User");
const XLSX = require("xlsx");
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    [`${meta.systemName}${meta.schoolName ? " · " + meta.schoolName : ""}`],
    [`Date generated: ${meta.generatedAt}`, `Selected range: ${meta.rangeLabel}`],
    [],
    EXPORT_HEADERS,
    ...selectedRows.map(row => [
      row.rank, row.name, row.code, row.school, row.className, row.testTitle,
      row.subject, row.totalPoints, row.score, `${row.percentage}%`, row.submittedAt
    ]),
    [],
    [`Generated by ${meta.systemName} · Confidential · Teacher review only`]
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

async function buildExportPdf(selectedRows, meta) {
  const { default: PDFDocument } = await import("pdfkit");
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
        .text(`${meta.systemName}${meta.schoolName ? " · " + meta.schoolName : ""}`, left, 40, { width: contentWidth, align: "left" })
        .text(`Generated: ${meta.generatedAt}    |    Selected range: ${meta.rangeLabel}`, left, 52, { width: contentWidth, align: "left" });
      doc.moveTo(left, 66).lineTo(left + contentWidth, 66).strokeColor("#E2E8F0").lineWidth(0.7).stroke();
      // Keep the footer inside the printable margins: text below them would
      // make PDFKit start a new page (and re-enter this listener).
      const footerY = doc.page.height - doc.page.margins.bottom - 12;
      doc.font("Helvetica").fontSize(7.5).fillColor("#64748B")
        .text(`Generated by ${meta.systemName} · Confidential · Teacher review only · Page ${pageNumber}`,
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
    if (!res.headersSent) return res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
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
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

module.exports = router;
