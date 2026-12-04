import React, { useState } from "react";
import { api, letter, uploadApi } from "./api";
import { blankCameraMonitoring, cameraMonitoringOf } from "./monitoring";
import {
  AlertCircle,
  BookOpen,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  FileUp,
  GraduationCap,
  ListChecks,
  Mic,
  Plus,
  Save,
  Send,
  ShieldCheck,
  Trash2,
  Trophy,
  Users,
  Video,
  X
} from "lucide-react";

export function blankQuestion() {
  return {
    type: "mcq",
    text: "",
    options: ["", "", "", ""],
    correctIndex: 0,
    points: 1
  };
}

export function blankAntiCheating() {
  return {
    requireCamera: false,
    requireMicrophone: false,
    allowCameraOnly: false
  };
}

export function antiCheatingOf(draft) {
  const value = (draft && draft.antiCheating) || {};
  const requireCamera = value.requireCamera === true;
  const requireMicrophone =
    requireCamera && value.requireMicrophone === true;

  return {
    requireCamera,
    requireMicrophone,
    allowCameraOnly:
      requireMicrophone && value.allowCameraOnly === true
  };
}

export function blankTest(teacher) {
  return {
    title: "",
    subject: "",
    description: "",
    durationMinutes: 30,
    audienceSchool: (teacher && teacher.school) || "",
    audienceClasses: [],
    antiCheating: blankAntiCheating(),
    cameraMonitoring: blankCameraMonitoring(),
    disableQuestionCopying: false,
    questions: [blankQuestion()]
  };
}

export function draftProblems(draft) {
  const problems = [];

  if (!String(draft.title || "").trim()) {
    problems.push("Test name is required.");
  }

  if (!String(draft.subject || "").trim()) {
    problems.push("Subject / Class is required.");
  }

  if (!(Number(draft.durationMinutes) > 0)) {
    problems.push("Duration must be at least 1 minute.");
  }

  if (!draft.questions || !draft.questions.length) {
    problems.push("Add at least one question.");
  }

  (draft.questions || []).forEach((q, i) => {
    const type = String(q.type || "mcq");

    if (!String(q.text || "").trim()) {
      problems.push(`Question ${i + 1}: text is required.`);
    }

    if (!(Number(q.points) > 0)) {
      problems.push(`Question ${i + 1}: points must be at least 1.`);
    }

    if (type === "mcq") {
      const options = q.options || [];

      if (options.length < 2) {
        problems.push(`Question ${i + 1}: add at least 2 options.`);
      }

      if (options.some(option => !String(option || "").trim())) {
        problems.push(`Question ${i + 1}: fill every option.`);
      }

      if (
        !Number.isInteger(q.correctIndex) ||
        q.correctIndex < 0 ||
        q.correctIndex >= options.length
      ) {
        problems.push(`Question ${i + 1}: choose the correct answer.`);
      }
    } else if (type === "true_false") {
      if (
        !Number.isInteger(q.correctIndex) ||
        q.correctIndex < 0 ||
        q.correctIndex > 1
      ) {
        problems.push(`Question ${i + 1}: select True or False.`);
      }
    } else if (type === "matching") {
      const pairs = Array.isArray(q.matchingPairs)
        ? q.matchingPairs
        : [];

      if (pairs.length < 2) {
        problems.push(`Question ${i + 1}: add at least 2 matching pairs.`);
      }

      if (pairs.some(p => !p.left || !p.right)) {
        problems.push(`Question ${i + 1}: fill every matching pair.`);
      }

      const lefts = pairs.map(p => p.left);
      const rights = pairs.map(p => p.right);

      if (
        new Set(lefts).size !== lefts.length ||
        new Set(rights).size !== rights.length
      ) {
        problems.push(`Question ${i + 1}: matching items must be unique.`);
      }
    } else if (type === "fill_in_gaps") {
      const gaps = Array.isArray(q.gaps) ? q.gaps : [];

      if (gaps.length < 1) {
        problems.push(`Question ${i + 1}: add at least one gap.`);
      }

      if (
        gaps.some(
          g =>
            !g.text ||
            !g.answers ||
            g.answers.length < 1
        )
      ) {
        problems.push(
          `Question ${i + 1}: every gap needs text and at least one answer.`
        );
      }
    } else if (type === "short_answer") {
      const expected = Array.isArray(q.expectedAnswers)
        ? q.expectedAnswers
        : [];

      if (expected.length < 1) {
        problems.push(`Question ${i + 1}: add at least one expected answer.`);
      }

      if (!q.markingGuide) {
        problems.push(`Question ${i + 1}: marking guide is required.`);
      }
    }
  });

  return problems;
}

function Section({
  id,
  step,
  Icon,
  title,
  description,
  badge,
  tone = "",
  children
}) {
  return (
    <section className={`ct-section ${tone}`} aria-labelledby={`${id}Title`}>
      <div className="ct-section-head">
        <span className="ct-step" aria-hidden="true">{step}</span>

        <span className="ct-section-icon" aria-hidden="true">
          <Icon size={17} />
        </span>

        <div className="ct-section-copy">
          <h3 id={`${id}Title`}>{title}</h3>
          <p>{description}</p>
        </div>

        {badge != null && (
          <span className="ct-section-badge">{badge}</span>
        )}
      </div>

      <div className="ct-section-body">{children}</div>
    </section>
  );
}

function Field({ id, label, hint, error, optional, children }) {
  return (
    <div className={`ct-field${error ? " has-error" : ""}`}>
      <div className="ct-field-top">
        <label htmlFor={id}>{label}</label>
        {optional && <span className="ct-optional">Optional</span>}
      </div>

      {children}

      {error ? (
        <p className="ct-field-error" id={`${id}Error`}>
          <AlertCircle size={13} aria-hidden="true" /> {error}
        </p>
      ) : hint ? (
        <p className="ct-field-hint">{hint}</p>
      ) : null}
    </div>
  );
}

function ToggleRow({
  label,
  description,
  checked,
  disabled,
  onChange,
  icon: Icon,
  tone = ""
}) {
  return (
    <label
      className={`ct-toggle${checked ? " is-on" : ""}${disabled ? " is-disabled" : ""} ${tone}`}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={event => onChange(event.target.checked)}
      />

      <span className="ct-switch" aria-hidden="true">
        <span></span>
      </span>

      <span className="ct-toggle-copy">
        <strong>
          {Icon && <Icon size={14} aria-hidden="true" />}
          {label}
        </strong>
        <small>{description}</small>
      </span>

      {checked && (
        <span className="ct-toggle-check" aria-hidden="true">
          <Check size={13} />
        </span>
      )}
    </label>
  );
}

export default function CreateTest({
  draft,
  setDraft,
  editId,
  me,
  onSaved,
  onToast
}) {
  const [file, setFile] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [uploadNotice, setUploadNotice] = useState(null);
  const [uploadStage, setUploadStage] = useState("idle");
  const [extractedCount, setExtractedCount] = useState(0);

  if (!draft) {
    return <div className="empty">Loading...</div>;
  }

  const problems = draftProblems(draft);
  const policy = antiCheatingOf(draft);
  const camera = cameraMonitoringOf(draft.cameraMonitoring);

  const publishProblems = problems.concat(
    (draft.audienceClasses || []).length
      ? []
      : ["Select at least one class to publish this test to."]
  );

  const publishOnlyProblems = publishProblems.slice(problems.length);

  const titleIssue = problems.includes("Test name is required.")
    ? "Test name is required."
    : "";

  const subjectIssue = problems.includes("Subject / Class is required.")
    ? "Subject / Class is required."
    : "";

  const durationIssue = problems.includes(
    "Duration must be at least 1 minute."
  )
    ? "Duration must be at least 1 minute."
    : "";

  const noQuestionsIssue = problems.includes(
    "Add at least one question."
  )
    ? "Add at least one question."
    : "";

  const selectedClasses = draft.audienceClasses || [];
  const availableClasses = (me && me.classes) || [];

  const totalPoints = draft.questions.reduce(
    (sum, q) =>
      sum + (Number(q.points) > 0 ? Number(q.points) : 0),
    0
  );

  // Copy the test, update the copy, and give it back to React.
  function change(update) {
    const copy = JSON.parse(JSON.stringify(draft));
    update(copy);
    setDraft(copy);
  }

  // Upload questions and add them directly to Question Builder.
  async function uploadTestFile() {
    if (!file) {
      setUploadNotice({
        type: "err",
        text: "Choose a file first"
      });

      onToast("Choose a file first", "err");
      return;
    }

    setUploadNotice(null);
    setUploadStage("processing");
    setUploading(true);

    try {
      const data = await uploadApi("/api/tests/upload", file);

      const loaded = data?.test || {};
      const extracted = Array.isArray(loaded.questions)
        ? loaded.questions
        : [];

      const skipped = data?.skippedOpenQuestions || 0;

      if (extracted.length === 0) {
        const skipMsg = skipped > 0
          ? ` (${skipped} open question(s) skipped)`
          : "";

        const message =
          `No supported questions could be extracted from this file.${skipMsg}`;

        setUploadStage("error");
        setUploadNotice({
          type: "err",
          text: message
        });

        onToast(message, "err");
        return;
      }

      // Automatically add extracted questions to existing questions.
      change(previous => ({
        ...previous,
        questions: [
          ...(previous.questions || []),
          ...extracted
        ]
      }));

      setExtractedCount(extracted.length);
      setUploadStage("success");

      const skipMsg = skipped > 0
        ? ` (${skipped} open question(s) skipped)`
        : "";

      const message =
        `Successfully extracted and autofilled ${extracted.length} question(s).${skipMsg}`;

      setUploadNotice({
        type: "ok",
        text: message
      });

      onToast(message);

    } catch (e) {
      console.error("Question upload error:", e);

      const message = e.message || "Unable to read this file.";

      setUploadStage("error");
      setUploadNotice({
        type: "err",
        text: message
      });

      onToast(message, "err");

    } finally {
      setUploading(false);
    }
  }

  function removeUploadedFile() {
    setFile(null);
    setUploadNotice(null);
    setUploadStage("idle");
    setExtractedCount(0);
  }

  function setAntiCheating(key, value) {
    change(d => {
      const currentPolicy = antiCheatingOf(d);
      currentPolicy[key] = value;

      if (key === "requireCamera" && !value) {
        currentPolicy.requireMicrophone = false;
        currentPolicy.allowCameraOnly = false;
      }

      if (key === "requireMicrophone" && !value) {
        currentPolicy.allowCameraOnly = false;
      }

      d.antiCheating = currentPolicy;
    });
  }

  function setMonitoring(key, value) {
    change(d => {
      const config = cameraMonitoringOf(d.cameraMonitoring);
      config[key] = value;

      if (key === "faceDetectionEnabled" && !value) {
        config.allowSingleFace = false;
        config.multipleFaceDetection = false;
        config.autoSubmitOnFaceMissing = false;
      }

      if (key === "multipleFaceDetection" && !value) {
        config.allowSingleFace = false;
      }

      d.cameraMonitoring = config;
    });
  }

  function removeOption(questionIndex, optionIndex) {
    change(d => {
      const q = d.questions[questionIndex];

      q.options.splice(optionIndex, 1);

      if (q.correctIndex === optionIndex) {
        q.correctIndex = 0;
      } else if (q.correctIndex > optionIndex) {
        q.correctIndex--;
      }
    });
  }

  async function save(publish) {
    if (problems.length) {
      onToast("Complete the highlighted fields before saving", "err");
      return;
    }

    if (publish && !(draft.audienceClasses || []).length) {
      onToast(
        "Select at least one class to publish this test to",
        "err"
      );
      return;
    }

    try {
      const body = {
        ...draft,
        publish,
        antiCheating: antiCheatingOf(draft),
        cameraMonitoring: cameraMonitoringOf(draft.cameraMonitoring)
      };

      if (editId) {
        await api(`/api/tests/${editId}`, "PUT", body);
      } else {
        await api("/api/tests", "POST", body);
      }

      onToast(editId ? "Test updated" : "Test created");
      onSaved();

    } catch (e) {
      onToast(e.message, "err");
    }
  }

  return (
    <div className="card create-card ct-page">

      {/* HEADER */}
      <header className="ct-hero">
        <div className="ct-hero-copy">
          <span className="ct-eyebrow">
            <Trophy size={13} aria-hidden="true" />
            Teacher workspace
          </span>

          <h2>{editId ? "Edit Test" : "Create Test"}</h2>

          <p>
            Build the exam, choose its audience, set safety rules
            and publish with confidence.
          </p>
        </div>

        <div className="ct-hero-side">
          <span className="ct-hero-icon" aria-hidden="true">
            <ClipboardList size={26} />
          </span>

          <div className="ct-hero-metrics">
            <span>
              <strong>{draft.questions.length}</strong> questions
            </span>

            <span>
              <strong>{totalPoints}</strong> points
            </span>

            {editId && (
              <span className="ct-edit-pill">
                Editing existing test
              </span>
            )}
          </div>
        </div>
      </header>

      {/* SECTION 1: TEST INFORMATION */}
      <Section
        id="ctInfo"
        step={1}
        Icon={ClipboardList}
        title="Test Information"
        description="The details students see before they begin."
      >
        <div className="ct-grid two">
          <Field
            id="ctTitle"
            label="Test title"
            error={titleIssue}
            hint="Use a short, recognisable name for your students."
          >
            <input
              id="ctTitle"
              className="ct-input"
              value={draft.title}
              onChange={e =>
                change(d => {
                  d.title = e.target.value;
                })
              }
              placeholder="e.g. Biology Quiz – Term 1"
              aria-invalid={!!titleIssue}
            />
          </Field>

          <Field
            id="ctSubject"
            label="Subject / Class"
            error={subjectIssue}
            hint="For example: Mathematics, S3 Chemistry or History."
          >
            <input
              id="ctSubject"
              className="ct-input"
              value={draft.subject}
              onChange={e =>
                change(d => {
                  d.subject = e.target.value;
                })
              }
              placeholder="Enter subject or class"
              aria-invalid={!!subjectIssue}
            />
          </Field>
        </div>

        <Field
          id="ctDescription"
          label="Description"
          optional
          hint="Short instructions help students understand what the test covers."
        >
          <textarea
            id="ctDescription"
            className="ct-input"
            rows={3}
            value={draft.description}
            onChange={e =>
              change(d => {
                d.description = e.target.value;
              })
            }
            placeholder="Instructions for students..."
          />
        </Field>

        <Field
          id="ctDuration"
          label="Duration (minutes)"
          error={durationIssue}
          hint="The timer starts when a student begins the exam."
        >
          <div className="ct-duration">
            <input
              id="ctDuration"
              className="ct-input"
              type="number"
              min="1"
              value={draft.durationMinutes}
              onChange={e =>
                change(d => {
                  d.durationMinutes = Number(e.target.value) || 1;
                })
              }
              aria-invalid={!!durationIssue}
            />

            <span className="ct-duration-unit">minutes</span>
          </div>
        </Field>
      </Section>

      {/* SECTION 2: FILE UPLOAD */}
      <Section
        id="ctUpload"
        step={2}
        Icon={FileUp}
        title="Upload Questions from File"
        description="Import a prepared question file, or write questions manually below."
        badge="PDF · DOCX · XLSX · XLS · TXT · JSON"
      >
        <div className="ct-upload-section">
          <div
            className={`ct-dropzone${dragging ? " is-dragging" : ""} ${
              uploadStage === "processing" ? " is-processing" : ""
            } ${
              uploadStage === "success" ? " is-success" : ""
            }`}
            onDragOver={event => {
              event.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);

              const dropped =
                event.dataTransfer.files &&
                event.dataTransfer.files[0];

              if (dropped) {
                setFile(dropped);
                setUploadNotice(null);
                setUploadStage("idle");
              }
            }}
          >
            <div className="ct-drop-content">
              {file && (
                <div className="ct-file-selected">
                  <button
                    type="button"
                    className="ct-file-remove"
                    onClick={removeUploadedFile}
                    aria-label="Remove file"
                  >
                    <X size={14} aria-hidden="true" />
                  </button>

                  <div className="ct-file-info">
                    <span className="ct-file-icon">
                      <FileUp size={16} aria-hidden="true" />
                    </span>

                    <span className="ct-file-name">
                      {file.name}
                    </span>
                  </div>
                </div>
              )}

              {!file && (
                <>
                  <span className="ct-drop-icon" aria-hidden="true">
                    <FileUp size={24} />
                  </span>

                  <div className="ct-drop-text">
                    <strong>Drop a question file here</strong>
                    <p>
                      PDF, DOCX, XLSX, XLS, TXT or JSON · maximum 8 MB
                    </p>
                  </div>
                </>
              )}

              <input
                className="ct-file-input"
                type="file"
                aria-label="Question file"
                accept=".pdf,.docx,.xlsx,.xls,.txt,.json"
                onChange={e => {
                  setFile(e.target.files[0] || null);
                  setUploadNotice(null);
                  setUploadStage("idle");
                }}
              />
            </div>
          </div>

          {file && uploadStage !== "success" && (
            <div className="ct-upload-actions">
              <button
                type="button"
                className="ct-upload-btn primary"
                onClick={uploadTestFile}
                disabled={uploading}
              >
                {uploading
                  ? "Processing file…"
                  : "Upload & autofill questions"}
              </button>

              {uploading && (
                <div className="ct-processing">
                  <span className="ct-processing-dot"></span>
                  <span className="ct-processing-dot"></span>
                  <span className="ct-processing-dot"></span>
                  <span className="ct-processing-text">
                    Analyzing and autofilling questions…
                  </span>
                </div>
              )}
            </div>
          )}

          {uploadStage === "success" && (
            <div className="ct-upload-success">
              <span className="ct-success-icon">
                <CheckCircle2 size={20} aria-hidden="true" />
              </span>

              <div className="ct-success-text">
                <strong>Questions autofilled</strong>
                <p>
                  {extractedCount} question(s) automatically added
                  to the question builder below.
                </p>
              </div>

              <button
                type="button"
                className="ct-upload-btn outline"
                onClick={() => {
                  setFile(null);
                  setUploadStage("idle");
                  setUploadNotice(null);
                  setExtractedCount(0);
                }}
              >
                Upload another file
              </button>
            </div>
          )}

          {uploadStage === "error" && (
            <div className="ct-upload-error" role="alert">
              <span className="ct-error-icon">
                <AlertCircle size={20} aria-hidden="true" />
              </span>

              <span>
                {uploadNotice?.text || "Unable to process the file."}
              </span>
            </div>
          )}

          {uploadNotice && uploadStage !== "success" && uploadStage !== "error" && (
            <div className={`ct-upload-notice ${uploadNotice.type}`} role={uploadNotice.type === "err" ? "alert" : "status"}>
              {uploadNotice.type === "ok" ? <CheckCircle2 size={16} aria-hidden="true" /> : <AlertCircle size={16} aria-hidden="true" />}
              <span>{uploadNotice.text}</span>
            </div>
          )}

          <p className="ct-note">
            Uploaded questions are added to the question builder below.
            Your title, subject, description and duration stay exactly
            as you wrote them.
          </p>
        </div>
      </Section>

      {/* SECTION 3: AUDIENCE */}
      <Section
        id="ctAudience"
        step={3}
        Icon={Users}
        title="Publish to Classes"
        description="Choose who is allowed to see this test after publishing."
        badge={`${selectedClasses.length} selected`}
      >
        <div className="ct-school-note">
          <ShieldCheck size={16} aria-hidden="true" />

          <span>
            {draft.audienceSchool
              ? `Only students of ${draft.audienceSchool} in the selected classes will see this test.`
              : "Set your school and classes in “My school & classes” before publishing."}
          </span>
        </div>

        <p className="ct-section-hint">
          Only students from the selected classes and your school
          can see the published test. A draft can be saved before
          choosing a class.
        </p>

        {availableClasses.length ? (
          <div className="ct-class-grid">
            {availableClasses.map(className => {
              const checked = selectedClasses.some(
                value =>
                  String(value).toLowerCase() ===
                  className.toLowerCase()
              );

              return (
                <label
                  className={`ct-class-card${checked ? " is-selected" : ""}`}
                  key={className}
                >
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={e =>
                      change(d => {
                        const selected = new Set(
                          (d.audienceClasses || []).map(value =>
                            String(value).toLowerCase()
                          )
                        );

                        const classKey = className.toLowerCase();

                        if (e.target.checked) {
                          selected.add(classKey);
                        } else {
                          selected.delete(classKey);
                        }

                        d.audienceClasses = Array.from(selected);
                      })
                    }
                  />

                  <span className="ct-class-check" aria-hidden="true">
                    <Check size={12} />
                  </span>

                  <span>{className}</span>
                </label>
              );
            })}
          </div>
        ) : (
          <div className="ct-inline-empty">
            <GraduationCap size={16} aria-hidden="true" />
            No classes are set on your profile yet.
          </div>
        )}

        {!selectedClasses.length && (
          <div className="ct-inline-warning" role="status">
            <AlertCircle size={15} aria-hidden="true" />
            Select at least one class before publishing.
            A draft can be saved without one.
          </div>
        )}
      </Section>

      {/* SECTION 4: ANTI-CHEATING */}
      <Section
        id="ctDevice"
        step={4}
        Icon={ShieldCheck}
        title="Anti-Cheating Settings"
        description="Teacher-only device checks students must allow before starting."
      >
        <div className="ct-toggle-stack">
          <ToggleRow
            icon={Camera}
            label="Require camera"
            description="Students must allow webcam access before the timer starts."
            checked={policy.requireCamera}
            onChange={value =>
              setAntiCheating("requireCamera", value)
            }
          />

          <ToggleRow
            icon={Mic}
            label="Require microphone"
            description="Requires the camera first, so an exam cannot demand audio only."
            checked={policy.requireMicrophone}
            disabled={!policy.requireCamera}
            onChange={value =>
              setAntiCheating("requireMicrophone", value)
            }
          />

          <ToggleRow
            icon={Video}
            label="Allow camera-only devices"
            description="Available only when a microphone is required and the device has none."
            checked={policy.allowCameraOnly}
            disabled={!policy.requireMicrophone}
            onChange={value =>
              setAntiCheating("allowCameraOnly", value)
            }
          />

          <ToggleRow
            icon={ClipboardList}
            label="Disable Question Copying"
            description="Stops students from selecting or copying this test's questions while they take it."
            checked={draft.disableQuestionCopying === true}
            onChange={value =>
              change(d => {
                d.disableQuestionCopying = value;
              })
            }
          />
        </div>

        <div className="ct-explanation">
          <BookOpen size={15} aria-hidden="true" />

          <p>
            {!policy.requireCamera
              ? "No device check: a student can start without a camera or microphone."
              : !policy.requireMicrophone
                ? "The camera must be allowed before the timer starts; a microphone is not needed."
                : policy.allowCameraOnly
                  ? "The camera must be allowed. If a device has no microphone, the student may continue with the camera only."
                  : "Both the camera and the microphone must be allowed before the student starts the test."}
          </p>
        </div>
      </Section>

      {/* SECTION 5: CAMERA MONITORING */}
      <Section
        id="ctSecurity"
        step={5}
        Icon={Camera}
        title="Exam Security & Camera Monitoring"
        description="Optional live camera monitoring, face rules and incident response."
        tone="security"
        badge={camera.enabled ? "Monitoring on" : "Monitoring off"}
      >
        <div className="ct-monitor-master">
          <ToggleRow
            icon={ShieldCheck}
            label="Enable Camera Monitoring"
            description="Turns on the live preview and records permitted incidents for this test."
            checked={camera.enabled}
            onChange={value => setMonitoring("enabled", value)}
          />
        </div>

        <div className={`ct-monitor-body${!camera.enabled ? " is-off" : ""}`}>
          <div className="ct-subgroup">
            <h4>
              <Video size={14} aria-hidden="true" />
              Camera &amp; face checks
            </h4>

            <div className="ct-toggle-stack two">
              <ToggleRow
                icon={Camera}
                label="Require Camera Permission"
                description="Student must grant webcam access before starting."
                checked={camera.requireCamera}
                disabled={!camera.enabled}
                onChange={value =>
                  setMonitoring("requireCamera", value)
                }
              />

              <ToggleRow
                icon={Users}
                label="Enable Face Detection"
                description="Watches whether a face is visible during the exam."
                checked={camera.faceDetectionEnabled}
                disabled={!camera.enabled}
                onChange={value =>
                  setMonitoring("faceDetectionEnabled", value)
                }
              />

              <ToggleRow
                icon={Check}
                label="Allow Only One Face"
                description="Needs face detection and multiple-face detection to be on."
                checked={camera.allowSingleFace}
                disabled={
                  !camera.enabled ||
                  !camera.faceDetectionEnabled ||
                  !camera.multipleFaceDetection
                }
                onChange={value =>
                  setMonitoring("allowSingleFace", value)
                }
              />

              <ToggleRow
                icon={Users}
                label="Multiple Face Detection"
                description="Flags an incident when more than one face appears."
                checked={camera.multipleFaceDetection}
                disabled={
                  !camera.enabled ||
                  !camera.faceDetectionEnabled
                }
                onChange={value =>
                  setMonitoring("multipleFaceDetection", value)
                }
              />
            </div>
          </div>

          <div className="ct-subgroup">
            <h4>
              <Clock size={14} aria-hidden="true" />
              Incident response
            </h4>

            <div className="ct-toggle-stack two">
              <ToggleRow
                icon={CheckCircle2}
                label="Allow Camera Reconnection"
                description="Lets a student reconnect after a brief camera drop."
                checked={camera.allowCameraReconnection}
                disabled={!camera.enabled}
                onChange={value =>
                  setMonitoring("allowCameraReconnection", value)
                }
              />

              <ToggleRow
                icon={Send}
                label="Automatically Submit Test When Face Is Missing"
                description="Submits saved answers when the missing-face countdown ends."
                checked={camera.autoSubmitOnFaceMissing}
                disabled={
                  !camera.enabled ||
                  !camera.faceDetectionEnabled
                }
                onChange={value =>
                  setMonitoring("autoSubmitOnFaceMissing", value)
                }
              />
            </div>

            <div className="ct-grid two ct-monitor-fields">
              <Field
                id="ctFaceTimeout"
                label="Face Disappearance Timeout (seconds)"
                hint="Between 1 and 120 seconds."
              >
                <input
                  id="ctFaceTimeout"
                  className="ct-input"
                  type="number"
                  min="1"
                  max="120"
                  disabled={!camera.enabled}
                  value={camera.faceMissingTimeout}
                  onChange={e =>
                    setMonitoring(
                      "faceMissingTimeout",
                      Number(e.target.value) || 1
                    )
                  }
                />
              </Field>

              <Field
                id="ctWarningMessage"
                label="Warning Message"
                hint="Shown to the student when an incident starts."
              >
                <textarea
                  id="ctWarningMessage"
                  className="ct-input"
                  rows={2}
                  disabled={!camera.enabled}
                  value={camera.warningMessage}
                  onChange={e =>
                    setMonitoring("warningMessage", e.target.value)
                  }
                />
              </Field>
            </div>
          </div>

          <div className="ct-explanation">
            <ShieldCheck size={15} aria-hidden="true" />

            <p>
              {!camera.enabled
                ? "Camera monitoring is off. No webcam permission or face detection will be requested for this test."
                : `Students see a small live preview. A face missing, more than one face, or a disconnected camera shows your warning message and starts a ${camera.faceMissingTimeout}-second countdown. ` +
                  (camera.autoSubmitOnFaceMissing
                    ? "When the countdown ends, their saved answers are submitted automatically."
                    : "When the countdown ends, the incident is recorded but the test keeps running.")}
            </p>
          </div>
        </div>
      </Section>

      {/* SECTION 6: QUESTIONS BUILDER */}
      <Section
        id="ctQuestions"
        step={6}
        Icon={ListChecks}
        title="Questions Builder"
        description="Write each question, its options, the correct answer and its points."
        badge={`${draft.questions.length} questions · ${totalPoints} points`}
      >
        {noQuestionsIssue && (
          <div className="ct-inline-error" role="alert">
            <AlertCircle size={15} aria-hidden="true" />
            {noQuestionsIssue}
          </div>
        )}

        <div className="ct-question-list">
          {draft.questions.map((q, i) => {
            const type = String(q.type || "mcq");

            const textIssue = problems.includes(
              `Question ${i + 1}: text is required.`
            )
              ? "Question text is required."
              : "";

            const pointsIssue = problems.includes(
              `Question ${i + 1}: points must be at least 1.`
            )
              ? "Points must be at least 1."
              : "";

            const typeSpecificIssue = problems.filter(
              p =>
                p.startsWith(`Question ${i + 1}:`) &&
                !p.includes("text is required") &&
                !p.includes("points must be at least 1")
            );

            return (
              <article
                className={`ct-question${
                  textIssue ||
                  pointsIssue ||
                  typeSpecificIssue.length > 0
                    ? " has-error"
                    : ""
                }`}
                key={i}
              >
                <div className="ct-question-top">
                  <span className="ct-question-badge" aria-hidden="true">
                    Q{i + 1}
                  </span>

                  <div className="ct-question-meta">
                    <strong>Question {i + 1}</strong>
                    <span>
                      {Number(q.points) > 0 ? Number(q.points) : 0} points
                    </span>
                  </div>

                  <button
                    type="button"
                    className="ct-icon-btn"
                    onClick={() =>
                      change(d => {
                        d.questions.splice(i, 1);
                      })
                    }
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    Delete
                  </button>
                </div>

                <Field id={`ctQType${i}`} label="Question type">
                  <select
                    id={`ctQType${i}`}
                    className="ct-input"
                    value={type}
                    onChange={e => {
                      const newType = e.target.value;

                      change(d => {
                        const qq = d.questions[i];

                        qq.type = newType;

                        if (newType === "mcq") {
                          if (!qq.options || qq.options.length === 0) {
                            qq.options = ["", "", "", ""];
                          }

                          if (
                            !Number.isInteger(qq.correctIndex) ||
                            qq.correctIndex < 0 ||
                            qq.correctIndex >= qq.options.length
                          ) {
                            qq.correctIndex = 0;
                          }
                        } else if (newType === "true_false") {
                          qq.options = ["True", "False"];

                          if (
                            !Number.isInteger(qq.correctIndex) ||
                            qq.correctIndex < 0 ||
                            qq.correctIndex > 1
                          ) {
                            qq.correctIndex = 0;
                          }
                        } else if (newType === "matching") {
                          if (
                            !qq.matchingPairs ||
                            qq.matchingPairs.length === 0
                          ) {
                            qq.matchingPairs = [
                              { left: "", right: "", matchIndex: -1 },
                              { left: "", right: "", matchIndex: -1 }
                            ];
                          }
                        } else if (newType === "fill_in_gaps") {
                          if (!qq.gaps || qq.gaps.length === 0) {
                            qq.gaps = [
                              { text: "", answers: [""], points: 1 }
                            ];
                          }
                        } else if (newType === "short_answer") {
                          if (!qq.expectedAnswers) {
                            qq.expectedAnswers = [""];
                          }

                          if (!qq.markingGuide) {
                            qq.markingGuide = "";
                          }
                        }
                      });
                    }}
                  >
                    <option value="mcq">Multiple Choice</option>
                    <option value="true_false">True / False</option>
                    <option value="matching">Matching</option>
                    <option value="fill_in_gaps">Fill in the Gaps</option>
                    <option value="short_answer">Short Answer</option>
                  </select>
                </Field>

                <Field
                  id={`ctQText${i}`}
                  label="Question text"
                  error={textIssue}
                >
                  <input
                    id={`ctQText${i}`}
                    className="ct-input"
                    value={q.text}
                    onChange={e =>
                      change(d => {
                        d.questions[i].text = e.target.value;
                      })
                    }
                    placeholder="Type your question..."
                    aria-invalid={!!textIssue}
                  />
                </Field>

                {/* MULTIPLE CHOICE */}
                {type === "mcq" && (
                  <>
                    <div className="ct-options-head">
                      <strong>Answer options</strong>
                      <span>
                        Click the circle to mark the correct answer
                      </span>
                    </div>

                    <div className="ct-options">
                      {(q.options || []).map((option, j) => (
                        <div
                          className={`ct-option${
                            q.correctIndex === j ? " is-correct" : ""
                          }`}
                          key={j}
                        >
                          <input
                            type="radio"
                            id={`ctQCorrect${i}_${j}`}
                            name={"correct-" + i}
                            aria-label={
                              "Mark " + letter(j) + " as the correct answer"
                            }
                            checked={q.correctIndex === j}
                            onChange={() =>
                              change(d => {
                                d.questions[i].correctIndex = j;
                              })
                            }
                          />

                          <label
                            className="ct-option-letter"
                            htmlFor={`ctQCorrect${i}_${j}`}
                          >
                            {letter(j)}
                          </label>

                          <input
                            className="ct-option-input"
                            value={option}
                            onChange={e =>
                              change(d => {
                                d.questions[i].options[j] = e.target.value;
                              })
                            }
                            placeholder={"Option " + letter(j)}
                          />

                          {q.correctIndex === j && (
                            <span className="ct-correct-tag">
                              <CheckCircle2 size={13} aria-hidden="true" />
                              Correct answer
                            </span>
                          )}

                          {(q.options || []).length > 2 && (
                            <button
                              type="button"
                              className="ct-option-remove"
                              aria-label={"Remove option " + letter(j)}
                              onClick={() => removeOption(i, j)}
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}
                    </div>

                    <button
                      type="button"
                      className="ct-add-option"
                      onClick={() =>
                        change(d => {
                          d.questions[i].options.push("");
                        })
                      }
                    >
                      <Plus size={14} aria-hidden="true" />
                      Add option
                    </button>
                  </>
                )}

                {/* TRUE OR FALSE */}
                {type === "true_false" && (
                  <>
                    <div className="ct-options-head">
                      <strong>Correct answer</strong>
                      <span>
                        Select whether the statement is True or False
                      </span>
                    </div>

                    <div className="ct-options">
                      {["True", "False"].map((opt, j) => (
                        <div
                          className={`ct-option${
                            q.correctIndex === j ? " is-correct" : ""
                          }`}
                          key={j}
                        >
                          <input
                            type="radio"
                            id={`ctQCorrect${i}_${j}`}
                            name={"correct-" + i}
                            aria-label={"Mark " + opt + " as the correct answer"}
                            checked={q.correctIndex === j}
                            onChange={() =>
                              change(d => {
                                d.questions[i].correctIndex = j;
                              })
                            }
                          />

                          <label
                            className="ct-option-letter"
                            htmlFor={`ctQCorrect${i}_${j}`}
                          >
                            {opt}
                          </label>
                        </div>
                      ))}
                    </div>
                  </>
                )}

                {/* MATCHING */}
                {type === "matching" && (
                  <>
                    <div className="ct-options-head">
                      <strong>Matching pairs</strong>
                      <span>
                        Match items in Column A to items in Column B
                      </span>
                    </div>

                    <div className="ct-matching">
                      {(q.matchingPairs || []).map((pair, pIdx) => (
                        <div className="ct-matching-row" key={pIdx}>
                          <div className="ct-matching-col">
                            <label>Column A</label>
                            <input
                              className="ct-input"
                              value={pair.left}
                              onChange={e =>
                                change(d => {
                                  d.questions[i].matchingPairs[pIdx].left =
                                    e.target.value;
                                })
                              }
                              placeholder="Item A"
                            />
                          </div>

                          <div className="ct-matching-col">
                            <label>Column B</label>
                            <input
                              className="ct-input"
                              value={pair.right}
                              onChange={e =>
                                change(d => {
                                  d.questions[i].matchingPairs[pIdx].right =
                                    e.target.value;
                                })
                              }
                              placeholder="Item B"
                            />
                          </div>

                          <div className="ct-matching-match">
                            <label>Matches</label>
                            <select
                              className="ct-input"
                              value={
                                pair.matchIndex >= 0
                                  ? pair.matchIndex
                                  : 0
                              }
                              onChange={e =>
                                change(d => {
                                  d.questions[i].matchingPairs[pIdx].matchIndex =
                                    Number(e.target.value);
                                })
                              }
                            >
                              {(q.matchingPairs || []).map((_, mIdx) => (
                                <option key={mIdx} value={mIdx}>
                                  {mIdx + 1}
                                </option>
                              ))}
                            </select>
                          </div>

                          {(q.matchingPairs || []).length > 2 && (
                            <button
                              type="button"
                              className="ct-option-remove"
                              onClick={() =>
                                change(d => {
                                  d.questions[i].matchingPairs.splice(
                                    pIdx,
                                    1
                                  );
                                })
                              }
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}

                      <button
                        type="button"
                        className="ct-add-option"
                        onClick={() =>
                          change(d => {
                            d.questions[i].matchingPairs.push({
                              left: "",
                              right: "",
                              matchIndex: -1
                            });
                          })
                        }
                      >
                        <Plus size={14} aria-hidden="true" />
                        Add pair
                      </button>
                    </div>
                  </>
                )}

                {/* FILL IN THE GAPS */}
                {type === "fill_in_gaps" && (
                  <>
                    <div className="ct-options-head">
                      <strong>Gaps</strong>
                      <span>
                        Enter the sentence with gaps. Each gap needs at least
                        one accepted answer.
                      </span>
                    </div>

                    <div className="ct-gaps">
                      {(q.gaps || []).map((gap, gIdx) => (
                        <div className="ct-gap-row" key={gIdx}>
                          <div className="ct-gap-text">
                            <label>Gap text</label>
                            <input
                              className="ct-input"
                              value={gap.text}
                              onChange={e =>
                                change(d => {
                                  d.questions[i].gaps[gIdx].text =
                                    e.target.value;
                                })
                              }
                              placeholder="Enter gap text..."
                            />
                          </div>

                          <div className="ct-gap-answers">
                            <label>Accepted answers</label>

                            {(gap.answers || []).map((ans, aIdx) => (
                              <div className="ct-answer-row" key={aIdx}>
                                <input
                                  className="ct-input"
                                  value={ans}
                                  onChange={e =>
                                    change(d => {
                                      d.questions[i].gaps[gIdx].answers[aIdx] =
                                        e.target.value;
                                    })
                                  }
                                  placeholder="Accepted answer"
                                />

                                {(gap.answers || []).length > 1 && (
                                  <button
                                    type="button"
                                    className="ct-option-remove"
                                    onClick={() =>
                                      change(d => {
                                        d.questions[i].gaps[gIdx].answers.splice(
                                          aIdx,
                                          1
                                        );
                                      })
                                    }
                                  >
                                    <Trash2 size={13} aria-hidden="true" />
                                  </button>
                                )}
                              </div>
                            ))}

                            <button
                              type="button"
                              className="ct-add-option"
                              onClick={() =>
                                change(d => {
                                  d.questions[i].gaps[gIdx].answers.push("");
                                })}
                              style={{ marginTop: 4 }}
                            >
                              <Plus size={12} aria-hidden="true" />
                              Add answer
                            </button>
                          </div>

                          <div className="ct-gap-points">
                            <label>Points</label>
                            <input
                              className="ct-input ct-points-input"
                              type="number"
                              min="1"
                              value={gap.points}
                              onChange={e =>
                                change(d => {
                                  d.questions[i].gaps[gIdx].points =
                                    Number(e.target.value) || 1;
                                })
                              }
                            />
                          </div>

                          {(q.gaps || []).length > 1 && (
                            <button
                              type="button"
                              className="ct-option-remove"
                              onClick={() =>
                                change(d => {
                                  d.questions[i].gaps.splice(gIdx, 1);
                                })
                              }
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}

                      <button
                        type="button"
                        className="ct-add-option"
                        onClick={() =>
                          change(d => {
                            d.questions[i].gaps.push({
                              text: "",
                              answers: [""],
                              points: 1
                            });
                          })
                        }
                      >
                        <Plus size={14} aria-hidden="true" />
                        Add gap
                      </button>
                    </div>
                  </>
                )}

                {/* SHORT ANSWER */}
                {type === "short_answer" && (
                  <>
                    <div className="ct-options-head">
                      <strong>Expected answers</strong>
                      <span>
                        Enter acceptable answers (case-insensitive)
                      </span>
                    </div>

                    <div className="ct-short-answers">
                      {(q.expectedAnswers || []).map((ans, aIdx) => (
                        <div className="ct-answer-row" key={aIdx}>
                          <input
                            className="ct-input"
                            value={ans}
                            onChange={e =>
                              change(d => {
                                d.questions[i].expectedAnswers[aIdx] =
                                  e.target.value;
                              })
                            }
                            placeholder="Expected answer"
                          />

                          {(q.expectedAnswers || []).length > 1 && (
                            <button
                              type="button"
                              className="ct-option-remove"
                              onClick={() =>
                                change(d => {
                                  d.questions[i].expectedAnswers.splice(
                                    aIdx,
                                    1
                                  );
                                })
                              }
                            >
                              <Trash2 size={13} aria-hidden="true" />
                            </button>
                          )}
                        </div>
                      ))}

                      <button
                        type="button"
                        className="ct-add-option"
                        onClick={() =>
                          change(d => {
                            d.questions[i].expectedAnswers.push("");
                          })
                        }
                      >
                        <Plus size={14} aria-hidden="true" />
                        Add answer
                      </button>
                    </div>

                    <Field
                      id={`ctQMarking${i}`}
                      label="Marking guide"
                    >
                      <textarea
                        id={`ctQMarking${i}`}
                        className="ct-input"
                        rows={2}
                        value={q.markingGuide || ""}
                        onChange={e =>
                          change(d => {
                            d.questions[i].markingGuide = e.target.value;
                          })
                        }
                        placeholder="Guidance for manual grading..."
                      />
                    </Field>
                  </>
                )}

                {/* QUESTION POINTS */}
                <div className="ct-question-footer">
                  <label htmlFor={`ctQPoints${i}`}>
                    Points for this question
                  </label>

                  <div className="ct-points-wrap">
                    <input
                      id={`ctQPoints${i}`}
                      className="ct-input ct-points-input"
                      type="number"
                      min="1"
                      value={q.points}
                      onChange={e =>
                        change(d => {
                          d.questions[i].points =
                            Number(e.target.value) || 1;
                        })
                      }
                      aria-invalid={!!pointsIssue}
                    />

                    <span>points</span>
                  </div>
                </div>

                {pointsIssue && (
                  <p className="ct-field-error">
                    <AlertCircle size={13} aria-hidden="true" />
                    {pointsIssue}
                  </p>
                )}

                {typeSpecificIssue.length > 0 && (
                  <p className="ct-field-error">
                    <AlertCircle size={13} aria-hidden="true" />
                    {typeSpecificIssue.join(" ")}
                  </p>
                )}
              </article>
            );
          })}
        </div>

        <button
          type="button"
          className="ct-add-question"
          onClick={() =>
            change(d => {
              d.questions.push(blankQuestion());
            })
          }
        >
          <Plus size={16} aria-hidden="true" />
          Add question
        </button>
      </Section>

      {/* SECTION 7: SAVE */}
      <Section
        id="ctSave"
        step={7}
        Icon={Save}
        title="Validation and Save Actions"
        description="Review any blockers, then save a draft or publish to your classes."
      >
        {problems.length ? (
          <div className="ct-validation error" role="status">
            <div className="ct-validation-head">
              <AlertCircle size={16} aria-hidden="true" />
              Complete these fields before saving:
            </div>

            <ul>
              {problems.map((problem, i) => (
                <li key={i}>{problem}</li>
              ))}
            </ul>
          </div>
        ) : (
          <div className="ct-validation ok" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            All required fields are complete.
          </div>
        )}

        {publishOnlyProblems.length > 0 && (
          <div className="ct-validation warning" role="status">
            <div className="ct-validation-head">
              <AlertCircle size={16} aria-hidden="true" />
              Publishing is disabled until this is fixed:
            </div>

            <ul>
              {publishOnlyProblems.map((problem, i) => (
                <li key={i}>{problem}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="ct-actions">
          <button
            type="button"
            className="ct-action-btn primary"
            disabled={problems.length > 0}
            onClick={() => save(false)}
          >
            <Save size={16} aria-hidden="true" />
            Save (draft only)
          </button>

          <button
            type="button"
            className="ct-action-btn success"
            disabled={publishOnlyProblems.length > 0}
            onClick={() => save(true)}
          >
            <Send size={16} aria-hidden="true" />
            Save &amp; publish
          </button>
        </div>

        <p className="ct-action-note" aria-live="polite">
          {problems.length
            ? `${problems.length} item${
                problems.length === 1 ? "" : "s"
              } must be fixed before a draft can be saved.`
            : publishOnlyProblems.length
              ? "The draft is ready. Select at least one class to enable publishing."
              : "Ready to save as a draft or publish to the selected classes."}
        </p>
      </Section>
    </div>
  );
}