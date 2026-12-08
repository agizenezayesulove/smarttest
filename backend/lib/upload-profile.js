const multer = require("multer");
const path = require("path");

const allowedExtensions = [".jpg", ".jpeg", ".png", ".webp"];
const allowedMimes = ["image/jpeg", "image/png", "image/webp"];

// Memory storage: the route decides where the image is persisted
// (Cloudinary when configured, otherwise local disk) so we never depend on
// a temp-disk path being publicly servable.
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }, // 5MB
  fileFilter: (req, file, cb) => {
    const ext = path.extname(String(file.originalname || "")).toLowerCase();
    if (!allowedExtensions.includes(ext)) {
      return cb(new Error("Only JPEG, PNG, and WebP images are allowed"));
    }
    if (!allowedMimes.includes(file.mimetype)) {
      return cb(new Error("Invalid file type. Only JPEG, PNG, and WebP images are allowed."));
    }
    cb(null, true);
  }
});

module.exports = upload;
