const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, ".env") });
const express = require("express");
const mongoose = require("mongoose");

const app = express();
const PORT = process.env.PORT || 3000;
let mongoError = null;

// Cache the Mongoose connection across Vercel serverless invocations.
// Without this, every cold start opens a new connection that can be
// abruptly closed when the function instance is recycled, causing
// intermittent "disconnected" and "buffering timed out" errors.
const cached = globalThis.__mongooseCache ||
  (globalThis.__mongooseCache = { conn: null, promise: null, error: null });

const MONGO_OPTIONS = {
  bufferCommands: false,          // fail fast instead of buffering when disconnected
  maxPoolSize: 10,                // limit concurrent connections per function instance
  serverSelectionTimeoutMS: 5000, // give up quickly if Atlas is unreachable
  socketTimeoutMS: 45000,         // close stale sockets
  family: 4,                      // prefer IPv4 (important in serverless environments)
};

const ALLOWED_ORIGINS = new Set([
  "https://smarttest-appa.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) res.vary("Origin");
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  }
  if (req.method === "OPTIONS") return res.status(204).end();
  next();
});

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
  const readyState = mongoose.connection.readyState;
  const mongo = readyState === 1 ? "connected" : readyState === 2 ? "connecting" : "disconnected";
  const payload = { ok: true, mongo, mongoConfigured: Boolean(process.env.MONGO_URL) };
  if (mongo !== "connected") payload.mongoError = cached.error || mongoError;
  res.json(payload);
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
  mongoError = "MONGO_URL is not configured in this deployment";
  console.error("MongoDB configuration error:", mongoError);
  cached.error = mongoError;
} else {
  // Ensure the connection is complete before any route handles a request.
  // With bufferCommands: false, Mongoose throws instead of buffering when
  // not connected, so we await connect() at module load.
  ;(async () => {
    if (cached.conn) return; // reused from a previous invocation
    if (!cached.promise) {
      cached.promise = mongoose
        .connect(process.env.MONGO_URL, MONGO_OPTIONS)
        .then(() => {
          cached.conn = mongoose.connection;
          cached.error = null;
          console.log("MongoDB connected");
        })
        .catch((err) => {
          cached.error = String(err && err.message ? err.message : err).slice(0, 300);
          cached.promise = null; // allow retry on next invocation
          console.error("MongoDB connection error:", cached.error);
        });
    }
    try {
      await cached.promise;
    } catch {
      // connection failed; routes will report the error via /api/health
    }
  })();
}

// Track connection lifecycle so we can see disconnects in /api/health.
mongoose.connection.on("disconnected", () => {
  console.warn("MongoDB disconnected");
  cached.conn = null;
  cached.promise = null;
  cached.error = "MongoDB disconnected";
});
mongoose.connection.on("reconnected", () => {
  console.log("MongoDB reconnected");
  cached.conn = mongoose.connection;
  cached.error = null;
});
mongoose.connection.on("error", (err) => {
  cached.error = String(err && err.message ? err.message : err).slice(0, 300);
  console.error("MongoDB connection error:", cached.error);
});

if (!process.env.VERCEL) {
  app.listen(PORT, () => console.log(`HD SCORES running on http://localhost:${PORT}`));
}

module.exports = app;
