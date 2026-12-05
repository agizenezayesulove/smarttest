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

// Keywords that indicate an Open Question (free-text descriptive answer).
// These are checked in the question text/instructions, not the answer length.
const OPEN_QUESTION_KEYWORDS = [
  "explain", "describe", "discuss", "analyze", "analyse", "elaborate",
  "write an essay", "essay", "comment on", "evaluate", "critically",
  "justify", "interpret", "illustrate", "demonstrate", "compare and contrast",
  "outline", "state and explain", "give reasons", "account for"
];

// Detect whether a question text/instruction indicates an Open Question
// (free-text descriptive answer requiring independent explanation).
function isOpenQuestionText(questionText) {
  const text = String(questionText || "").toLowerCase();
  return OPEN_QUESTION_KEYWORDS.some(keyword => text.includes(keyword));
}

// Split a line into True/False answer tokens.
// Recognizes "True", "False", "T", "F" and case variations.
function splitTrueFalse(value) {
  const text = String(value || "").trim();
  const upper = text.toUpperCase();
  if (/^(TRUE|T)$/.test(upper)) return 0;
  if (/^(FALSE|F)$/.test(upper)) return 1;
  return -1;
}

// Detect whether a block has lettered MCQ options (A. B. C. ...).
function hasLetteredOptions(lines, startIndex) {
  for (let k = startIndex; k < lines.length; k++) {
    const line = String(lines[k] || "").trim();
    if (!line) continue;
    if (/^\s*(?:Q\s*)?\d+[.)]\s/.test(line)) break;
    if (/^\s*[A-Za-z]{1,2}[.)]\s/.test(line)) return true;
  }
  return false;
}

// Detect whether a question block looks like True/False.
// A True/False question has no lettered options and its answer is "True"/"False",
// possibly just "True" or "False" on a line by itself.
function isTrueFalseBlock(lines, startIndex) {
  for (let k = startIndex; k < lines.length; k++) {
    const line = String(lines[k] || "").trim();
    if (!line) continue;
    // Stop at the next numbered question.
    if (/^\s*(?:Q\s*)?\d+[.)]\s/.test(line)) break;
    // An explicit True/False answer confirms the type.
    if (/^\s*(?:answer|correct(?:\s+answer)?)\s*[:\-]\s*(true|false|t|f)\b/i.test(line)) {
      return true;
    }
    // A bare "True" or "False" on its own line also indicates True/False.
    if (/^\s*(true|false|t|f)\s*$/i.test(line)) {
      return true;
    }
    // If we see lettered options, it is not True/False.
    if (/^\s*[A-Za-z]{1,2}[.)]\s/.test(line)) return false;
  }
  return false;
}

// Detect whether a question block looks like Matching.
// Matching questions use "Match", "Column", or pair patterns like "A-1", "1-A", "HTML - Structures pages".
function isMatchingBlock(lines, startIndex) {
  for (let k = startIndex; k < lines.length; k++) {
    const line = String(lines[k] || "").trim();
    if (!line) continue;
    if (/^\s*(?:Q\s*)?\d+[.)]\s/.test(line)) break;
    if (/match|column|pair/i.test(line)) return true;
    // Pair pattern: "A - 1" or "1 - A" or "HTML - Structures web pages"
    if (/^.{1,60}\s*[-–—]\s*.{1,60}\s*$/.test(line)) return true;
  }
  return false;
}

// Detect whether a question block contains Fill in the Gaps placeholders.
// Placeholders are runs of underscores: "_____" or "______".
function isFillInGapsBlock(questionText, lines, startIndex) {
  // Check the question text itself first (placeholders are usually inline).
  if (/_{5,}/.test(questionText)) return true;
  for (let k = startIndex; k < lines.length; k++) {
    const line = String(lines[k] || "").trim();
    if (!line) continue;
    if (/^\s*(?:Q\s*)?\d+[.)]\s/.test(line)) break;
    if (/_{5,}/.test(line)) return true;
  }
  return false;
}

// Parse matching pairs from a block.
// Looks for lines like "HTML - Structures web pages" or "A - 1".
function parseMatchingLines(lines, startIndex) {
  const pairs = [];
  const pairPattern = /^(.{1,80}?)\s*[-–—]\s*(.{1,80}?)\s*$/;
  for (let k = startIndex; k < lines.length; k++) {
    const line = String(lines[k] || "").trim();
    if (!line) continue;
    if (/^\s*(?:Q\s*)?\d+[.)]\s/.test(line)) break;
    if (/^\s*(?:answer|correct(?:\s+answer)?)\s*[:\-]/i.test(line)) continue;
    if (/^\s*(?:points?|marks?)\s*[:\-]/i.test(line)) continue;
    const m = line.match(pairPattern);
    if (m) {
      pairs.push({ left: m[1].trim(), right: m[2].trim(), matchIndex: -1 });
    }
  }
  return pairs;
}

// Parse fill-in-gaps from a block.
// Splits the question text on placeholder runs and collects expected answers
// from following "Answer:" lines (one answer per gap, comma-separated).
function parseFillInGaps(lines, startIndex, questionText) {
  const gaps = [];
  const placeholderPattern = /_{5,}/g;
  let match;
  let lastIndex = 0;
  while ((match = placeholderPattern.exec(questionText)) !== null) {
    gaps.push({ text: questionText.slice(lastIndex, match.index), answers: [], points: 1 });
    lastIndex = match.index + match[0].length;
  }
  gaps.push({ text: questionText.slice(lastIndex), answers: [], points: 1 });

  // Collect answers from "Answer:" lines after this question.
  let gapIdx = 0;
  for (let k = startIndex; k < lines.length; k++) {
    const line = String(lines[k] || "").trim();
    if (!line) continue;
    if (/^\s*(?:Q\s*)?\d+[.)]\s/.test(line)) break;
    const answerLine = line.match(/^\s*(?:answer|correct(?:\s+answer)?)\s*[:\-]\s*(.+)$/i);
    if (answerLine && gapIdx < gaps.length) {
      const answers = answerLine[1].split(",").map(a => a.trim()).filter(Boolean);
      gaps[gapIdx].answers = answers;
      gapIdx++;
    }
  }
  return gaps;
}

// Parse short answer expected answers from "Answer:" lines.
// All answers are collected regardless of length. Open Question detection
// is based on question structure/instructions, not answer length.
function parseShortAnswerAnswers(lines, startIndex) {
  const answers = [];
  for (let k = startIndex; k < lines.length; k++) {
    const line = String(lines[k] || "").trim();
    if (!line) continue;
    if (/^\s*(?:Q\s*)?\d+[.)]\s/.test(line)) break;
    const answerLine = line.match(/^\s*(?:answer|correct(?:\s+answer)?)\s*[:\-]\s*(.+)$/i);
    if (answerLine) {
      answers.push(answerLine[1].trim());
    } else {
      // Also capture bare "True"/"False" answers on their own line.
      const bareAnswer = line.match(/^\s*(true|false|t|f)\s*$/i);
      if (bareAnswer) {
        answers.push(bareAnswer[1]);
      }
    }
  }
  return answers;
}

// Detect question type for a block starting at startIndex.
// Priority: MCQ > True/False > Matching > Fill in Gaps > Short Answer.
// Returns one of: "mcq", "true_false", "matching", "fill_in_gaps", "short_answer".
function detectQuestionType(lines, startIndex, questionText) {
  if (hasLetteredOptions(lines, startIndex)) return "mcq";
  if (isTrueFalseBlock(lines, startIndex)) return "true_false";
  if (isMatchingBlock(lines, startIndex)) return "matching";
  if (isFillInGapsBlock(questionText, lines, startIndex)) return "fill_in_gaps";
  return "short_answer";
}

function optionIndex(value, options) {
  const index = letterIndex(value);
  if (index >= 0 && index < options.length) return index;
  const found = options.findIndex((option) => option.toLowerCase() === String(value || "").trim().toLowerCase());
  return found >= 0 ? found : 0;
}

// Detect an "Answer Key" section header line, e.g. "Answer Key" or "Answer Key (Ibisubizo)".
function isAnswerKeyHeader(line) {
  return /^answer\s*key/i.test(String(line || "").trim());
}

// Parse an answer key entry line like "1. B) Google Chrome's V8 JavaScript engine"
// Returns { questionNumber: 1, answerIndex: 1 } or null.
function parseAnswerKeyEntry(line) {
  const m = String(line || "").trim().match(/^\s*(\d+)[.)]\s*([A-Za-z]{1,2})[.)]/);
  if (!m) return null;
  const qNum = parseInt(m[1], 10);
  const letterIndexVal = letterIndex(m[2]);
  if (letterIndexVal < 0) return null;
  return { questionNumber: qNum, answerIndex: letterIndexVal };
}

function parseQuestions(lines) {
  const questions = [];
  let skippedOpenQuestions = 0;
  let current = null;
  let currentStart = -1;
  let inAnswerKey = false;
  let answerKeyMap = {}; // questionNumber (1-based) -> correct answer index

  function close() {
    if (current) {
      // Finalize type-specific parsing based on the lines after the question text.
      const blockLines = lines.slice(currentStart + 1);
      if (current.type === "true_false") {
        // Answer line determines correctIndex: 0=True, 1=False.
        for (const line of blockLines) {
          const trimmed = String(line || "").trim();
          if (!trimmed) continue;
          if (/^\s*(?:Q\s*)?\d+[.)]\s/.test(trimmed)) break;
          const tf = splitTrueFalse(
            trimmed.replace(/^\s*(?:answer|correct(?:\s+answer)?)\s*[:\-]\s*/i, "")
          );
          if (tf >= 0) current.correctIndex = tf;
        }
      } else if (current.type === "matching") {
        const pairs = parseMatchingLines(blockLines, 0);
        if (pairs.length >= 2) current.matchingPairs = pairs;
      } else if (current.type === "fill_in_gaps") {
        const gaps = parseFillInGaps(blockLines, 0, current.text);
        if (gaps.length > 0) current.gaps = gaps;
      } else if (current.type === "short_answer") {
        const answers = parseShortAnswerAnswers(blockLines, 0);
        if (answers.length > 0) current.expectedAnswers = answers;
      }

      // Apply answer key if we have a mapping for this question number.
      if (current.questionNumber !== undefined && answerKeyMap[current.questionNumber] !== undefined) {
        current.correctIndex = answerKeyMap[current.questionNumber];
      }

      // Detect Open Question based on question structure/instructions,
      // not answer length alone.
      let isOpenQuestion = false;
      let hasContent = false;
      if (current.type === "mcq" && current.options.length > 0) hasContent = true;
      else if (current.type === "true_false" && Number.isInteger(current.correctIndex)) hasContent = true;
      else if (current.type === "matching" && current.matchingPairs.length > 0) hasContent = true;
      else if (current.type === "fill_in_gaps" && current.gaps.length > 0) hasContent = true;
      else if (current.type === "short_answer" && current.expectedAnswers.length > 0) hasContent = true;

      if (current.type === "short_answer") {
        // Open Question indicators:
        // 1. Question text contains open-ended instruction keywords
        //    (explain, describe, discuss, analyze, etc.)
        // 2. Answer is descriptive (multiple sentences), not a short
        //    factual answer.
        const questionText = current.text || "";
        const hasOpenKeywords = isOpenQuestionText(questionText);
        const answers = current.expectedAnswers || [];
        
        if (hasOpenKeywords) {
          // Check if answers are descriptive (long enough to require
          // independent explanation rather than a short factual answer).
          const hasDescriptiveAnswer = answers.some(a => a.length > 100);
          if (hasDescriptiveAnswer) {
            isOpenQuestion = true;
          } else {
            // Open keywords but short answer - keep as Short Answer,
            // flag for teacher review.
            current.reviewNeeded = true;
          }
        }
      }

      // Skip only questions confidently identified as Open Questions.
      if (isOpenQuestion) {
        skippedOpenQuestions++;
      } else if (hasContent) {
        questions.push(current);
      } else if (current.type === "short_answer" && !hasContent) {
        // Short answer with no answers found - uncertain, flag for review.
        current.reviewNeeded = true;
        questions.push(current);
      } else {
        skippedOpenQuestions++;
      }
    }
    current = null;
    currentStart = -1;
  }

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = String(raw || "").trim();
    if (!line) continue;

    // Detect Answer Key header line.
    if (isAnswerKeyHeader(line)) {
      inAnswerKey = true;
      continue;
    }

    // If in answer key mode, parse answer key entries like "1. B) Google Chrome's..."
    // and skip them from normal question parsing.
    if (inAnswerKey) {
      const akEntry = parseAnswerKeyEntry(line);
      if (akEntry) {
        answerKeyMap[akEntry.questionNumber] = akEntry.answerIndex;
      }
      continue;
    }

    const question = line.match(/^\s*(?:Q\s*)?(\d+)[.)]\s+(.+)$/i);
    if (question) {
      close();
      current = {
        text: question[2].trim(),
        type: detectQuestionType(lines, i + 1, question[2].trim()),
        options: [],
        correctIndex: 0,
        points: 1,
        star: -1,
        matchingPairs: [],
        gaps: [],
        expectedAnswers: [],
        markingGuide: "",
        questionNumber: parseInt(question[1], 10)
      };
      currentStart = i;
      continue;
    }

    // Two-column layout: multiple options side by side on one line,
    // e.g. "A. Option A   B. Option B   C. Option C   D. Option D"
    if (current && current.type === "mcq") {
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
    if (option && current && current.type === "mcq") {
      const index = letterIndex(option[2]);
      if (index >= 0 && index < 100) {
        current.options[index] = option[3].trim();
        if (option[1].includes("*")) current.star = index;
      }
      continue;
    }

    const answer = line.match(/^\s*(?:answer|correct(?:\s+answer)?)\s*[:\-]\s*(.+)$/i);
    if (answer && current && current.type === "mcq") {
      current.correctIndex = optionIndex(answer[1], current.options);
      continue;
    }

    const points = line.match(/^\s*(?:points?|marks?)\s*[:\-]\s*(\d+)\s*$/i);
    if (points && current) current.points = Math.max(1, parseInt(points[1], 10));
  }
  close();

  // Apply answer key mapping after all questions are parsed.
  // The answer key section comes after all questions in the document,
  // so we apply it here rather than in close().
  for (const q of questions) {
    if (q.questionNumber !== undefined && answerKeyMap[q.questionNumber] !== undefined) {
      q.correctIndex = answerKeyMap[q.questionNumber];
    }
  }

  return { questions, skippedOpenQuestions };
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
    const type = String(raw.type || "mcq");

    if (type === "mcq") {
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
        type: "mcq",
        text: raw.text,
        options: pairs.map((pair) => pair.text),
        correctIndex: correctIndex,
        points: Math.max(1, Number(raw.points) || 1),
        questionNumber: raw.questionNumber,
        explanation: String(raw.explanation || "").trim()
      });
    } else if (type === "true_false") {
      questions.push({
        type: "true_false",
        text: raw.text,
        options: ["True", "False"],
        correctIndex: Number.isInteger(raw.correctIndex) && raw.correctIndex >= 0 && raw.correctIndex <= 1 ? raw.correctIndex : 0,
        points: Math.max(1, Number(raw.points) || 1),
        questionNumber: raw.questionNumber,
        explanation: String(raw.explanation || "").trim()
      });
    } else if (type === "matching") {
      const pairs = Array.isArray(raw.matchingPairs) ? raw.matchingPairs : [];
      const validPairs = pairs.filter(p => p.left && p.right);
      if (validPairs.length < 2) continue;
      questions.push({
        type: "matching",
        text: raw.text,
        options: [],
        correctIndex: 0,
        points: Math.max(1, Number(raw.points) || 1),
        matchingPairs: validPairs.map(p => ({
          left: String(p.left || "").trim(),
          right: String(p.right || "").trim(),
          matchIndex: Number.isInteger(p.matchIndex) && p.matchIndex >= 0 ? p.matchIndex : -1
        })),
        questionNumber: raw.questionNumber,
        explanation: String(raw.explanation || "").trim()
      });
    } else if (type === "fill_in_gaps") {
      const gaps = Array.isArray(raw.gaps) ? raw.gaps : [];
      const validGaps = gaps.filter(g => g.text && g.answers && g.answers.length > 0);
      if (validGaps.length < 1) continue;
      questions.push({
        type: "fill_in_gaps",
        text: raw.text,
        options: [],
        correctIndex: 0,
        points: Math.max(1, Number(raw.points) || 1),
        gaps: validGaps.map(g => ({
          text: String(g.text || "").trim(),
          answers: Array.isArray(g.answers) ? g.answers.map(a => String(a || "").trim()).filter(Boolean) : [],
          points: Math.max(1, Number(g.points) || 1)
        })),
        questionNumber: raw.questionNumber,
        explanation: String(raw.explanation || "").trim()
      });
    } else if (type === "short_answer") {
      const expected = Array.isArray(raw.expectedAnswers) ? raw.expectedAnswers : [];
      if (expected.length < 1 && !raw.reviewNeeded) continue;
      questions.push({
        type: "short_answer",
        text: raw.text,
        options: [],
        correctIndex: 0,
        points: Math.max(1, Number(raw.points) || 1),
        expectedAnswers: expected.map(a => String(a || "").trim()).filter(Boolean),
        questionNumber: raw.questionNumber,
        markingGuide: String(raw.markingGuide || "").trim(),
        explanation: String(raw.explanation || "").trim(),
        reviewNeeded: raw.reviewNeeded || false
      });
    }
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
  if (extracted.rows) {
    const questions = parseTable(extracted.rows);
    const result = finalize(questions);
    return { ...result, skippedOpenQuestions: 0 };
  }
  const { questions, skippedOpenQuestions } = parseQuestions(lines);
  const result = finalize(questions);
  return { ...result, skippedOpenQuestions };
}

module.exports = { parseTestFile, extract, parseTable, parseQuestions };
