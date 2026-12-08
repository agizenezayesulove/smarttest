const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const uploadDir = path.resolve(__dirname, "..", "public", "uploads", "profile-pictures");
let warnedLocalFallback = false;

function ensureDir() {
  if (!fs.existsSync(uploadDir)) fs.mkdirSync(uploadDir, { recursive: true });
}

function hasCloudinary() {
  return Boolean(
    process.env.CLOUDINARY_CLOUD_NAME &&
    process.env.CLOUDINARY_API_KEY &&
    process.env.CLOUDINARY_API_SECRET
  );
}

function extFrom(file) {
  const ext = path.extname(String(file.originalname || "")).toLowerCase();
  if ([".jpg", ".jpeg", ".png", ".webp"].includes(ext)) return ext;
  const mime = String(file.mimetype || "").toLowerCase();
  if (mime === "image/png") return ".png";
  if (mime === "image/webp") return ".webp";
  return ".jpg";
}

async function uploadBufferToCloudinary(file) {
  // Lazy require so the app still runs when cloudinary isn't installed/configured.
  const cloudinary = require("cloudinary").v2;
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure: true
  });

  const folder = process.env.CLOUDINARY_PROFILE_FOLDER || "hd-scores/profile-pictures";
  const publicId = `user-${Date.now()}-${crypto.randomBytes(6).toString("hex")}`;

  const result = await new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      {
        folder,
        public_id: publicId,
        resource_type: "image",
        overwrite: false,
        transformation: [{ width: 512, height: 512, crop: "limit", quality: "auto" }]
      },
      (error, uploaded) => (error ? reject(error) : resolve(uploaded))
    );
    stream.end(file.buffer);
  });

  return { url: result.secure_url, publicId: result.public_id };
}

async function saveProfileImage(file) {
  if (!file || !file.buffer) throw new Error("No image file provided");

  if (hasCloudinary()) {
    return uploadBufferToCloudinary(file);
  }

  // Local/dev fallback: persist to backend/public/uploads/profile-pictures.
  // Durable on persistent disks; NOT durable on ephemeral hosts (e.g. Vercel/Render free).
  if (process.env.NODE_ENV === "production" && !warnedLocalFallback) {
    warnedLocalFallback = true;
    console.warn(
      "Cloudinary is not configured. Profile images are using local disk and may be lost on redeploy. Set CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET for permanent storage."
    );
  }
  ensureDir();
  const name = `profile-${Date.now()}-${crypto.randomBytes(6).toString("hex")}${extFrom(file)}`;
  const full = path.join(uploadDir, name);
  await fs.promises.writeFile(full, file.buffer);
  return { url: `/uploads/profile-pictures/${name}`, publicId: "" };
}

async function deleteProfileImage(publicId) {
  const id = String(publicId || "").trim();
  if (!id) return;
  if (!hasCloudinary()) return;
  try {
    const cloudinary = require("cloudinary").v2;
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
      secure: true
    });
    await cloudinary.uploader.destroy(id, { resource_type: "image" });
  } catch (e) {
    console.warn("Old profile image delete skipped:", e.message);
  }
}

function isLocalUploadUrl(url) {
  const value = String(url || "");
  return value.startsWith("/uploads/profile-pictures/");
}

async function deleteLocalUpload(url) {
  const value = String(url || "");
  if (!isLocalUploadUrl(value)) return;
  const name = path.basename(value);
  const full = path.join(uploadDir, name);
  try {
    await fs.promises.unlink(full);
  } catch (e) {
    if (e.code !== "ENOENT") console.warn("Old local profile image delete skipped:", e.message);
  }
}

module.exports = { hasCloudinary, saveProfileImage, deleteProfileImage, deleteLocalUpload, isLocalUploadUrl };