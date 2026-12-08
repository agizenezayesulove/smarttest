const crypto = require("crypto");
const express = require("express");
const User = require("../models/User");
const PasswordResetToken = require("../models/PasswordResetToken");
const { hashPassword, verifyPassword, setSession, clearSession, requireAuth } = require("../lib/auth");
const { sendPasswordResetEmail, mailEnabled } = require("../lib/mail");
const uploadProfile = require("../lib/upload-profile");
const { saveProfileImage, deleteProfileImage, deleteLocalUpload } = require("../lib/profile-image-storage");

const router = express.Router();

function publicUser(user) {
  // profileImage is the canonical permanent URL. profilePicture is kept in
  // the response for older clients that still read that field.
  const profileImage = user.profileImage || user.profilePicture || "";
  return {
    id: user._id.toString(),
    name: user.name,
    email: user.email,
    role: user.role,
    code: user.code || "",
    school: user.school || "",
    className: user.className || "",
    classes: user.classes || [],
    profilePicture: profileImage,
    profileImage,
    profileImagePublicId: user.profileImagePublicId || ""
  };
}

const RESET_TTL_MS = 30 * 60 * 1000;
const REQUEST_WINDOW_MS = 60 * 60 * 1000;
const REQUEST_LIMIT = 5;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{20,200}$/;

function cleanEmail(value) {
  return String(value || "").toLowerCase().trim();
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function requestKey(email, req) {
  const address = String(req.ip || (req.socket && req.socket.remoteAddress) || "unknown");
  return crypto.createHash("sha256").update(`${email}|${address}`).digest("hex");
}

function genericForgotResponse() {
  // The same answer is used for known and unknown emails, so the endpoint
  // cannot be used to discover which accounts exist.
  return { message: "If the email is registered, a password reset link has been sent." };
}

function strongEnough(password) {
  const value = String(password || "");
  return value.length >= 8 && /[a-z]/.test(value) && /[A-Z]/.test(value) && /\d/.test(value);
}

// Only durable URLs belong in the database. Temporary browser/blob/data
// values must never become the permanent profile image.
function cleanProfileImageUrl(value) {
  const url = String(value || "").trim();
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  if (/^\/uploads\//i.test(url)) return url;
  return "";
}

function uploadProfileFile(req, res, next) {
  uploadProfile.single("file")(req, res, (error) => {
    if (error) {
      return res.status(400).json({
        message: error.message || "Invalid profile picture upload"
      });
    }
    next();
  });
}

// Only the signed-in user can replace their own image. The file is stored in
// durable cloud storage when configured, and the resulting URL is written to
// the user's MongoDB document before the response is returned.
router.post("/upload-profile-picture", requireAuth, uploadProfileFile, async (req, res) => {
  if (!req.file) {
    return res.status(400).json({ message: "No file uploaded" });
  }

  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ message: "Account not found" });

    const previousImage = user.profileImage || user.profilePicture || "";
    const previousPublicId = user.profileImagePublicId || "";

    const saved = await saveProfileImage(req.file);

    user.profileImage = saved.url;
    user.profilePicture = saved.url;
    user.profileImagePublicId = saved.publicId || "";

    try {
      await user.save();
    } catch (saveError) {
      // The upload succeeded but the database write did not. Remove the new
      // asset so the previous image and user document stay consistent.
      if (saved.publicId) {
        await deleteProfileImage(saved.publicId);
      }
      await deleteLocalUpload(saved.url);
      throw saveError;
    }

    // Clean up the replaced asset only after the new URL is safely stored.
    if (previousPublicId && previousPublicId !== user.profileImagePublicId) {
      await deleteProfileImage(previousPublicId);
    }
    if (previousImage && previousImage !== user.profileImage) {
      await deleteLocalUpload(previousImage);
    }

    res.json({
      message: "Profile picture uploaded successfully",
      profilePicture: user.profileImage,
      profileImage: user.profileImage,
      user: publicUser(user)
    });
  } catch (e) {
    console.error("Profile upload error:", e.message);
    res.status(500).json({
      message: e.message || "Failed to upload profile picture"
    });
  }
});

// Remove the signed-in user's own profile picture.
router.delete("/profile-picture", requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ message: "Account not found" });

    const currentImage = user.profileImage || user.profilePicture || "";
    const currentPublicId = user.profileImagePublicId || "";

    user.profileImage = "";
    user.profilePicture = "";
    user.profileImagePublicId = "";
    await user.save();

    if (currentPublicId) {
      await deleteProfileImage(currentPublicId);
    }
    await deleteLocalUpload(currentImage);

    res.json({
      message: "Profile picture removed",
      user: publicUser(user)
    });
  } catch (e) {
    console.error("Profile picture remove error:", e.message);
    res.status(500).json({ message: "Failed to remove profile picture" });
  }
});

router.post("/register", async (req, res) => {
  try {
    const { name, email, password, role, code, school, className, classes, profilePicture, profileImage } = req.body;
    if (!name || !email || !password) {
      return res.status(400).json({ message: "Name, email and password are required" });
    }
    if (String(password).length < 4) {
      return res.status(400).json({ message: "Password must be at least 4 characters" });
    }
    const r = role === "teacher" ? "teacher" : "student";
    const cleanEmail = String(email).toLowerCase().trim();
    if (await User.findOne({ email: cleanEmail })) {
      return res.status(400).json({ message: "Email is already in use" });
    }

    let cleanCode = "";
    let cleanSchool = "";
    let cleanClass = "";
    let cleanClasses = [];
    if (r === "student") {
      cleanCode = String(code || "").trim().toUpperCase();
      cleanSchool = String(school || "").trim();
      cleanClass = String(className || "").trim();
      if (!cleanSchool) return res.status(400).json({ message: "School is required for students" });
      if (!cleanClass) return res.status(400).json({ message: "Class is required for students" });
      if (cleanCode) {
        const duplicate = await User.findOne({
          role: "student",
          schoolKey: cleanSchool.toLowerCase(),
          classKey: cleanClass.toLowerCase(),
          code: cleanCode
        });
        if (duplicate) {
          return res.status(400).json({
            message: `Student code "${cleanCode}" is already used in ${cleanSchool} / ${cleanClass}`
          });
        }
      }
    } else {
      // Teachers tell us their school and the classes they teach. Without both,
      // their leaderboard stays empty rather than showing another school's students.
      cleanSchool = String(school || "").trim();
      const rawClasses = Array.isArray(classes) ? classes : String(classes || "").split(/[;,]/);
      cleanClasses = rawClasses.map((value) => String(value || "").trim()).filter(Boolean);
      if (!cleanSchool) return res.status(400).json({ message: "School is required for teachers" });
      if (!cleanClasses.length) {
        return res.status(400).json({ message: "At least one class you teach is required" });
      }
    }

    const requestedProfileImage = cleanProfileImageUrl(profileImage || profilePicture);

    const user = await User.create({
      name: String(name).trim(),
      email: cleanEmail,
      passwordHash: hashPassword(password),
      role: r,
      code: cleanCode || undefined,
      school: cleanSchool,
      className: cleanClass,
      classes: cleanClasses,
      profilePicture: requestedProfileImage,
      profileImage: requestedProfileImage
    });
    setSession(res, user);
    res.status(201).json({ message: "Registered successfully", user: publicUser(user) });
  } catch (e) {
    if (e.code === 11000) {
      if (e.keyPattern && e.keyPattern.email) {
        return res.status(400).json({ message: "Email is already in use" });
      }
      return res.status(400).json({
        message: "That student code is already used in this school and class"
      });
    }
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: String(email || "").toLowerCase().trim() });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ message: "Invalid email or password" });
    }
    setSession(res, user);
    res.json({ message: "Welcome back", user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

router.post("/forgot-password", async (req, res) => {
  const email = cleanEmail(req.body.email);
  if (!EMAIL_PATTERN.test(email) || email.length > 254) {
    return res.status(400).json({ message: "Enter a valid email address" });
  }

  try {
    const key = requestKey(email, req);
    const since = new Date(Date.now() - REQUEST_WINDOW_MS);
    const recent = await PasswordResetToken.countDocuments({ requestKey: key, createdAt: { $gte: since } });
    if (recent >= REQUEST_LIMIT) {
      return res.status(429).json({ message: "Too many reset requests. Try again later." });
    }

    const user = await User.findOne({ email: email }).select("_id email");
    if (user) {
      // A newer link always replaces older ones for the same account.
      await PasswordResetToken.updateMany(
        { userId: user._id, usedAt: null },
        { $set: { usedAt: new Date() } }
      );
      const rawToken = crypto.randomBytes(32).toString("base64url");
      await PasswordResetToken.create({
        tokenHash: hashToken(rawToken),
        userId: user._id,
        requestKey: key,
        expiresAt: new Date(Date.now() + RESET_TTL_MS)
      });

      if (!mailEnabled()) {
        console.warn("SMTP is not configured; password reset emails cannot be delivered.");
      }
      const baseUrl = process.env.APP_BASE_URL
        ? String(process.env.APP_BASE_URL).replace(/\/+$/, "")
        : `${req.protocol}://${req.get("host")}`;
      const resetUrl = `${baseUrl}/?reset=${encodeURIComponent(rawToken)}`;
      try {
        await sendPasswordResetEmail(user.email, resetUrl);
      } catch (mailError) {
        // Never reveal whether the account exists; keep the generic response.
        console.error("Password reset delivery failed:", mailError.message);
      }
    }

    res.json(genericForgotResponse());
  } catch (e) {
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

router.get("/reset/:token", async (req, res) => {
  const rawToken = String(req.params.token || "");
  if (!TOKEN_PATTERN.test(rawToken)) {
    return res.status(400).json({ message: "This reset link is invalid" });
  }
  try {
    const record = await PasswordResetToken.findOne({ tokenHash: hashToken(rawToken) })
      .select("expiresAt usedAt");
    if (!record || record.usedAt || record.expiresAt.getTime() <= Date.now()) {
      return res.status(400).json({ message: "This reset link has expired or has already been used. Request a new one." });
    }
    res.json({ valid: true });
  } catch (e) {
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

router.post("/reset/:token", async (req, res) => {
  const rawToken = String(req.params.token || "");
  if (!TOKEN_PATTERN.test(rawToken)) {
    return res.status(400).json({ message: "This reset link is invalid" });
  }

  const password = req.body.password;
  const confirmPassword = req.body.confirmPassword;
  if (password !== confirmPassword) {
    return res.status(400).json({ message: "Passwords do not match" });
  }
  if (!strongEnough(password)) {
    return res.status(400).json({ message: "Password must be at least 8 characters with an uppercase letter, a lowercase letter and a number" });
  }

  try {
    // Atomic claim: two simultaneous submissions cannot both consume a link.
    const record = await PasswordResetToken.findOneAndUpdate(
      {
        tokenHash: hashToken(rawToken),
        usedAt: null,
        expiresAt: { $gt: new Date() }
      },
      { $set: { usedAt: new Date() } },
      { new: true }
    );
    if (!record) {
      return res.status(400).json({ message: "This reset link has expired or has already been used. Request a new one." });
    }

    const user = await User.findById(record.userId).select("_id passwordHash");
    if (!user) {
      return res.status(400).json({ message: "This reset link has expired or has already been used. Request a new one." });
    }
    user.passwordHash = hashPassword(password);
    await user.save();
    await PasswordResetToken.updateMany(
      { userId: user._id, usedAt: null },
      { $set: { usedAt: new Date() } }
    );

    res.json({ message: "Password reset successfully. You can now log in." });
  } catch (e) {
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

router.post("/logout", (req, res) => {
  clearSession(res);
  res.json({ message: "Logged out" });
});

// Teachers registered before the school/classes rule can complete their
// profile here; their leaderboard fills as soon as the scope is saved.
router.put("/profile", requireAuth, async (req, res) => {
  try {
    const user = await User.findById(req.user.id);
    if (!user) return res.status(401).json({ message: "Account not found" });
    const school = String(req.body.school || "").trim();
    const rawClasses = Array.isArray(req.body.classes)
      ? req.body.classes
      : String(req.body.classes || "").split(/[;,]/);
    const classes = rawClasses.map((value) => String(value || "").trim()).filter(Boolean);
    if (school) user.school = school;
    if (classes.length) user.classes = classes;

    const incomingProfileImage = req.body.profileImage !== undefined
      ? req.body.profileImage
      : req.body.profilePicture;
    const currentProfileImage = user.profileImage || user.profilePicture || "";
    let imageToDelete = null;

    if (incomingProfileImage !== undefined) {
      const rawProfileImage = String(incomingProfileImage || "").trim();
      const nextProfileImage = cleanProfileImageUrl(rawProfileImage);

      if (!rawProfileImage && currentProfileImage) {
        // Explicit removal. The asset is deleted only after the empty value is
        // saved successfully.
        imageToDelete = {
          url: currentProfileImage,
          publicId: user.profileImagePublicId || ""
        };
        user.profileImage = "";
        user.profilePicture = "";
        user.profileImagePublicId = "";
      } else if (nextProfileImage && !currentProfileImage) {
        // Backward compatibility for older clients that saved an uploaded URL
        // through this route.
        user.profileImage = nextProfileImage;
        user.profilePicture = nextProfileImage;
      }
      // A non-empty value that differs from the stored one is ignored here:
      // replacement is owned by POST /upload-profile-picture, so a stale
      // client can never overwrite a newer upload.
    }

    await user.save();

    if (imageToDelete) {
      if (imageToDelete.publicId) {
        await deleteProfileImage(imageToDelete.publicId);
      }
      await deleteLocalUpload(imageToDelete.url);
    }

    res.json({ message: "Profile updated", user: publicUser(user) });
  } catch (e) {
    res.status(500).json({ message: "Sorry, the system is under development. Please try again later." });
  }
});

module.exports = router;

