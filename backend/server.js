
const path = require("path");
const fs = require("fs");

require("dotenv").config({
  path: path.join(__dirname, ".env")
});

const express = require("express");
const mongoose = require("mongoose");

const app = express();
const PORT = process.env.PORT || 3000;

let mongoError = null;
let connectPromise = null;

const SYSTEM_ERROR_MESSAGE =
  "Sorry, the system is under development. Please try again later.";

const MONGO_OPTIONS = {
  bufferCommands: false,
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 30000,
  socketTimeoutMS: 45000,
  family: 4
};

// CORS CONFIGURATION
const ALLOWED_ORIGINS = new Set([
  "https://hd-scores-frontend.vercel.app",
  "http://localhost:3000",
  "http://127.0.0.1:3000"
]);

app.use((req, res, next) => {
  const origin = req.headers.origin;

  if (origin) {
    res.vary("Origin");
  }

  if (origin && ALLOWED_ORIGINS.has(origin)) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Access-Control-Allow-Credentials", "true");

    res.setHeader(
      "Access-Control-Allow-Methods",
      "GET, POST, PUT, PATCH, DELETE, OPTIONS"
    );

    res.setHeader(
      "Access-Control-Allow-Headers",
      "Content-Type, Authorization"
    );

    res.setHeader(
      "Access-Control-Expose-Headers",
      "Content-Disposition"
    );
  }

  // Handle browser preflight requests
  if (req.method === "OPTIONS") {
    if (!origin || !ALLOWED_ORIGINS.has(origin)) {
      return res.status(403).json({
        message: "Origin not allowed"
      });
    }

    return res.status(204).end();
  }

  next();
});

// JSON BODY PARSER
app.use(express.json({ limit: "2mb" }));

// SERVE PROFILE PICTURES AND OTHER UPLOADS
// Files are stored in backend/public/uploads/
const uploadsFolder = path.join(
  __dirname,
  "public",
  "uploads"
);

if (!fs.existsSync(uploadsFolder)) {
  fs.mkdirSync(uploadsFolder, { recursive: true });
}

app.use(
  "/uploads",
  express.static(uploadsFolder, {
    index: false
  })
);

// COOKIE PARSER
app.use((req, res, next) => {
  req.cookies = {};

  const parts = (req.headers.cookie || "").split(";");

  for (const part of parts) {
    const equal = part.indexOf("=");

    if (equal > 0) {
      req.cookies[part.slice(0, equal).trim()] =
        part.slice(equal + 1).trim();
    }
  }

  next();
});

// MONGODB CONNECTION
async function connectMongo() {
  if (!process.env.MONGO_URL) {
    mongoError = "MONGO_URL is not configured";
    throw new Error(mongoError);
  }

  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!connectPromise) {
    connectPromise = mongoose
      .connect(process.env.MONGO_URL, MONGO_OPTIONS)
      .then(() => {
        mongoError = null;
        console.log("MongoDB connected successfully");
      })
      .catch((err) => {
        mongoError = String(
          err && err.message ? err.message : err
        ).slice(0, 300);

        console.error("MongoDB connection error:", mongoError);

        throw err;
      })
      .finally(() => {
        connectPromise = null;
      });
  }

  return connectPromise;
}

// MONGODB EVENTS
mongoose.connection.on("connected", () => {
  mongoError = null;
  console.log("MongoDB connection established");
});

mongoose.connection.on("disconnected", () => {
  console.warn("MongoDB disconnected");
});

mongoose.connection.on("error", (err) => {
  mongoError = String(
    err && err.message ? err.message : err
  ).slice(0, 300);

  console.error("MongoDB connection error:", mongoError);
});

// HEALTH CHECK
app.get("/api/health", (req, res) => {
  const readyState = mongoose.connection.readyState;

  const mongo =
    readyState === 1
      ? "connected"
      : readyState === 2
      ? "connecting"
      : "disconnected";

  res.json({
    ok: true,
    mongo,
    mongoConfigured: Boolean(process.env.MONGO_URL),
    mongoError:
      mongo === "connected"
        ? null
        : mongoError
        ? "Database connection failed. Check server logs."
        : null
  });
});

// ENSURE MONGODB CONNECTION BEFORE API ROUTES
app.use("/api", async (req, res, next) => {
  if (req.path === "/health") {
    return next();
  }

  try {
    await connectMongo();
    next();
  } catch (err) {
    res.status(503).json({
      message: SYSTEM_ERROR_MESSAGE,
      error: "Database connection failed"
    });
  }
});

// EXISTING API ROUTES
app.use("/api/auth", require("./api/auth"));
app.use("/api/tests", require("./api/tests"));
app.use("/api/results", require("./api/results"));
app.use("/api/monitoring", require("./api/monitoring"));

// CURRENT USER
app.get(
  "/api/me",
  require("./lib/auth").requireAuth,
  (req, res) => {
    res.json(req.user);
  }
);

// API 404
app.use("/api", (req, res) => {
  res.status(404).json({
    message: "API route not found"
  });
});

// FRONTEND SERVING FOR LOCAL/COMBINED DEPLOYMENTS
const distFolder = path.join(
  __dirname,
  "..",
  "frontend",
  "dist"
);

const publicFolder = path.join(
  __dirname,
  "..",
  "frontend",
  "public"
);

const serveFrontend =
  !process.env.VERCEL &&
  (
    fs.existsSync(distFolder) ||
    fs.existsSync(publicFolder)
  );

if (serveFrontend) {
  app.use(express.static(distFolder));
  app.use(express.static(publicFolder));

  app.use((req, res) => {
    const built = path.join(distFolder, "index.html");
    const source = path.join(publicFolder, "index.html");

    if (fs.existsSync(built)) {
      return res.sendFile(built);
    }

    if (fs.existsSync(source)) {
      return res.sendFile(source);
    }

    return res.status(404).json({
      message: "Not found"
    });
  });
} else {
  app.use((req, res) => {
    res.status(404).json({
      message: "Not found"
    });
  });
}

// GLOBAL ERROR HANDLER
app.use((err, req, res, next) => {
  console.error("ERROR:", err.message);

  res.status(500).json({
    message: SYSTEM_ERROR_MESSAGE
  });
});

// LOCAL SERVER
if (!process.env.VERCEL) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(
      `HD SCORES running on port ${PORT}`
    );

    connectMongo().catch(() => {
      console.error("Initial MongoDB connection failed");
    });
  });
}

module.exports = app;
