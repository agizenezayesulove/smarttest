import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, fmtDate } from "./api";
import {
  Activity,
  AlertTriangle,
  Camera,
  CameraOff,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  Filter,
  GraduationCap,
  Layers,
  Loader2,
  Mic,
  MicOff,
  RefreshCw,
  ScanFace,
  Search,
  ShieldCheck,
  Timer,
  Wifi,
  WifiOff,
  X,
  XCircle
} from "lucide-react";

const ACTIVE_WINDOW_MS = 2 * 60 * 1000;
const RECENT_WINDOW_MS = 10 * 60 * 1000;
const POLL_MS = 20000;
const CLOCK_MS = 1000;
const PAGE_SIZE = 6;

const DEFAULT_COUNTS = {
  monitoredTests: 0,
  active: 0,
  activeStudents: 0,
  sessions: 0,
  warned: 0,
  autoSubmitted: 0,
  incidents: 0,
  cameraIssues: 0,
  cameraIssueStudents: 0,
  completed: 0
};

function display(value, fallback = "-") {
  return value === null || value === undefined || value === "" ? fallback : String(value);
}

function person(entity) {
  return entity && entity.studentId ? entity.studentId : null;
}

function studentName(entity) {
  const value = person(entity);
  return display(value && (value.name || value.email), "Unknown student");
}

function studentCode(entity) {
  const value = person(entity);
  return display(value && value.code, "No code");
}

function studentEmail(entity) {
  const value = person(entity);
  return display(value && value.email, "No email");
}

function studentSchool(entity) {
  const value = person(entity);
  return display(value && value.school, "No school");
}

function studentClass(entity) {
  const value = person(entity);
  return display(value && value.className, "No class");
}

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map(part => part[0]).join("").toUpperCase() || "?";
}

function statusLabel(status) {
  const labels = {
    in_progress: "Taking test",
    warning: "Warned",
    auto_submit_required: "Auto-submit required",
    auto_submitted: "Auto-submitted",
    completed: "Completed",
    abandoned: "Terminated"
  };
  return labels[status] || display(status);
}

function statusTone(status) {
  if (status === "in_progress") return "success";
  if (status === "warning" || status === "auto_submit_required") return "warning";
  if (status === "auto_submitted" || status === "completed") return "info";
  if (status === "abandoned") return "danger";
  return "neutral";
}

function incidentLabel(type) {
  const labels = {
    face_missing: "Face disappeared",
    multiple_faces: "Multiple faces detected",
    camera_disconnected: "Camera disconnected",
    camera_permission_denied: "Camera permission denied",
    student_returned: "Student returned to camera",
    auto_submitted: "Exam auto-submitted"
  };
  return labels[type] || display(type);
}

function incidentTone(type) {
  if (["camera_disconnected", "camera_permission_denied", "multiple_faces", "auto_submitted"].includes(type)) return "danger";
  if (type === "face_missing") return "warning";
  if (type === "student_returned") return "success";
  return "info";
}

function recent(timestamp, now) {
  if (!timestamp) return false;
  return now - new Date(timestamp).getTime() < RECENT_WINDOW_MS;
}

function isLive(status, lastSeen, now) {
  if (!["in_progress", "warning"].includes(status)) return false;
  if (!lastSeen) return false;
  return now - new Date(lastSeen).getTime() < ACTIVE_WINDOW_MS;
}

function incidentsFor(incidents, session) {
  if (!session) return [];
  const sessionId = String(session._id || "");
  const student = person(session);
  return (incidents || []).filter(item => {
    if (item.sessionId && sessionId) return String(item.sessionId) === sessionId;
    const eventStudent = person(item);
    return student && eventStudent && String(student._id) === String(eventStudent._id);
  });
}

function firstMatching(incidents, types) {
  return (incidents || []).find(item => types.includes(item.incidentType)) || null;
}

function cameraState(session, incidents, now) {
  const live = isLive(session.status, session.lastSeen, now);
  const issue = firstMatching(incidents, ["camera_disconnected", "camera_permission_denied"]);
  if (issue && live && recent(issue.timestamp, now)) {
    return {
      key: "disconnected",
      label: issue.incidentType === "camera_permission_denied" ? "Permission denied" : "Camera disconnected",
      tone: "danger",
      Icon: CameraOff,
      tip: "Based on the latest real camera incident for this session"
    };
  }
  if (live) {
    return {
      key: "connected",
      label: "Connected",
      tone: "success",
      Icon: Camera,
      tip: "Inferred from the latest heartbeat; no video is uploaded"
    };
  }
  return {
    key: "offline",
    label: "No live signal",
    tone: "neutral",
    Icon: CameraOff,
    tip: "No recent heartbeat from this student"
  };
}

function faceState(session, incidents, now) {
  const live = isLive(session.status, session.lastSeen, now);
  const issue = firstMatching(incidents, ["face_missing", "multiple_faces"]);
  if (issue && live && recent(issue.timestamp, now)) {
    return {
      key: issue.incidentType,
      label: issue.incidentType === "face_missing" ? "Face not detected" : "Multiple faces",
      tone: "danger",
      Icon: ScanFace,
      tip: incidentLabel(issue.incidentType)
    };
  }
  if (live) {
    return {
      key: "clear",
      label: "No face alert",
      tone: "success",
      Icon: ScanFace,
      tip: "No face incident has been reported for this live session"
    };
  }
  return {
    key: "unknown",
    label: "Not available",
    tone: "neutral",
    Icon: ScanFace,
    tip: "Face results are computed on the student device and are not uploaded"
  };
}

function connectionState(session, now) {
  const live = isLive(session.status, session.lastSeen, now);
  return live
    ? {
      key: "connected",
      label: "Connected",
      tone: "success",
      Icon: Wifi,
      tip: "A heartbeat was received within the last 2 minutes"
    }
    : {
      key: "offline",
      label: "No live signal",
      tone: "neutral",
      Icon: WifiOff,
      tip: "No recent heartbeat from this student"
    };
}

function microphoneState(testDetail, session, now) {
  const policy = testDetail && testDetail.antiCheating ? testDetail.antiCheating : {};
  const required = policy.requireMicrophone === true;
  if (!required) {
    return {
      key: "not_required",
      label: "Not required",
      tone: "neutral",
      Icon: MicOff,
      tip: "This examination did not request a microphone"
    };
  }
  if (!isLive(session.status, session.lastSeen, now)) {
    return {
      key: "offline",
      label: "Required · no signal",
      tone: "neutral",
      Icon: MicOff,
      tip: "Microphone was requested, but there is no recent heartbeat"
    };
  }
  return {
    key: "required",
    label: "Required",
    tone: "info",
    Icon: Mic,
    tip: "The examination requested a microphone; live audio is not uploaded"
  };
}

function reviewState(incidents) {
  if (!incidents || !incidents.length) {
    return {
      key: "clear",
      label: "No alerts",
      tone: "success",
      Icon: CheckCircle2,
      title: "No monitoring incident was recorded for this student"
    };
  }
  return {
    key: "review",
    label: "For review",
    tone: "warning",
    Icon: AlertTriangle,
    title: "Alerts are recorded for teacher review; no accusation is made automatically"
  };
}

function formatClock(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
  return `${String(minutes).padStart(2, "0")}:${String(rest).padStart(2, "0")}`;
}

function remainingTime(session, durationMinutes, now) {
  if (!session || !durationMinutes) return { key: "unknown", label: "-" };
  if (session.endedAt || ["completed", "auto_submitted", "abandoned"].includes(session.status)) {
    return { key: "finished", label: "Finished" };
  }
  if (!session.startedAt) return { key: "unknown", label: "-" };
  const deadline = new Date(session.startedAt).getTime() + Number(durationMinutes) * 60 * 1000;
  const left = Math.max(0, Math.round((deadline - now) / 1000));
  return { key: left === 0 ? "ended" : "running", label: formatClock(left) };
}

function examState(session) {
  if (session.status === "auto_submitted") {
    return { key: "auto", label: "Auto-submitted", tone: "info", Icon: Timer, title: "Answers were saved by an approved monitoring rule" };
  }
  if (session.status === "completed") {
    return { key: "submitted", label: "Submitted", tone: "info", Icon: CheckCircle2, title: "The student submitted this examination normally" };
  }
  if (session.status === "abandoned") {
    return { key: "terminated", label: "Terminated", tone: "danger", Icon: XCircle, title: "The examination was left before submission" };
  }
  if (session.status === "auto_submit_required") {
    return { key: "pending", label: "Auto-submit pending", tone: "danger", Icon: AlertTriangle, title: "The server is waiting to approve automatic submission" };
  }
  if (session.status === "warning") {
    return { key: "warning", label: "Under warning", tone: "warning", Icon: AlertTriangle, title: "A monitoring warning is active on this examination" };
  }
  return { key: "active", label: "In progress", tone: "success", Icon: Activity, title: "The examination is currently in progress" };
}

function progressFor(session, durationMinutes, now) {
  if (!session || !durationMinutes || !session.startedAt) return 0;
  const started = new Date(session.startedAt).getTime();
  const end = session.endedAt ? new Date(session.endedAt).getTime() : now;
  const elapsed = Math.max(0, Math.round((end - started) / 1000));
  return Math.min(100, Math.round((elapsed / (Number(durationMinutes) * 60)) * 100));
}

function answersState(session, attempt) {
  if (attempt) return { label: `Saved · ${attempt.percentage}%`, tone: "info" };
  if (session && session.status === "auto_submitted") return { label: "Submission in progress", tone: "warning" };
  return { label: "Not submitted yet", tone: "neutral" };
}

function terminationReason(session, incidents, attempt) {
  if (session && session.autoSubmitReason) return session.autoSubmitReason;
  if (session && session.status === "abandoned") return "The student left the exam before submitting.";
  const auto = firstMatching(incidents, ["auto_submitted"]);
  if (auto) return auto.incidentDescription;
  if (attempt && attempt.autoSubmitReason) return attempt.autoSubmitReason;
  return "";
}

function buildRow(session, incidents, durationMinutes, now) {
  const ownIncidents = incidentsFor(incidents, session);
  return {
    id: String(session._id),
    session,
    incidents: ownIncidents,
    live: isLive(session.status, session.lastSeen, now),
    camera: cameraState(session, ownIncidents, now),
    face: faceState(session, ownIncidents, now),
    connection: connectionState(session, now),
    review: reviewState(ownIncidents),
    remaining: remainingTime(session, durationMinutes, now),
    exam: examState(session),
    progress: progressFor(session, durationMinutes, now)
  };
}

function Badge({ tone = "neutral", Icon, title, children }) {
  return (
    <span className={`mon-badge mon-${tone}`} title={title}>
      {Icon && <Icon size={13} aria-hidden="true" />}
      {children}
    </span>
  );
}

function Skeleton({ className = "" }) {
  return <span className={`mon-skeleton ${className}`} aria-hidden="true" />;
}

function EmptyState({ Icon, title, children }) {
  return (
    <div className="mon-empty">
      <span className="mon-empty-icon"><Icon size={22} aria-hidden="true" /></span>
      <strong>{title}</strong>
      <p>{children}</p>
    </div>
  );
}

export default function TeacherMonitoring({ refresh, onToast }) {
  const [overview, setOverview] = useState(null);
  const [detail, setDetail] = useState(null);
  const [selectedId, setSelectedId] = useState("");
  const [error, setError] = useState("");
  const [loadingOverview, setLoadingOverview] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(Date.now());

  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [cameraFilter, setCameraFilter] = useState("all");
  const [examFilter, setExamFilter] = useState("all");
  const [reviewFilter, setReviewFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [modalId, setModalId] = useState(null);

  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoadingOverview(true);
    try {
      const data = await api("/api/monitoring/overview");
      if (!alive.current) return;
      setOverview(data);
      setSelectedId(current => {
        const stillThere = data.tests.some(test => String(test.testId) === current);
        return stillThere ? current : (data.tests[0] ? String(data.tests[0].testId) : "");
      });
      if (!silent) setError("");
    } catch (e) {
      if (alive.current && !silent) {
        setError(e.message);
        setOverview(null);
      }
    } finally {
      if (alive.current && !silent) setLoadingOverview(false);
    }
  }, []);

  const loadDetail = useCallback(async (id, silent = false) => {
    if (!id) return;
    if (!silent) {
      setLoadingDetail(true);
      setDetail(null);
    }
    try {
      const data = await api(`/api/monitoring/${id}`);
      if (alive.current) setDetail(data);
    } catch (e) {
      if (alive.current && !silent) {
        setError(e.message);
        setDetail(null);
      }
    } finally {
      if (alive.current && !silent) setLoadingDetail(false);
    }
  }, []);

  useEffect(() => { loadOverview(); }, [refresh, loadOverview]);

  useEffect(() => {
    if (!selectedId) { setDetail(null); return undefined; }
    loadDetail(selectedId);
    return undefined;
  }, [selectedId, refresh, loadDetail]);

  useEffect(() => {
    const clock = window.setInterval(() => setNow(Date.now()), CLOCK_MS);
    const poll = window.setInterval(() => {
      if (typeof document !== "undefined" && document.hidden) return;
      loadOverview(true);
      if (selectedId) loadDetail(selectedId, true);
    }, POLL_MS);
    return () => { window.clearInterval(clock); window.clearInterval(poll); };
  }, [selectedId, loadOverview, loadDetail]);

  useEffect(() => { setPage(1); }, [selectedId, query, statusFilter, cameraFilter, examFilter, reviewFilter]);

  useEffect(() => {
    if (!modalId) return undefined;
    const onKey = event => { if (event.key === "Escape") setModalId(null); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [modalId]);

  async function refreshNow() {
    setRefreshing(true);
    await loadOverview();
    if (selectedId) await loadDetail(selectedId);
    setRefreshing(false);
    if (onToast) onToast("Monitoring data refreshed");
  }

  const counts = overview ? { ...DEFAULT_COUNTS, ...overview.totals } : DEFAULT_COUNTS;
  const tests = overview ? overview.tests : [];
  const incidents = detail ? detail.incidents : [];
  const attempts = detail ? detail.autoSubmitted : [];
  const durationMinutes = detail && detail.test ? detail.test.durationMinutes : 0;

  const stats = [
    { label: "Students taking exams", value: counts.activeStudents, Icon: Activity, tone: "primary", hint: "Live in monitored tests" },
    { label: "Active monitoring sessions", value: counts.active, Icon: ShieldCheck, tone: "success", hint: `of ${counts.sessions} recorded` },
    { label: "Students with warnings", value: counts.warned, Icon: AlertTriangle, tone: "warning", hint: "Warnings recorded" },
    { label: "Automatically submitted", value: counts.autoSubmitted, Icon: Timer, tone: "info", hint: "Policy submissions" },
    { label: "Students with camera issues", value: counts.cameraIssueStudents, Icon: CameraOff, tone: "danger", hint: `${counts.cameraIssues} disconnect event${counts.cameraIssues === 1 ? "" : "s"}` },
    { label: "Completed examinations", value: counts.completed, Icon: CheckCircle2, tone: "success", hint: "Finished normally" }
  ];

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return (detail ? detail.sessions : []).map(session => buildRow(session, incidents, durationMinutes, now)).filter(row => {
      if (needle) {
        const haystack = [studentName(row.session), studentCode(row.session), studentEmail(row.session)].join(" ").toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (statusFilter !== "all" && row.session.status !== statusFilter) return false;
      if (cameraFilter !== "all" && row.camera.key !== cameraFilter) return false;
      if (examFilter !== "all" && row.exam.key !== examFilter) return false;
      if (reviewFilter !== "all" && row.review.key !== reviewFilter) return false;
      return true;
    });
  }, [detail, incidents, durationMinutes, now, query, statusFilter, cameraFilter, examFilter, reviewFilter]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const visibleRows = rows.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const visibleIncidents = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return incidents.filter(item => {
      if (!needle) return true;
      return studentName(item).toLowerCase().includes(needle) || studentCode(item).toLowerCase().includes(needle);
    });
  }, [incidents, query]);

  const visibleAttempts = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return attempts.filter(item => !needle || studentName(item).toLowerCase().includes(needle));
  }, [attempts, query]);

  const modalRow = useMemo(() => {
    if (!modalId || !detail) return null;
    const session = detail.sessions.find(item => String(item._id) === String(modalId));
    return session ? buildRow(session, incidents, durationMinutes, now) : null;
  }, [modalId, detail, incidents, durationMinutes, now]);
  const modalAttempt = useMemo(() => {
    if (!modalRow) return null;
    const student = person(modalRow.session);
    return attempts.find(item => {
      const attemptStudent = person(item);
      return student && attemptStudent && String(student._id) === String(attemptStudent._id);
    }) || null;
  }, [modalRow, attempts]);

  const config = detail && detail.test ? detail.test.cameraMonitoring || {} : null;
  const microphone = useMemo(
    () => modalRow ? microphoneState(detail && detail.test, modalRow.session, now) : null,
    [modalRow, detail, now]
  );
  const hasFilters = query || statusFilter !== "all" || cameraFilter !== "all" ||
    examFilter !== "all" || reviewFilter !== "all";

  return (
    <div className="monitoring-dashboard">
      <header className="monitor-header">
        <div>
          <div className="monitor-eyebrow"><ShieldCheck size={14} aria-hidden="true" /> AI examination proctoring</div>
          <h2>Camera monitoring</h2>

        </div>
        <div className="monitor-header-actions">
          <Badge tone="primary" Icon={Layers}>{counts.monitoredTests} monitored exam{counts.monitoredTests === 1 ? "" : "s"}</Badge>
          <button type="button" className="btn sm monitor-refresh" onClick={refreshNow} disabled={refreshing} title="Refresh monitoring data now">
            {refreshing ? <Loader2 size={15} className="mon-spin" /> : <RefreshCw size={15} />}
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <div className="monitor-error" role="alert">
          <AlertTriangle size={18} aria-hidden="true" />
          <div>
            <strong>Could not load monitoring data</strong>
            <p>{error}</p>
          </div>
          <button type="button" className="btn sm" onClick={() => { loadOverview(); if (selectedId) loadDetail(selectedId); }}>Retry</button>
        </div>
      )}

      <section className="monitor-stats" aria-label="Monitoring overview">
        {loadingOverview && !overview
          ? stats.map((item, index) => (
            <div className="monitor-stat" key={index}>
              <Skeleton className="mon-sk-icon" />
              <Skeleton className="mon-sk-value" />
              <Skeleton className="mon-sk-line" />
              <Skeleton className="mon-sk-line short" />
            </div>
          ))
          : stats.map(item => (
            <div className={`monitor-stat tone-${item.tone}`} key={item.label}>
              <span className="monitor-stat-icon"><item.Icon size={19} aria-hidden="true" /></span>
              <strong>{item.value}</strong>
              <span className="monitor-stat-label">{item.label}</span>
              <span className="monitor-stat-hint">{item.hint}</span>
            </div>
          ))}
      </section>

      <section className="monitor-panel">
        <div className="panel-head">
          <div>
            <h3>Live student monitoring</h3>
            <p>Real heartbeat, incident and submission data from the monitoring API.</p>
          </div>
          <div className="live-chip" title="The page refreshes automatically every 20 seconds">
            <span className="live-dot" /> Live · 20s
          </div>
        </div>

        <div className="monitor-toolbar">
          <label className="monitor-search">
            <Search size={16} aria-hidden="true" />
            <input
              value={query}
              onChange={event => setQuery(event.target.value)}
              placeholder="Search by student name, code or email"
              aria-label="Search by student name"
            />
          </label>
          <label className="monitor-select">
            <span><Filter size={13} aria-hidden="true" /> Examination</span>
            <select value={selectedId} onChange={event => setSelectedId(event.target.value)} aria-label="Filter by examination">
              {!tests.length && <option value="">No monitored tests</option>}
              {tests.map(test => <option key={String(test.testId)} value={String(test.testId)}>{test.title}</option>)}
            </select>
          </label>
          <label className="monitor-select">
            <span>Monitoring status</span>
            <select value={statusFilter} onChange={event => setStatusFilter(event.target.value)} aria-label="Filter by monitoring status">
              <option value="all">All statuses</option>
              <option value="in_progress">Taking test</option>
              <option value="warning">Warned</option>
              <option value="auto_submit_required">Auto-submit required</option>
              <option value="auto_submitted">Auto-submitted</option>
              <option value="completed">Completed</option>
              <option value="abandoned">Terminated</option>
            </select>
          </label>
          <label className="monitor-select">
            <span>Camera status</span>
            <select value={cameraFilter} onChange={event => setCameraFilter(event.target.value)} aria-label="Filter by camera status">
              <option value="all">All cameras</option>
              <option value="connected">Connected</option>
              <option value="disconnected">Camera issue</option>
              <option value="offline">No live signal</option>
            </select>
          </label>
          <label className="monitor-select">
            <span>Examination status</span>
            <select value={examFilter} onChange={event => setExamFilter(event.target.value)} aria-label="Filter by examination status">
              <option value="all">All exam states</option>
              <option value="active">In progress</option>
              <option value="warning">Under warning</option>
              <option value="pending">Auto-submit pending</option>
              <option value="submitted">Submitted</option>
              <option value="auto">Auto-submitted</option>
              <option value="terminated">Terminated</option>
            </select>
          </label>
          <label className="monitor-select">
            <span>Anti-cheating status</span>
            <select value={reviewFilter} onChange={event => setReviewFilter(event.target.value)} aria-label="Filter by anti-cheating status">
              <option value="all">All alerts</option>
              <option value="review">For review</option>
              <option value="clear">No alerts</option>
            </select>
          </label>
          {hasFilters && (
            <button
              type="button"
              className="btn sm monitor-clear"
              onClick={() => { setQuery(""); setStatusFilter("all"); setCameraFilter("all"); setExamFilter("all"); setReviewFilter("all"); }}
            >
              Clear filters
            </button>
          )}
        </div>

        {!overview ? (
          <div className="monitor-skeleton-rows">
            {[0, 1, 2].map(item => <Skeleton key={item} className="mon-sk-row" />)}
          </div>
        ) : !tests.length ? (
          <EmptyState Icon={ShieldCheck} title="No monitored examinations yet">
            Turn on <b>Enable Camera Monitoring</b> in Create test or Edit test. Tests without it keep working exactly as before.
          </EmptyState>
        ) : (
          <>
            <div className="table-wrap monitor-table-wrap">
              <table className="monitor-table">
                <thead>
                  <tr>
                    <th>Student profile</th>
                    <th>Student ID</th>
                    <th>Examination</th>
                    <th>Started</th>
                    <th>Remaining</th>
                    <th>Camera</th>
                    <th>Face detection</th>
                    <th>Anti-cheating</th>
                    <th>Monitoring status</th>
                    <th>Examination status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleRows.map(row => (
                    <tr key={row.id} onClick={() => setModalId(row.id)} className="monitor-row">
                      <td data-label="Student profile">
                        <div className="mon-person">
                          <span className="mon-avatar">{initials(studentName(row.session))}</span>
                          <span>
                            <strong>{studentName(row.session)}</strong>
                            <small>{studentEmail(row.session)}</small>
                          </span>
                        </div>
                      </td>
                      <td data-label="Student ID"><code>{studentCode(row.session)}</code></td>
                      <td data-label="Examination">{detail && detail.test ? detail.test.title : "-"}</td>
                      <td data-label="Started">{fmtDate(row.session.startedAt)}</td>
                      <td data-label="Remaining"><span className={`mon-remaining ${row.remaining.key}`}>{row.remaining.label}</span></td>
                      <td data-label="Camera">
                        <Badge tone={row.camera.tone} Icon={row.camera.Icon} title={row.camera.tip}>{row.camera.label}</Badge>
                      </td>
                      <td data-label="Face detection">
                        <Badge tone={row.face.tone} Icon={row.face.Icon} title={row.face.tip}>{row.face.label}</Badge>
                      </td>
                      <td data-label="Anti-cheating">
                        <Badge tone={row.review.tone} Icon={row.review.Icon} title={row.review.title}>{row.review.label}</Badge>
                      </td>
                      <td data-label="Monitoring status">
                        <div className="mon-status-cell">
                          {row.live && <span className="mon-live-dot" title="Recent heartbeat received" />}
                          <Badge tone={statusTone(row.session.status)}>{statusLabel(row.session.status)}</Badge>
                        </div>
                      </td>
                      <td data-label="Examination status"><Badge tone={row.exam.tone} Icon={row.exam.Icon} title={row.exam.title}>{row.exam.label}</Badge></td>
                      <td data-label="Actions">
                        <button
                          type="button"
                          className="btn sm"
                          onClick={event => { event.stopPropagation(); setModalId(row.id); }}
                          title="Open student monitoring details"
                        >
                          <Eye size={14} /> Details
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {!rows.length ? (
              <EmptyState Icon={Search} title="No students match these filters">
                Try a different name, examination or status. The data shown is always read from your monitoring API.
              </EmptyState>
            ) : rows.length > PAGE_SIZE ? (
              <div className="mon-pagination">
                <span>Showing {(safePage - 1) * PAGE_SIZE + 1}–{Math.min(safePage * PAGE_SIZE, rows.length)} of {rows.length}</span>
                <div>
                  <button type="button" className="btn sm" disabled={safePage <= 1} onClick={() => setPage(value => Math.max(1, value - 1))}><ChevronLeft size={14} /> Previous</button>
                  <span className="mon-page-count">Page {safePage} / {pageCount}</span>
                  <button type="button" className="btn sm" disabled={safePage >= pageCount} onClick={() => setPage(value => Math.min(pageCount, value + 1))}>Next <ChevronRight size={14} /></button>
                </div>
              </div>
            ) : null}
          </>
        )}
      </section>

      <section className="monitor-panel policy-panel">
        <div className="panel-head compact">
          <div>
            <h3>Test policy</h3>
            <p>Rules saved with the selected examination.</p>
          </div>
          <ShieldCheck size={18} aria-hidden="true" />
        </div>
        {loadingDetail && !detail ? (
          <div className="monitor-skeleton-rows"><Skeleton className="mon-sk-row" /><Skeleton className="mon-sk-row" /></div>
        ) : !detail ? (
          <p className="mon-muted">Select a monitored examination to see its rules.</p>
        ) : (
          <>
            <div className="policy-grid">
              <div><span>Monitoring</span><Badge tone="success">On</Badge></div>
              <div><span>Camera permission</span><strong>{config && config.requireCamera ? "Required" : "Optional"}</strong></div>
              <div><span>Face detection</span><strong>{config && config.faceDetectionEnabled ? "Enabled" : "Disabled"}</strong></div>
              <div><span>One face only</span><strong>{config && config.allowSingleFace ? "Yes" : "No"}</strong></div>
              <div><span>Timeout</span><strong>{config ? config.faceMissingTimeout : "-"} s</strong></div>
              <div><span>Auto-submit</span><strong>{config && config.autoSubmitOnFaceMissing ? "Enabled" : "Disabled"}</strong></div>
              <div><span>Reconnection</span><strong>{config && config.allowCameraReconnection ? "Allowed" : "Not allowed"}</strong></div>
            </div>
            {config && config.warningMessage && (
              <blockquote className="policy-warning">“{config.warningMessage}”</blockquote>
            )}
          </>
        )}
      </section>

      <section className="monitor-panel">
        <div className="panel-head">
          <div>
            <h3>Incidents and warnings</h3>
            <p>Supported events with student, school, class, test, time, status and stored evidence.</p>
          </div>
          <Badge tone="neutral" Icon={FileText}>{visibleIncidents.length} event{visibleIncidents.length === 1 ? "" : "s"}</Badge>
        </div>
        <div className="mon-review-note">
          <ShieldCheck size={14} aria-hidden="true" />
          Alerts require teacher review. The system records events; it does not accuse a student automatically.
        </div>
        {loadingDetail && !detail ? (
          <div className="monitor-skeleton-rows"><Skeleton className="mon-sk-row" /><Skeleton className="mon-sk-row" /></div>
        ) : !visibleIncidents.length ? (
          <EmptyState Icon={CheckCircle2} title="No incidents recorded">
            Face, camera and submission events will appear here as the server records them.
          </EmptyState>
        ) : (
          <ol className="incident-timeline">
            {visibleIncidents.map(incident => (
              <li key={String(incident._id)} className={`incident-item ${incidentTone(incident.incidentType)}`}>
                <span className="incident-dot" aria-hidden="true" />
                <div className="incident-body">
                  <div className="incident-top">
                    <Badge tone={incidentTone(incident.incidentType)}>{incidentLabel(incident.incidentType)}</Badge>
                    <strong>{studentName(incident)}</strong>
                    <span className="incident-time"><Clock size={12} /> {fmtDate(incident.timestamp)}</span>
                  </div>
                  <p className="incident-evidence">
                    <strong>Evidence:</strong>{" "}
                    {incident.incidentDescription || "Text record only; no image or audio is uploaded"}
                  </p>
                  <div className="incident-meta">
                    <span>ID {studentCode(incident)}</span>
                    <span className="mon-dot">·</span>
                    <span>{studentSchool(incident)}</span>
                    <span className="mon-dot">·</span>
                    <span>{studentClass(incident)}</span>
                    <span className="mon-dot">·</span>
                    <span>{detail && detail.test ? detail.test.title : "Examination"}</span>
                    <span className="mon-dot">·</span>
                    <span>{statusLabel(incident.examinationStatus)}</span>
                    {incident.durationSeconds ? <><span className="mon-dot">·</span><span>{incident.durationSeconds}s</span></> : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      <section className="monitor-panel">
        <div className="panel-head">
          <div>
            <h3>Automatically submitted Test</h3>
            <p>Answers saved by a teacher-approved monitoring policy.</p>
          </div>
          <Badge tone="info" Icon={Timer}>{visibleAttempts.length} submission{visibleAttempts.length === 1 ? "" : "s"}</Badge>
        </div>
        {loadingDetail && !detail ? (
          <div className="monitor-skeleton-rows"><Skeleton className="mon-sk-row" /></div>
        ) : !visibleAttempts.length ? (
          <EmptyState Icon={Timer} title="No automatic submissions">
            Nothing was submitted by a monitoring rule for this examination yet.
          </EmptyState>
        ) : (
          <div className="table-wrap monitor-table-wrap">
            <table className="monitor-table compact-table">
              <thead>
                <tr><th>Student</th><th>Reason</th><th>Score</th><th>Submitted</th></tr>
              </thead>
              <tbody>
                {visibleAttempts.map(attempt => (
                  <tr key={String((attempt.studentId && attempt.studentId._id) || attempt._id)}>
                    <td data-label="Student">
                      <div className="mon-person">
                        <span className="mon-avatar">{initials(studentName(attempt))}</span>
                        <span><strong>{studentName(attempt)}</strong><small>{studentCode(attempt)}</small></span>
                      </div>
                    </td>
                    <td data-label="Reason" className="mon-wrap">{attempt.autoSubmitReason || "Monitoring policy"}</td>
                    <td data-label="Score"><span className="mon-score">{attempt.percentage}% · {attempt.score} pts</span></td>
                    <td data-label="Submitted">{fmtDate(attempt.submittedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {modalRow && (
        <div className="mon-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setModalId(null); }}>
          <section className="mon-modal" role="dialog" aria-modal="true" aria-label="Student monitoring details">
            <header className="mon-modal-head">
              <div className="mon-person">
                <span className="mon-avatar large">{initials(studentName(modalRow.session))}</span>
                <div>
                  <h3>{studentName(modalRow.session)}</h3>
                  <p>{studentEmail(modalRow.session)} · {studentCode(modalRow.session)}</p>
                  <p className="mon-modal-sub">{studentSchool(modalRow.session)} · {studentClass(modalRow.session)}</p>
                </div>
              </div>
              <button type="button" className="btn sm" onClick={() => setModalId(null)} title="Close details" aria-label="Close details"><X size={16} /></button>
            </header>

            <div className="mon-modal-body">
              <div className="mon-detail-grid">
                <div className="mon-detail-card">
                  <h4><GraduationCap size={15} /> Student information</h4>
                  <dl>
                    <div><dt>Full name</dt><dd>{studentName(modalRow.session)}</dd></div>
                    <div><dt>Student ID</dt><dd><code>{studentCode(modalRow.session)}</code></dd></div>
                    <div><dt>Email</dt><dd>{studentEmail(modalRow.session)}</dd></div>
                  </dl>
                </div>
                <div className="mon-detail-card">
                  <h4><GraduationCap size={15} /> School & class</h4>
                  <dl>
                    <div><dt>School</dt><dd>{studentSchool(modalRow.session)}</dd></div>
                    <div><dt>Class</dt><dd>{studentClass(modalRow.session)}</dd></div>
                    <div><dt>Examination</dt><dd>{detail && detail.test ? detail.test.title : "-"}</dd></div>
                  </dl>
                </div>
                <div className="mon-detail-card">
                  <h4><Camera size={15} /> Camera, microphone & preview</h4>
                  <dl>
                    <div><dt>Camera</dt><dd><Badge tone={modalRow.camera.tone} Icon={modalRow.camera.Icon} title={modalRow.camera.tip}>{modalRow.camera.label}</Badge></dd></div>
                    <div><dt>Microphone</dt><dd>{microphone && <Badge tone={microphone.tone} Icon={microphone.Icon} title={microphone.tip}>{microphone.label}</Badge>}</dd></div>
                    <div><dt>Connection</dt><dd><Badge tone={modalRow.connection.tone} Icon={modalRow.connection.Icon} title={modalRow.connection.tip}>{modalRow.connection.label}</Badge></dd></div>
                    <div><dt>Face status</dt><dd><Badge tone={modalRow.face.tone} Icon={modalRow.face.Icon} title={modalRow.face.tip}>{modalRow.face.label}</Badge></dd></div>
                    <div><dt>Anti-cheating</dt><dd><Badge tone={modalRow.review.tone} Icon={modalRow.review.Icon} title={modalRow.review.title}>{modalRow.review.label}</Badge></dd></div>
                    <div><dt>Warnings</dt><dd>{modalRow.session.warningCount || 0}</dd></div>
                  </dl>
                  <div className="mon-preview-note">
                    <Camera size={16} aria-hidden="true" />
                    <span>The live camera preview stays on the student's device. No video or audio is uploaded, so there is no teacher-side image to display.</span>
                  </div>
                </div>
                <div className="mon-detail-card">
                  <h4><FileText size={15} /> Examination information</h4>
                  <dl>
                    <div><dt>Started</dt><dd>{fmtDate(modalRow.session.startedAt)}</dd></div>
                    <div><dt>Remaining</dt><dd>{modalRow.remaining.label}</dd></div>
                    <div><dt>Last activity</dt><dd>{fmtDate(modalRow.session.lastSeen)}</dd></div>
                    <div><dt>Subject</dt><dd>{detail && detail.test ? (detail.test.subject || "-") : "-"}</dd></div>
                  </dl>
                </div>
                <div className="mon-detail-card">
                  <h4><Activity size={15} /> Examination progress</h4>
                  <div className="mon-progress"><span style={{ width: `${modalRow.progress}%` }} /></div>
                  <p className="mon-muted">{modalRow.progress}% of the allowed time elapsed · {statusLabel(modalRow.session.status)}</p>
                  <dl>
                    <div><dt>Answers</dt><dd><Badge tone={answersState(modalRow.session, modalAttempt).tone}>{answersState(modalRow.session, modalAttempt).label}</Badge></dd></div>
                    <div><dt>Examination status</dt><dd><Badge tone={modalRow.exam.tone} Icon={modalRow.exam.Icon} title={modalRow.exam.title}>{modalRow.exam.label}</Badge></dd></div>
                  </dl>
                  {terminationReason(modalRow.session, modalRow.incidents, modalAttempt) && (
                    <p className="mon-termination"><XCircle size={14} /> {terminationReason(modalRow.session, modalRow.incidents, modalAttempt)}</p>
                  )}
                </div>
              </div>

              <div className="mon-modal-section">
                <h4><ScanFace size={15} /> Face detection history</h4>
                {modalRow.incidents.filter(item => ["face_missing", "multiple_faces"].includes(item.incidentType)).length ? (
                  <ul className="mon-mini-list">
                    {modalRow.incidents.filter(item => ["face_missing", "multiple_faces"].includes(item.incidentType)).map(item => (
                      <li key={String(item._id)}><Badge tone={incidentTone(item.incidentType)}>{incidentLabel(item.incidentType)}</Badge><span>{fmtDate(item.timestamp)}</span><p><strong>Evidence:</strong> {item.incidentDescription || "Text record only"}</p></li>
                    ))}
                  </ul>
                ) : <p className="mon-muted">No face incident was reported for this session.</p>}
              </div>

              <div className="mon-modal-section">
                <h4><AlertTriangle size={15} /> Warning and incident timeline</h4>
                {modalRow.incidents.length ? (
                  <ol className="incident-timeline compact-timeline">
                    {modalRow.incidents.map(item => (
                      <li key={String(item._id)} className={`incident-item ${incidentTone(item.incidentType)}`}>
                        <span className="incident-dot" aria-hidden="true" />
                        <div className="incident-body">
                          <div className="incident-top">
                            <Badge tone={incidentTone(item.incidentType)}>{incidentLabel(item.incidentType)}</Badge>
                            <span className="incident-time">{fmtDate(item.timestamp)}</span>
                          </div>
                          <p className="incident-evidence"><strong>Evidence:</strong> {item.incidentDescription || "Text record only; no image or audio is uploaded"}</p>
                          <div className="incident-meta"><span>{statusLabel(item.examinationStatus)}</span></div>
                        </div>
                      </li>
                    ))}
                  </ol>
                ) : <p className="mon-muted">No warning or incident was recorded for this student.</p>}
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
