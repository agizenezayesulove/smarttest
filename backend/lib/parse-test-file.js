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

// Split a line that holds multiple side-by-side options (two-column layout).
// Example: "A. Programmable Logic Controller   B. Personal Logic Computer"
// Returns [{letter: "A", text: "..."}, {letter: "B", text: "..."}, ...]
function splitOptions(line) {
  const pattern = /\b([A-Z]{1,2})[.)]\s*/gi;
  const matches = [];
  let match;
  while ((match = pattern.exec(line)) !== null) {
    matches.push({ letter: match[1].toUpperCase(), start: match.index, end: match.index + match[0].length });
  }
  const parts = [];
  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].end;
    const end = matches[i + 1] ? matches[i + 1].start : line.length;
    parts.push({ letter: matches[i].letter, text: line.slice(start, end).trim() });
  }
  return parts;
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

    // Two-column layout: multiple options side by side on one line,
    // e.g. "A. Option A   B. Option B   C. Option C   D. Option D"
    if (current) {
      const multi = splitOptions(line);
      if (multi.length >= 2) {
        for (const part of multi) {
          const index = letterIndex(part.letter);
          if (index >= 0 && index < 100) {
            current.options[index] = part.text;
          }
        }
        continue;
      }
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
