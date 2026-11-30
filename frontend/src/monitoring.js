// Teacher-owned camera monitoring rules. The server applies the same
// sanitisation; these helpers keep the form and the exam view in sync.

export function blankCameraMonitoring() {
  return {
    enabled: false,
    requireCamera: true,
    faceDetectionEnabled: true,
    allowSingleFace: true,
    faceMissingTimeout: 5,
    multipleFaceDetection: true,
    autoSubmitOnFaceMissing: false,
    allowCameraReconnection: false,
    warningMessage: "Please stay in front of your camera."
  };
}

export function cameraMonitoringOf(value) {
  const raw = value && typeof value === "object" ? value : {};
  const fallback = blankCameraMonitoring();
  const bool = (input, key) => typeof input[key] === "boolean" ? input[key] : fallback[key];
  let timeout = Number(raw.faceMissingTimeout);
  if (!Number.isFinite(timeout)) timeout = fallback.faceMissingTimeout;
  timeout = Math.min(120, Math.max(1, Math.round(timeout)));
  const warning = String(raw.warningMessage == null ? "" : raw.warningMessage)
    .trim().slice(0, 300) || fallback.warningMessage;

  const config = {
    enabled: bool(raw, "enabled"),
    requireCamera: bool(raw, "requireCamera"),
    faceDetectionEnabled: bool(raw, "faceDetectionEnabled"),
    allowSingleFace: bool(raw, "allowSingleFace"),
    faceMissingTimeout: timeout,
    multipleFaceDetection: bool(raw, "multipleFaceDetection"),
    autoSubmitOnFaceMissing: bool(raw, "autoSubmitOnFaceMissing"),
    allowCameraReconnection: bool(raw, "allowCameraReconnection"),
    warningMessage: warning
  };
  if (!config.faceDetectionEnabled) {
    config.allowSingleFace = false;
    config.multipleFaceDetection = false;
    config.autoSubmitOnFaceMissing = false;
  }
  if (!config.multipleFaceDetection) config.allowSingleFace = false;
  return config;
}

export function incidentDescription(type) {
  if (type === "face_missing") return "Your face was not detected in front of the camera.";
  if (type === "multiple_faces") return "More than one face was detected in front of the camera.";
  if (type === "camera_disconnected") return "The camera was disconnected or permission was revoked.";
  return "A camera monitoring incident was recorded.";
}
