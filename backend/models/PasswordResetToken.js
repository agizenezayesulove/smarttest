const mongoose = require("mongoose");

// Only the SHA-256 hash of the raw token is stored. The raw token exists in
// the email link only, so a database read cannot be used to reset a password.
const passwordResetTokenSchema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true, index: true },
  userId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  // Hash of email + client address, used only for abuse rate limiting.
  requestKey: { type: String, required: true, index: true },
  expiresAt: { type: Date, required: true },
  usedAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now, index: true }
});

// MongoDB removes expired links naturally; validation still checks the date
// so an expired token is rejected even before the TTL cleanup runs.
passwordResetTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
passwordResetTokenSchema.index({ requestKey: 1, createdAt: -1 });

module.exports = mongoose.model("PasswordResetToken", passwordResetTokenSchema);
