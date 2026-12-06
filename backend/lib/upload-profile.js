
const multer = require("multer");
const path = require("path");
const fs = require("fs");

// PROFILE PICTURE UPLOAD DIRECTORY
const uploadDir = path.resolve(
  __dirname,
  "..",
  "public",
  "uploads",
  "profile-pictures"
);

// Ensure upload directory exists
if (!fs.existsSync(uploadDir)) {
  fs.mkdirSync(uploadDir, { recursive: true });
}

// ALLOWED IMAGE TYPES
const allowedExtensions = [
  ".jpg",
  ".jpeg",
  ".png",
  ".webp"
];

const allowedMimes = [
  "image/jpeg",
  "image/png",
  "image/webp"
];

// MULTER CONFIGURATION
const upload = multer({
  storage: multer.diskStorage({
    destination: (req, file, cb) => {
      cb(null, uploadDir);
    },

    filename: (req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase();

      const uniqueSuffix =
        Date.now() + "-" + Math.round(Math.random() * 1e9);

      cb(null, `profile-${uniqueSuffix}${ext}`);
    }
  }),

  limits: {
    fileSize: 5 * 1024 * 1024
  },

  fileFilter: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();

    if (!allowedExtensions.includes(ext)) {
      return cb(
        new Error("Only JPEG, PNG, and WebP images are allowed"),
        false
      );
    }

    if (!allowedMimes.includes(file.mimetype)) {
      return cb(
        new Error(
          "Invalid file type. Only JPEG, PNG, and WebP images are allowed."
        ),
        false
      );
    }

    cb(null, true);
  }
});

module.exports = upload;
