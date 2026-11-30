export async function api(path, method = "GET", body) {
  const options = {
    method: method,
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" }
  };
  if (body !== undefined) options.body = JSON.stringify(body);

  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Error " + response.status);
  return data;
}

// Upload a file without setting Content-Type; the browser adds the boundary.
export async function uploadApi(path, file) {
  const form = new FormData();
  form.append("file", file);
  const response = await fetch(path, {
    method: "POST",
    credentials: "same-origin",
    body: form
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "Error " + response.status);
  return data;
}

export function fmtDate(value) {
  if (!value) return "-";
  return new Date(value).toLocaleString("en-GB", {
    day: "2-digit", month: "short", year: "numeric",
    hour: "2-digit", minute: "2-digit"
  });
}

export function letter(index) {
  // A, B, ... Z, AA, AB ... so a teacher can add as many options as needed.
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
