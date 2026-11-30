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
