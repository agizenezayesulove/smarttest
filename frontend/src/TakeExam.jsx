import React, { useEffect, useRef, useState } from "react";
import { api, letter } from "./api";
import { PROCTOR, shouldAutoCancel, soundLevel } from "./proctor";
import { cameraMonitoringOf, incidentDescription } from "./monitoring";

const MONITOR_INTERVAL_MS = 250;
const HEARTBEAT_MS = 15000;

// Read the teacher's choices safely. A microphone never stands alone, and a
// camera-only device is accepted only when the teacher explicitly allowed it.
export function examSecurity(test) {
  const value = (test && test.antiCheating) || {};
  const requireCamera = value.requireCamera === true;
  const requireMicrophone = requireCamera && value.requireMicrophone === true;
  return {
    requireCamera,
    requireMicrophone,
    allowCameraOnly: requireMicrophone && value.allowCameraOnly === true
  };
}

function deviceLabel(policy) {
  return policy.requireMicrophone ? "camera and microphone" : "camera";
}

function sentence(text) {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function permissionMessage(error, policy) {
  const label = deviceLabel(policy);
  const name = error && error.name;
  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return `Permission for ${label} was denied. Allow access in your browser, then try again.`;
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return `${sentence(label)} not found. Connect the device, or ask your teacher to allow a camera-only device.`;
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return `${sentence(label)} is busy in another app. Close that app and try again.`;
  }
  if (name === "OverconstrainedError") {
    return `Your device cannot provide the requested ${label}. Try again with another device.`;
  }
  if (name === "SecurityError") {
    return `${sentence(label)} access needs HTTPS or localhost.`;
  }
  const detail = error && error.message ? ` ${error.message}` : "";
  return `Could not start ${label}.${detail}`;
}

export default function TakeExam({ test, onCancel, onSubmit, onAutoCancel }) {
  const totalSeconds = test.durationMinutes * 60;
  const policy = examSecurity(test);
  const questionCopyDisabled = test.disableQuestionCopying === true;
  // An enabled cameraMonitoring config takes precedence: the older
  // anti-cheating rules stay untouched for tests that do not use it.
  const initialCameraConfig = cameraMonitoringOf(test && test.cameraMonitoring);
  const [cameraConfig, setCameraConfig] = useState(initialCameraConfig);
  const monitored = cameraConfig.enabled === true;
  const needsDeviceCheck = monitored
    ? cameraConfig.requireCamera
    : policy.requireCamera || policy.requireMicrophone;
  // Automatic cancel only makes sense when both devices are truly present.
  const watchesProctor = !monitored && policy.requireCamera && policy.requireMicrophone && !policy.allowCameraOnly;

  const [seconds, setSeconds] = useState(totalSeconds);
  const [answers, setAnswers] = useState(test.questions.map(q => {
    const type = String(q.type || "mcq");
    if (type === "matching") return (q.matchingPairs || []).map(() => -1);
    if (type === "fill_in_gaps") return (q.gaps || []).map(() => "");
    if (type === "short_answer") return "";
    return -1;
  }));
  const [finished, setFinished] = useState(false);
  const [security, setSecurity] = useState(needsDeviceCheck ? "pending" : "ready");
  const [securityError, setSecurityError] = useState("");
  const [stream, setStream] = useState(null);
  const [cameraOnly, setCameraOnly] = useState(false);
  const [proctorStatus, setProctorStatus] = useState("");
  const streamRef = useRef(null);
  const previewRef = useRef(null);
  const questionsRef = useRef(null);
  const faceDetectorRef = useRef(null);
  const detectorReadyRef = useRef(false);
  const audioReadyRef = useRef(false);
  const lastFaceSeenRef = useRef(Date.now());
  const voiceHitsRef = useRef(0);
  const cancelledByProctorRef = useRef(false);

  // Configurable monitoring state. Everything stays local except incidents,
  // heartbeats and the final submit — no video or audio is uploaded.
  const [cameraStatus, setCameraStatus] = useState(monitored ? "Starting camera..." : "");
  const [faceStatus, setFaceStatus] = useState(monitored ? "Face check starting..." : "");
  const [monitorWarning, setMonitorWarning] = useState("");
  const [countdown, setCountdown] = useState(0);
  const [disconnectAt, setDisconnectAt] = useState(0);
  const monitorSessionRef = useRef(null);
  const answersRef = useRef(answers);
  const secondsRef = useRef(seconds);
  const missingSinceRef = useRef(null);
  const multiSinceRef = useRef(null);
  const reportedRef = useRef({ face_missing: false, multiple_faces: false, camera_disconnected: false });
  const reconnectStartedRef = useRef(false);
  const disconnectSinceRef = useRef(null);
  answersRef.current = answers;
  secondsRef.current = seconds;

  // The teacher's saved rules are the source of truth. The test response also
  // carries them, but this route fetches them again before monitoring starts.
  useEffect(() => {
    if (!initialCameraConfig.enabled) return undefined;
    let cancelled = false;
    api(`/api/tests/${test._id}/monitoring`, "GET")
      .then(data => {
        if (!cancelled && data && data.cameraMonitoring) {
          setCameraConfig(cameraMonitoringOf(data.cameraMonitoring));
        }
      })
      .catch(e => { if (!cancelled) setMonitorWarning(e.message); });
    return () => { cancelled = true; };
  }, [test._id, initialCameraConfig.enabled]);

  // The teacher's rule is scoped to this test's question list. Other exam
  // content, controls and navigation are untouched.
  useEffect(() => {
    if (!questionCopyDisabled) return undefined;
    const node = questionsRef.current;
    if (!node) return undefined;

    function blockQuestionCopy(event) {
      event.preventDefault();
      if (event.type === "copy" && event.clipboardData) {
        event.clipboardData.setData("text/plain", "");
      }
    }
    node.addEventListener("copy", blockQuestionCopy, true);
    node.addEventListener("contextmenu", blockQuestionCopy, true);
    node.addEventListener("selectstart", blockQuestionCopy, true);
    return () => {
      node.removeEventListener("copy", blockQuestionCopy, true);
      node.removeEventListener("contextmenu", blockQuestionCopy, true);
      node.removeEventListener("selectstart", blockQuestionCopy, true);
    };
  }, [questionCopyDisabled, security]);

  function submit(auto, meta) {
    if (finished) return;
    const answered = answers.filter(a => a >= 0).length;
    if (!auto && answered < test.questions.length &&
        !window.confirm(`You answered ${answered} of ${test.questions.length}. Submit anyway?`)) return;
    setFinished(true);
    const extra = monitored
      ? Object.assign({ sessionId: monitorSessionRef.current || undefined }, meta || {})
      : undefined;
    onSubmit(answers, totalSeconds - seconds, auto, extra);
  }

  function autoSubmitFromMonitor(reason) {
    if (finished) return;
    setFinished(true);
    releaseDevices();
    onSubmit(answersRef.current, totalSeconds - secondsRef.current, true, {
      sessionId: monitorSessionRef.current || undefined,
      autoSubmitted: true,
      autoSubmitReason: reason
    });
  }

  function releaseDevices() {
    const active = streamRef.current;
    if (active) active.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    setStream(null);
  }

  function cancelAutomatically(message) {
    if (finished || cancelledByProctorRef.current) return;
    cancelledByProctorRef.current = true;
    setFinished(true);
    releaseDevices();
    if (onAutoCancel) onAutoCancel(message);
    else onCancel();
  }

  async function allowDevices() {
    setSecurityError("");
    setCameraOnly(false);

    // Configurable mode only needs the camera. The microphone rules stay in
    // the older anti-cheating mode above.
    if (monitored) {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        setSecurityError("Camera access needs HTTPS or localhost. Open this page from http://localhost or an HTTPS address.");
        return;
      }
      setSecurity("requesting");
      try {
        const active = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        streamRef.current = active;
        setStream(active);
        setCameraStatus("Camera on · monitoring active");
        setSecurity("ready");
      } catch (e) {
        setSecurity("pending");
        setSecurityError(permissionMessage(e, { requireCamera: true, requireMicrophone: false, allowCameraOnly: false }));
      }
      return;
    }

    const label = deviceLabel(policy);
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setSecurityError(`${sentence(label)} access needs HTTPS or localhost. Open this page from http://localhost or an HTTPS address.`);
      return;
    }

    setSecurity("requesting");
    const video = policy.requireCamera
      ? { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } }
      : false;
    let active = null;

    try {
      active = await navigator.mediaDevices.getUserMedia({
        video: video,
        audio: policy.requireMicrophone
      });
    } catch (firstError) {
      if (policy.requireCamera && policy.requireMicrophone && policy.allowCameraOnly) {
        try {
          active = await navigator.mediaDevices.getUserMedia({ video: video, audio: false });
          setCameraOnly(true);
        } catch (cameraError) {
          const cameraPolicy = { requireCamera: true, requireMicrophone: false, allowCameraOnly: false };
          setSecurity("pending");
          setSecurityError(`${permissionMessage(firstError, policy)} ${permissionMessage(cameraError, cameraPolicy)}`);
          return;
        }
      } else {
        setSecurity("pending");
        setSecurityError(permissionMessage(firstError, policy));
        return;
      }
    }

    streamRef.current = active;
    setStream(active);
    setSecurity("ready");
  }

  // Stop the camera and microphone when the student leaves the exam.
  useEffect(() => () => {
    const active = streamRef.current;
    if (active) active.getTracks().forEach(track => track.stop());
  }, []);

  // Attach the live preview once the browser has granted access.
  useEffect(() => {
    const videoElement = previewRef.current;
    if (!videoElement) return undefined;
    videoElement.srcObject = stream || null;
    if (stream) videoElement.play().catch(() => {});
    return () => { videoElement.srcObject = null; };
  }, [stream, security]);

  // Watch for a face leaving the camera while sound is heard. This runs only
  // when the teacher required both devices and did not allow camera-only use.
  useEffect(() => {
    if (security !== "ready" || !watchesProctor || !stream || cameraOnly) return undefined;
    let stopped = false;
    let audioContext = null;
    let source = null;
    let analyser = null;
    let samples = null;
    let faceTimer = null;
    let audioTimer = null;
    const base = import.meta.env.BASE_URL || "/";
    const asset = name => (base.endsWith("/") ? base : base + "/") + name;

    lastFaceSeenRef.current = Date.now();
    voiceHitsRef.current = 0;
    detectorReadyRef.current = false;
    audioReadyRef.current = false;
    setProctorStatus("Starting face and sound check...");

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) {
      try {
        audioContext = new AudioCtx();
        source = audioContext.createMediaStreamSource(stream);
        analyser = audioContext.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        samples = new Uint8Array(analyser.fftSize);
        audioReadyRef.current = true;
        if (audioContext.state === "suspended") audioContext.resume().catch(() => {});
      } catch (e) {
        audioReadyRef.current = false;
      }
    }

    (async () => {
      try {
        const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const fileset = await FilesetResolver.forVisionTasks(asset("mediapipe-wasm"));
        const options = delegate => ({
          baseOptions: {
            modelAssetPath: asset("models/blaze_face_short_range.tflite"),
            delegate: delegate
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5
        });
        let detector = null;
        try {
          detector = await FaceDetector.createFromOptions(fileset, options("GPU"));
        } catch (gpuError) {
          detector = await FaceDetector.createFromOptions(fileset, options("CPU"));
        }
        if (stopped) {
          if (detector && typeof detector.close === "function") detector.close();
          return;
        }
        faceDetectorRef.current = detector;
        detectorReadyRef.current = true;
        // Give the student a fresh short window once detection actually starts,
        // so loading time is not counted as a face being away.
        lastFaceSeenRef.current = Date.now();
        setProctorStatus(audioReadyRef.current
          ? "Face and sound check active"
          : "Microphone sound check unavailable; face-away check active");
      } catch (e) {
        if (!stopped) {
          detectorReadyRef.current = false;
          setProctorStatus(audioReadyRef.current
            ? "Face check unavailable; voice check active"
            : "Face and sound check unavailable on this browser");
        }
      }
    })();

    if (analyser && samples) {
      audioTimer = setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        const level = soundLevel(samples);
        voiceHitsRef.current = level > PROCTOR.voiceRms
          ? voiceHitsRef.current + 1
          : Math.max(0, voiceHitsRef.current - 1);
      }, PROCTOR.audioIntervalMs);
    }

    faceTimer = setInterval(() => {
      if (detectorReadyRef.current) {
        const videoElement = previewRef.current;
        if (videoElement && videoElement.readyState >= 2) {
          try {
            const result = detector.detectForVideo(videoElement, performance.now());
            const faces = result && result.detections ? result.detections.length : 0;
            if (faces > 0) lastFaceSeenRef.current = Date.now();
          } catch (e) {
            // A dropped video frame is not proof of cheating; keep watching.
          }
        }
      }
      const awayMs = Date.now() - lastFaceSeenRef.current;
      const voiceHits = voiceHitsRef.current;
      if (shouldAutoCancel({ awayMs, voiceHits, detectorReady: detectorReadyRef.current })) {
        const reason = voiceHits >= PROCTOR.voiceSamples
          ? "another voice was heard"
          : "your face left the camera";
        cancelAutomatically(`Test cancelled automatically: ${reason}. You may start the test again.`);
      }
    }, PROCTOR.faceIntervalMs);

    return () => {
      stopped = true;
      if (audioTimer) clearInterval(audioTimer);
      if (faceTimer) clearInterval(faceTimer);
      detectorReadyRef.current = false;
      const activeDetector = faceDetectorRef.current;
      if (activeDetector && typeof activeDetector.close === "function") {
        try { activeDetector.close(); } catch (e) { /* already closed */ }
      }
      faceDetectorRef.current = null;
      if (source) { try { source.disconnect(); } catch (e) { /* already closed */ } }
      if (audioContext) audioContext.close().catch(() => {});
      audioReadyRef.current = false;
      setProctorStatus("");
    };
  }, [security, stream, cameraOnly, watchesProctor]);

  // ---- Configurable camera monitoring (only when the teacher enabled it) ----

  // One session per student and test. The dashboard reads lastSeen to show who
  // is currently taking the exam.
  useEffect(() => {
    if (!monitored || security !== "ready" || finished) return undefined;
    let cancelled = false;
    api(`/api/tests/${test._id}/monitoring/session`, "POST", {})
      .then(data => { if (!cancelled) monitorSessionRef.current = data.sessionId; })
      .catch(e => { if (!cancelled) setMonitorWarning(e.message); });
    return () => { cancelled = true; };
  }, [monitored, security, finished, test._id]);

  useEffect(() => {
    if (!monitored || security !== "ready" || finished) return undefined;
    function beat() {
      if (!monitorSessionRef.current) return;
      api(`/api/tests/${test._id}/monitoring/heartbeat`, "POST", {
        status: monitorWarning ? "warning" : "in_progress"
      }).catch(() => {});
    }
    beat();
    const timer = setInterval(beat, HEARTBEAT_MS);
    return () => clearInterval(timer);
  }, [monitored, security, finished, test._id, monitorWarning]);

  // When the teacher did not require permission, still try to start the camera
  // but never block the exam if the browser refuses it.
  useEffect(() => {
    if (!monitored || cameraConfig.requireCamera || security !== "ready" || finished) return undefined;
    let cancelled = false;
    async function start() {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
        setCameraStatus("Camera unavailable on this browser");
        setFaceStatus("Face check paused; camera is unavailable");
        return;
      }
      try {
        const active = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
          audio: false
        });
        if (cancelled) { active.getTracks().forEach(track => track.stop()); return; }
        streamRef.current = active;
        setStream(active);
        setCameraStatus("Camera on · monitoring active");
      } catch (e) {
        if (!cancelled) {
          setCameraStatus("Camera not allowed; monitoring paused");
          setFaceStatus("Face check paused; camera is not allowed");
        }
      }
    }
    start();
    return () => { cancelled = true; };
  }, [monitored, cameraConfig.requireCamera, security, finished]);

  async function reconnectCamera() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== "function") {
      setCameraStatus("Camera unavailable on this browser");
      reconnectStartedRef.current = false;
      return;
    }
    try {
      const old = streamRef.current;
      if (old) old.getTracks().forEach(track => track.stop());
      const active = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 480 } },
        audio: false
      });
      if (finished) { active.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = active;
      setStream(active);
      setCameraStatus("Camera reconnected · monitoring active");
      disconnectSinceRef.current = null;
      setDisconnectAt(0);
      setCountdown(0);
      setMonitorWarning("");
      reportedRef.current.camera_disconnected = false;
      reconnectStartedRef.current = false;
    } catch (e) {
      reconnectStartedRef.current = false;
      setCameraStatus("Camera still disconnected");
    }
  }

  // Live face detection. The detector runs locally; only incident text is sent.
  useEffect(() => {
    if (!monitored || security !== "ready" || !stream || finished ||
        !cameraConfig.faceDetectionEnabled || disconnectAt) return undefined;
    let stopped = false;
    let detector = null;
    let detectorReady = false;
    let timer = null;
    const timeoutMs = cameraConfig.faceMissingTimeout * 1000;
    const base = import.meta.env.BASE_URL || "/";
    const asset = name => (base.endsWith("/") ? base : base + "/") + name;

    (async () => {
      try {
        const { FaceDetector, FilesetResolver } = await import("@mediapipe/tasks-vision");
        const fileset = await FilesetResolver.forVisionTasks(asset("mediapipe-wasm"));
        const options = delegate => ({
          baseOptions: {
            modelAssetPath: asset("models/blaze_face_short_range.tflite"),
            delegate: delegate
          },
          runningMode: "VIDEO",
          minDetectionConfidence: 0.5
        });
        try {
          detector = await FaceDetector.createFromOptions(fileset, options("GPU"));
        } catch (gpuError) {
          detector = await FaceDetector.createFromOptions(fileset, options("CPU"));
        }
        if (stopped) {
          if (detector && typeof detector.close === "function") detector.close();
          return;
        }
        detectorReady = true;
        missingSinceRef.current = Date.now();
        setFaceStatus("Face detection active");
      } catch (e) {
        if (!stopped) setFaceStatus("Face detection unavailable on this browser");
      }
    })();

    async function report(type) {
      if (reportedRef.current[type]) return;
      reportedRef.current[type] = true;
      try {
        const data = await api(`/api/tests/${test._id}/monitoring/incident`, "POST", {
          incidentType: type,
          durationSeconds: cameraConfig.faceMissingTimeout
        });
        if (stopped) return;
        if (data.action === "auto_submit") autoSubmitFromMonitor(data.reason || incidentDescription(type));
        else if (data.action === "record_only") setMonitorWarning(data.warningMessage || "Incident recorded.");
      } catch (e) {
        if (!stopped) setMonitorWarning(e.message);
      }
    }

    timer = setInterval(() => {
      if (stopped) return;
      if (!detectorReady) return;
      const now = Date.now();
      let faces = 0;
      const video = previewRef.current;
      if (video && video.readyState >= 2) {
        try {
          const result = detector.detectForVideo(video, performance.now());
          faces = result && result.detections ? result.detections.length : 0;
        } catch (e) {
          // One dropped frame is not an incident; the next check continues.
          return;
        }
      }
      setFaceStatus(faces === 0 ? "No face detected" : faces === 1 ? "One face detected" : `${faces} faces detected`);

      const checkMultiple = cameraConfig.multipleFaceDetection && cameraConfig.allowSingleFace;
      let active = null;
      if (checkMultiple && faces > 1) {
        multiSinceRef.current = multiSinceRef.current || now;
        active = { type: "multiple_faces", since: multiSinceRef.current };
        missingSinceRef.current = null;
        reportedRef.current.face_missing = false;
      } else if (faces === 0) {
        missingSinceRef.current = missingSinceRef.current || now;
        active = { type: "face_missing", since: missingSinceRef.current };
        multiSinceRef.current = null;
        reportedRef.current.multiple_faces = false;
      } else {
        missingSinceRef.current = null;
        multiSinceRef.current = null;
        reportedRef.current.face_missing = false;
        reportedRef.current.multiple_faces = false;
      }

      if (active) {
        const remaining = timeoutMs - (now - active.since);
        setCountdown(Math.max(0, Math.ceil(remaining / 1000)));
        setMonitorWarning(cameraConfig.warningMessage);
        if (remaining <= 0) report(active.type);
      } else {
        setCountdown(0);
        setMonitorWarning("");
      }
    }, MONITOR_INTERVAL_MS);

    return () => {
      stopped = true;
      if (timer) clearInterval(timer);
      if (detector && typeof detector.close === "function") {
        try { detector.close(); } catch (e) { /* already closed */ }
      }
      setFaceStatus("");
    };
  }, [monitored, security, stream, finished, cameraConfig.faceDetectionEnabled,
    cameraConfig.multipleFaceDetection, cameraConfig.allowSingleFace,
    cameraConfig.faceMissingTimeout, cameraConfig.warningMessage, disconnectAt, test._id]);

  // Camera disconnection or permission revocation.
  useEffect(() => {
    if (!monitored || security !== "ready" || finished || !stream) return undefined;
    const track = stream.getVideoTracks()[0];
    if (!track) return undefined;
    function onProblem() {
      if (finished || disconnectSinceRef.current) return;
      disconnectSinceRef.current = Date.now();
      setDisconnectAt(disconnectSinceRef.current);
      setCameraStatus("Camera disconnected");
      setMonitorWarning(cameraConfig.warningMessage);
      if (cameraConfig.allowCameraReconnection && !reconnectStartedRef.current) {
        reconnectStartedRef.current = true;
        reconnectCamera();
      }
    }
    track.addEventListener("ended", onProblem);
    track.addEventListener("mute", onProblem);
    return () => {
      track.removeEventListener("ended", onProblem);
      track.removeEventListener("mute", onProblem);
    };
  }, [monitored, security, finished, stream, cameraConfig.allowCameraReconnection, cameraConfig.warningMessage]);

  useEffect(() => {
    if (!monitored || finished || !disconnectAt) return undefined;
    let reported = false;
    const timeoutMs = cameraConfig.faceMissingTimeout * 1000;
    const timer = setInterval(() => {
      const remaining = timeoutMs - (Date.now() - disconnectAt);
      setCountdown(Math.max(0, Math.ceil(remaining / 1000)));
      if (remaining <= 0 && !reported) {
        reported = true;
        api(`/api/tests/${test._id}/monitoring/incident`, "POST", {
          incidentType: "camera_disconnected",
          durationSeconds: cameraConfig.faceMissingTimeout
        }).then(data => {
          if (data.action === "auto_submit") {
            autoSubmitFromMonitor(data.reason || incidentDescription("camera_disconnected"));
          }
        }).catch(() => {});
      }
    }, MONITOR_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [monitored, finished, disconnectAt, cameraConfig.faceMissingTimeout, test._id]);

  // The timer only starts after the teacher's device check has passed.
  useEffect(() => {
    if (security !== "ready") return undefined;
    const timer = setInterval(() => setSeconds(s => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [security]);

  // When time reaches zero, grade automatically.
  useEffect(() => {
    if (security === "ready" && seconds === 0) submit(true);
  }, [seconds, security]);

  const minutes = String(Math.floor(seconds / 60)).padStart(2, "0");
  const rest = String(seconds % 60).padStart(2, "0");
  const answered = answers.filter(a => a >= 0).length;

  if (security !== "ready") {
    if (monitored) {
      return (
        <div className="card security-gate">
          <h2>Camera monitoring required</h2>
          <p className="meta">
            Your teacher enabled AI camera monitoring for this test. Allow the camera before the timer starts.
          </p>
          <ul className="device-list">
            <li>Camera must be allowed</li>
            {cameraConfig.faceDetectionEnabled && <li>Face detection starts automatically</li>}
            {cameraConfig.multipleFaceDetection && cameraConfig.allowSingleFace && <li>Only one face may be in front of the camera</li>}
            {cameraConfig.autoSubmitOnFaceMissing && <li>Saved answers may be submitted automatically after a warning</li>}
          </ul>
          <p className="meta">The preview stays on your device. Nothing is recorded or uploaded.</p>
          {securityError && <div className="validation-box" role="alert">{securityError}</div>}
          <div className="form-actions">
            <button type="button" className="btn primary" disabled={security === "requesting"} onClick={allowDevices}>
              {security === "requesting" ? "Waiting for permission..." : "Allow camera & start"}
            </button>
            <button type="button" className="btn ghost" onClick={() => { releaseDevices(); onCancel(); }}>Cancel</button>
          </div>
        </div>
      );
    }
    const label = deviceLabel(policy);
    return (
      <div className="card security-gate">
        <h2>Device check required</h2>
        <p className="meta">
          Your teacher requires a {label} check before this test starts. The timer starts only after you allow access.
        </p>
        <ul className="device-list">
          {policy.requireCamera && <li>Camera must be allowed</li>}
          {policy.requireMicrophone && <li>Microphone must be allowed</li>}
          {policy.allowCameraOnly && <li>A camera-only device is allowed if no microphone is available</li>}
        </ul>
        <p className="meta">The preview stays on your device. Nothing is recorded or uploaded.</p>
        {watchesProctor && (
          <p className="meta">
            If your face leaves the camera for about half a second or many voices are heard, the test is cancelled automatically and you can start again.
          </p>
        )}
        {securityError && <div className="validation-box" role="alert">{securityError}</div>}
        <div className="form-actions">
          <button
            type="button"
            className="btn primary"
            disabled={security === "requesting"}
            onClick={allowDevices}
          >
            {security === "requesting"
              ? "Waiting for permission..."
              : policy.allowCameraOnly
                ? "Allow devices & start"
                : `Allow ${label} & start`}
          </button>
          <button type="button" className="btn ghost" onClick={() => { releaseDevices(); onCancel(); }}>
            Cancel
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="exam-head">
        <div>
          <h2>{test.title}</h2>
          <div className="meta">
            {test.questions.length} questions · {test.durationMinutes} min · {answered}/{test.questions.length} answered
          </div>
        </div>
        <div className={"timer " + (seconds < 60 ? "low" : "")} id="timer">{minutes}:{rest}</div>
      </div>

      {monitored ? (
        <div className="proctor-bar monitor-bar" aria-live="polite">
          <video
            ref={previewRef}
            className="proctor-preview"
            autoPlay
            playsInline
            muted
            aria-label="Camera preview"
          />
          <div className="proctor-state">
            <b>Camera monitoring active</b>
            <div className="meta">{cameraStatus}</div>
            <div className="meta">{faceStatus}</div>
            {monitorWarning && (
              <div className="monitor-warning" role="alert">
                {monitorWarning}{countdown > 0 ? ` · ${countdown}s` : ""}
              </div>
            )}
            {disconnectAt && cameraConfig.allowCameraReconnection && (
              <button type="button" className="btn sm" onClick={reconnectCamera}>Reconnect camera</button>
            )}
            <p className="meta">Face position is checked on your device. Nothing is recorded or uploaded.</p>
          </div>
        </div>
      ) : needsDeviceCheck && (
        <div className="proctor-bar">
          <video
            ref={previewRef}
            className="proctor-preview"
            autoPlay
            playsInline
            muted
            aria-label="Camera preview"
          />
          <div className="proctor-state">
            <b>Device check passed</b>
            <div className="meta">
              {policy.requireCamera
                ? cameraOnly
                  ? "Camera on · microphone not available (allowed by your teacher)"
                  : "Camera on"
                : ""}
              {policy.requireMicrophone && !cameraOnly ? " · Microphone on" : ""}
            </div>
            {proctorStatus && <p className="meta">{proctorStatus}</p>}
            {watchesProctor && (
              <p className="meta">
                Face away for about half a second or many voices cancels this test; you will be able to start again.
              </p>
            )}
            <p className="meta">Only used for this check. Nothing is recorded or uploaded.</p>
          </div>
        </div>
      )}

      <div
        className={`question-list${questionCopyDisabled ? " no-question-copy" : ""}`}
        ref={questionsRef}
      >
        {test.questions.map((q, i) => {
          const type = String(q.type || "mcq");
          return (
            <div className={`q-block q-type-${type}`} key={i}>
              <div className="qtitle">
                {i + 1}. {q.text} <span className="badge">{q.points} pt{q.points > 1 ? "s" : ""}</span>
              </div>

              {type === "mcq" && (
                <div className="q-options">
                  {(q.options || []).map((option, j) => (
                    <label className="opt" key={j}>
                      <input
                        type="radio"
                        name={"q-" + i}
                        aria-label={letter(j) + ". " + option}
                        checked={answers[i] === j}
                        onChange={() => {
                          const next = [...answers];
                          next[i] = j;
                          setAnswers(next);
                        }}
                      />
                      <span>{letter(j)}. {option}</span>
                    </label>
                  ))}
                </div>
              )}

              {type === "true_false" && (
                <div className="q-options">
                  {["True", "False"].map((opt, j) => (
                    <label className="opt" key={j}>
                      <input
                        type="radio"
                        name={"q-" + i}
                        aria-label={opt}
                        checked={answers[i] === j}
                        onChange={() => {
                          const next = [...answers];
                          next[i] = j;
                          setAnswers(next);
                        }}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              )}

              {type === "matching" && (
                <div className="q-matching">
                  <div className="q-matching-col">
                    <strong>Column A</strong>
                    {(q.matchingPairs || []).map((pair, pIdx) => (
                      <div className="q-matching-item" key={pIdx}>
                        <span>{pair.left}</span>
                        <select
                          className="q-match-select"
                          value={answers[i] && answers[i][pIdx] >= 0 ? answers[i][pIdx] : 0}
                          onChange={(e) => {
                            const next = [...answers];
                            if (!Array.isArray(next[i])) next[i] = [];
                            next[i][pIdx] = Number(e.target.value);
                            setAnswers(next);
                          }}
                        >
                          {(q.matchingPairs || []).map((_, mIdx) => (
                            <option key={mIdx} value={mIdx}>{mIdx + 1}</option>
                          ))}
                        </select>
                      </div>
                    ))}
                  </div>
                  <div className="q-matching-col">
                    <strong>Column B</strong>
                    {(q.matchingPairs || []).map((pair, pIdx) => (
                      <div className="q-matching-item" key={pIdx}>
                        <span>{pair.right}</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {type === "fill_in_gaps" && (
                <div className="q-fill-gaps">
                  {(q.gaps || []).map((gap, gIdx) => (
                    <div className="q-gap" key={gIdx}>
                      <input
                        type="text"
                        className="q-gap-input"
                        value={(answers[i] && answers[i][gIdx]) || ""}
                        onChange={(e) => {
                          const next = [...answers];
                          if (!Array.isArray(next[i])) next[i] = [];
                          next[i][gIdx] = e.target.value;
                          setAnswers(next);
                        }}
                        placeholder="Answer"
                      />
                      <span className="q-gap-text">{gap.text}</span>
                    </div>
                  ))}
                </div>
              )}

              {type === "short_answer" && (
                <div className="q-short-answer">
                  <textarea
                    className="q-short-textarea"
                    value={(answers[i] || "")}
                    onChange={(e) => {
                      const next = [...answers];
                      next[i] = e.target.value;
                      setAnswers(next);
                    }}
                    placeholder="Type your answer..."
                    rows={3}
                  />
                </div>
              )}
            </div>
          );
        })}
      </div>

      <div className="form-actions">
        <button type="button" className="btn ok" onClick={() => submit(false)}>Submit &amp; grade</button>
        {!watchesProctor && !monitored && (
          <button type="button" className="btn ghost" onClick={() => {
            if (window.confirm("Leave the test? You will not get a score.")) {
              releaseDevices();
              onCancel();
            }
          }}>Cancel</button>
        )}
      </div>
    </div>
  );
}
