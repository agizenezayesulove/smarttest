const crypto = require("crypto");
const User = require("../models/User");

const SECRET = process.env.SESSION_SECRET || "change-this-secret-in-production";
const COOKIE = "exam_session";
const MAX_AGE = 7 * 24 * 60 * 60 * 1000;
const CROSS_SITE = Boolean(process.env.VERCEL) || process.env.NODE_ENV === "production";
const COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: CROSS_SITE ? "none" : "lax",
  secure: CROSS_SITE,
  path: "/"
};

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const hash = crypto.scryptSync(String(password), salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

function verifyPassword(password, stored) {
  try {
    const [salt, hash] = String(stored).split(":");
    const test = crypto.scryptSync(String(password), salt, 64);
    return crypto.timingSafeEqual(Buffer.from(hash, "hex"), test);
  } catch {
    return false;
  }
}

function signToken(payload) {
  const body = Buffer.from(JSON.stringify({ ...payload, iat: Date.now() })).toString("base64url");
  const sig = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
  return `${body}.${sig}`;
}

function verifyToken(token) {
  try {
    const [body, sig] = String(token).split(".");
    const expected = crypto.createHmac("sha256", SECRET).update(body).digest("base64url");
    if (sig !== expected) return null;
    const data = JSON.parse(Buffer.from(body, "base64url").toString());
    if (Date.now() - data.iat > MAX_AGE) return null;
    return data;
  } catch {
    return null;
  }
}

function setSession(res, user) {
  res.cookie(COOKIE, signToken({ id: user._id.toString(), role: user.role }), {
    ...COOKIE_OPTIONS,
    maxAge: MAX_AGE
  });
}

function clearSession(res) {
  res.clearCookie(COOKIE, COOKIE_OPTIONS);
}

function readSession(req) {
  const raw = req.cookies && req.cookies[COOKIE];
  return raw ? verifyToken(raw) : null;
}

async function requireAuth(req, res, next) {
  const session = readSession(req);
  if (!session) return res.status(401).json({ message: "You must log in first" });
  try {
    const user = await User.findById(session.id);
    if (!user) return res.status(401).json({ message: "Account not found" });
    const profileImage = user.profileImage || user.profilePicture || "";
    req.user = {
      id: session.id,
      role: user.role,
      name: user.name,
      email: user.email,
      code: user.code || "",
      school: user.school || "",
      schoolKey: user.schoolKey || "",
      className: user.className || "",
      classes: user.classes || [],
      classKeys: user.classKeys || [],
      profilePicture: profileImage,
      profileImage: profileImage,
      profileImagePublicId: user.profileImagePublicId || ""
    };
    next();
  } catch (e) {
    res.status(401).json({ message: "Invalid session" });
  }
}

function requireRole(role) {
  return (req, res, next) => {
    if (req.user.role !== role) return res.status(403).json({ message: "You do not have permission to do this" });
    next();
  };
}

module.exports = {
  hashPassword,
  verifyPassword,
  setSession,
  clearSession,
  readSession,
  requireAuth,
  requireRole
};
