const nodemailer = require("nodemailer");

let cachedTransporter = null;

function mailEnabled() {
  return !!(process.env.SMTP_HOST && process.env.SMTP_FROM);
}

function transporter() {
  if (cachedTransporter) return cachedTransporter;
  const port = Number(process.env.SMTP_PORT || 587);
  cachedTransporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: port,
    secure: port === 465,
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || "" }
      : undefined
  });
  return cachedTransporter;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);
}

async function sendPasswordResetEmail(to, resetUrl) {
  if (!mailEnabled()) return;
  await transporter().sendMail({
    from: process.env.SMTP_FROM,
    to: to,
    subject: "HD SCORES — reset your password",
    text: `Use this link to reset your HD SCORES password. It expires in 30 minutes:\n\n${resetUrl}\n\nIf you did not request this, you can ignore this message.`,
    html: `<div style="font-family:Segoe UI,Arial,sans-serif;max-width:560px;margin:auto;color:#172033">
      <h1 style="font-size:22px;color:#1e3a8a;margin:0 0 16px">HD SCORES</h1>
      <p>Use the button below to reset your password. This link expires in 30 minutes.</p>
      <p style="margin:24px 0"><a href="${escapeHtml(resetUrl)}" style="background:#2563eb;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:600">Reset password</a></p>
      <p style="color:#64748b;font-size:13px">If you did not request a password reset, you can ignore this message.</p>
    </div>`
  });
}

module.exports = { mailEnabled, sendPasswordResetEmail };
