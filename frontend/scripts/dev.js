import { spawn } from "node:child_process";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "..");
const backendFolder = path.join(root, "..", "backend");
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");

const API_PORT = 3001;
const APP_PORT = 3000;

function portIsBusy(port) {
  return new Promise(resolve => {
    const check = net.createServer();
    check.once("error", () => resolve(true));
    check.once("listening", () => check.close(() => resolve(false)));
    check.listen(port);
  });
}

const children = [];
function run(command, args, cwd, env) {
  const child = spawn(command, args, {
    cwd: cwd,
    stdio: "inherit",
    env: env || process.env
  });
  children.push(child);
  child.on("exit", code => { if (code) process.exit(code); });
  return child;
}

function stop() {
  for (const child of children) child.kill();
  process.exit(0);
}
process.on("SIGINT", stop);
process.on("SIGTERM", stop);

if (await portIsBusy(API_PORT)) {
  console.log("API already running on port " + API_PORT + ".");
} else {
  console.log("Starting API on port " + API_PORT + " ...");
  run(process.execPath, ["server.js"], backendFolder, { ...process.env, PORT: String(API_PORT) });
}

console.log("Starting Vite on http://localhost:" + APP_PORT);
run(process.execPath, [viteBin], root);
