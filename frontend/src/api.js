
const apiUrlFromEnv = String(import.meta.env.VITE_API_URL || "").trim();

const PRODUCTION_API_URL = (
  apiUrlFromEnv || "https://test-backend-2pte.onrender.com"
).replace(/\/+$/, "");

const API_URL = import.meta.env.PROD ? PRODUCTION_API_URL : "";

export function getApiUrl(path) {
  return `${API_URL}${path.startsWith("/") ? path : `/${path}`}`;
}

// Profile pictures may be stored as a relative /uploads path (served by the
// backend) or as a data/blob URL. Resolve relative paths against the API host
// so images load in production as well as during local development.
export function profilePictureUrl(value) {
  const source = String(value || "").trim();
  if (!source) return "";
  if (/^(?:data:|blob:|https?:)/i.test(source)) return source;
  return getApiUrl(source);
}

export async function api(path, method = "GET", body) {
  const options = {
    method,
    credentials: "include",
    headers: { "Content-Type": "application/json" }
  };

  if (body !== undefined) {
    options.body = JSON.stringify(body);
  }

  const response = await fetch(getApiUrl(path), options);
  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "Error " + response.status);
  }

  return data;
}

// Upload files without manually setting Content-Type.
export async function uploadApi(path, file) {
  const form = new FormData();
  form.append("file", file);

  const response = await fetch(getApiUrl(path), {
    method: "POST",
    credentials: "include",
    body: form
  });

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(data.message || "Error " + response.status);
  }

  return data;
}

export function fmtDate(value) {
  if (!value) return "-";

  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  });
}

export function letter(index) {
  let number = index + 1;
  let text = "";

  while (number > 0) {
    number--;
    text = String.fromCharCode(65 + (number % 26)) + text;
    number = Math.floor(number / 26);
  }

  return text;
}

export function pctClass(percent) {
  if (percent >= 80) return "hi";
  if (percent < 50) return "lo";
  return "";
}
