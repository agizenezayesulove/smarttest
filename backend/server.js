const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const express = require("express");
const mongoose = require("mongoose");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json({ limit: "2mb" }));

// Read cookies without any extra package.
app.use((req, res, next) => {
  req.cookies = {};
  const parts = (req.headers.cookie || "").split(";");
  for (const part of parts) {
    const equal = part.indexOf("=");
    if (equal > 0) req.cookies[part.slice(0, equal).trim()] = part.slice(equal + 1).trim();
  }
  next();
});

app.use("/api/auth", require("./api/auth"));
app.use("/api/tests", require("./api/tests"));
app.use("/api/results", require("./api/results"));
app.use("/api/monitoring", require("./api/monitoring"));

app.get("/api/me", require("./lib/auth").requireAuth, (req, res) => res.json(req.user));
app.get("/api/health", (req, res) => {
  res.json({ ok: true, mongo: mongoose.connection.readyState === 1 ? "connected" : "disconnected" });
});

app.use("/api", (req, res) => {
  res.status(404).json({ message: "API route not found" });
});

// Local/combined deployments still serve the built frontend. A Vercel backend
// deployment is API-only because the frontend is deployed separately.
const distFolder = path.join(__dirname, "..", "frontend", "dist");
const publicFolder = path.join(__dirname, "..", "frontend", "public");
const serveFrontend = !process.env.VERCEL &&
  (fs.existsSync(distFolder) || fs.existsSync(publicFolder));

if (serveFrontend) {
  app.use(express.static(distFolder));
  app.use(express.static(publicFolder));
  app.use((req, res) => {
    const built = path.join(distFolder, "index.html");
    const source = path.join(publicFolder, "index.html");
    if (fs.existsSync(built)) return res.sendFile(built);
    if (fs.existsSync(source)) return res.sendFile(source);
    return res.status(404).json({ message: "Not found" });
  });
} else {
  app.use((req, res) => res.status(404).json({ message: "Not found" }));
}

app.use((err, req, res, next) => {
  console.error("ERROR:", err.message);
  res.status(500).json({ message: err.message });
});

if (!process.env.MONGO_URL) {
  console.error("MongoDB configuration error: MONGO_URL is missing in backend/.env");
} else {
  // The Atlas URI is read only from backend/.env. Never log its secret value.
  mongoose.connect(process.env.MONGO_URL)
    .then(() => console.log("MongoDB connected"))
    .catch(err => console.error("MongoDB connection error:", err.message));
}

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`HD SCORES running on http://localhost:${PORT}`));
}

module.exports = app;
