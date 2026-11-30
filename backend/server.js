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

// Development: Vite serves the app on 3000 and proxies /api here (3001).
// Production: npm run build creates frontend/dist, served by this server on 3000.
const distFolder = path.join(__dirname, "..", "frontend", "dist");
const publicFolder = path.join(__dirname, "..", "frontend", "public");
app.use(express.static(distFolder));
app.use(express.static(publicFolder));
app.use((req, res) => {
  const built = path.join(distFolder, "index.html");
  const source = path.join(publicFolder, "index.html");
  res.sendFile(fs.existsSync(built) ? built : source);
});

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

app.listen(PORT, () => console.log(`HD SCORES running on http://localhost:${PORT}`));
