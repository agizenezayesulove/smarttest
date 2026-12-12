import React, { useEffect, useRef, useState } from "react";
import { api, uploadApi, profilePictureUrl } from "./api";
import { ArrowLeft, Camera, CheckCircle2, KeyRound, Loader2, Mail, ShieldCheck, UserRound } from "lucide-react";

const NO_MESSAGE = { kind: "", text: "" };
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_PATTERN = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{8,}$/;

function resetTokenFromUrl() {
  if (typeof window === "undefined") return "";
  const token = new URLSearchParams(window.location.search).get("reset");
  return token && /^[A-Za-z0-9_-]{20,200}$/.test(token) ? token : "";
}

function clearResetUrl() {
  if (typeof window === "undefined") return;
  window.history.replaceState(null, "", window.location.pathname + window.location.hash);
}

function titleOf(mode) {
  if (mode === "signup") return "Signup form";
  if (mode === "forgot") return "Forgot password";
  if (mode === "reset") return "Set a new password";
  return "Login form";
}

export default function Auth({ onLogin, onToast, initialMode = "login", onHome }) {
  const [mode, setMode] = useState(() => {
    if (resetTokenFromUrl()) return "reset";
    if (initialMode === "signup") return "signup";
    if (initialMode === "forgot") return "forgot";
    return "login";
  });
  const [resetToken, setResetToken] = useState(resetTokenFromUrl);
  const [checkingToken, setCheckingToken] = useState(!!resetTokenFromUrl());
  const [tokenValid, setTokenValid] = useState(false);
  const tokenChecked = useRef("");

  const [register, setRegister] = useState(false);
  const [role, setRole] = useState("student");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [forgotEmail, setForgotEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [code, setCode] = useState("");
  const [className, setClassName] = useState("");
  const [school, setSchool] = useState("");
  const [classes, setClasses] = useState("");
  const [profileFile, setProfileFile] = useState(null);
  const [profilePicturePreview, setProfilePicturePreview] = useState("");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(NO_MESSAGE);
  const [validation, setValidation] = useState({});

  // Release the temporary browser preview URL when it changes or unmounts.
  useEffect(() => {
    if (!profilePicturePreview.startsWith("blob:")) return undefined;
    return () => URL.revokeObjectURL(profilePicturePreview);
  }, [profilePicturePreview]);

  useEffect(() => {
    if (mode !== "reset" || !resetToken || tokenChecked.current === resetToken) return;
    tokenChecked.current = resetToken;
    let alive = true;
    setCheckingToken(true);
    setTokenValid(false);
    setMessage(NO_MESSAGE);
    api(`/api/auth/reset/${encodeURIComponent(resetToken)}`)
      .then(() => {
        if (alive) {
          setTokenValid(true);
          setMessage({ kind: "ok", text: "Reset link verified. Choose a new password." });
        }
      })
      .catch((e) => {
        if (alive) setMessage({ kind: "err", text: e.message });
      })
      .finally(() => {
        if (alive) setCheckingToken(false);
      });
    return () => { alive = false; };
  }, [mode, resetToken]);

  function showMode(next) {
    if (resetToken) {
      clearResetUrl();
      setResetToken("");
      tokenChecked.current = "";
    }
    setMode(next);
    setRegister(next === "signup");
    setMessage(NO_MESSAGE);
    setValidation({});
    setCheckingToken(false);
    setTokenValid(false);
  }

  function handleProfilePictureChange(e) {
    const file = e.target.files[0];
    if (!file) return;
    if (!/^image\/(?:jpeg|png|webp)$/.test(file.type)) {
      setMessage({ kind: "err", text: "Only JPG, PNG and WebP images are supported." });
      e.target.value = "";
      return;
    }
    const maxSize = 5 * 1024 * 1024; // 5MB
    if (file.size > maxSize) {
      setMessage({ kind: "err", text: "Profile picture must be under 5MB." });
      e.target.value = "";
      return;
    }

    // Keep the file locally. It is uploaded after the account is created,
    // because the upload endpoint requires an authenticated session.
    setProfileFile(file);
    setProfilePicturePreview(URL.createObjectURL(file));
    setMessage(NO_MESSAGE);
    e.target.value = "";
  }

  function clearProfilePicture() {
    setProfileFile(null);
    setProfilePicturePreview("");
  }

  function fieldError(field) {
    if (!validation[field]) return null;
    return <p className="auth-field-error" role="alert">{validation[field]}</p>;
  }

  function validate() {
    const errors = {};
    if (mode === "login" || mode === "signup" || mode === "forgot") {
      const value = mode === "forgot" ? forgotEmail : email;
      if (!EMAIL_PATTERN.test(String(value || "").trim())) errors.email = "Enter a valid email address.";
    }
    if (mode === "login" && !String(password || "")) errors.password = "Enter your password.";
    if (mode === "signup") {
      if (!String(name || "").trim()) errors.name = "Enter your full name.";
      if (String(password || "").length < 4) errors.password = "Password must be at least 4 characters.";
      if (!String(school || "").trim()) errors.school = "School is required.";
      if (role === "teacher" && !classes.split(/[;,]/).map(v => v.trim()).filter(Boolean).length) {
        errors.classes = "Enter at least one class you teach.";
      }
      if (role === "student" && !String(className || "").trim()) errors.className = "Class is required.";
    }
    if (mode === "reset") {
      if (!PASSWORD_PATTERN.test(String(newPassword || ""))) {
        errors.newPassword = "Use at least 8 characters with an uppercase letter, a lowercase letter and a number.";
      }
      if (newPassword !== confirmPassword) errors.confirmPassword = "Passwords do not match.";
    }
    setValidation(errors);
    return Object.keys(errors).length === 0;
  }

  async function submit(event) {
    event.preventDefault();
    if (!validate()) return;
    setBusy(true);
    setMessage(NO_MESSAGE);
    try {
      if (mode === "login") {
        const data = await api("/api/auth/login", "POST", {
          email: email.trim().toLowerCase(),
          password: password
        });
        onLogin(data.user, data.message);
        return;
      }
      if (mode === "signup") {
        const body = role === "teacher"
          ? {
              email: email.trim().toLowerCase(),
              password: password,
              role: role,
              name: name.trim(),
              school: school.trim(),
              classes: classes.split(/[;,]/).map(v => v.trim()).filter(Boolean)
            }
          : {
              email: email.trim().toLowerCase(),
              password: password,
              role: role,
              name: name.trim(),
              code: code,
              school: school.trim(),
              className: className
            };
        const data = await api("/api/auth/register", "POST", body);
        let signedInUser = data.user;
        let photoFailed = false;

        // The account now exists and the session cookie is set, so the photo
        // can be uploaded and attached permanently to this user.
        if (profileFile) {
          setUploadingPhoto(true);
          try {
            const uploaded = await uploadApi(
              "/api/auth/upload-profile-picture",
              profileFile
            );
            if (uploaded?.user) {
              signedInUser = uploaded.user;
            } else if (uploaded?.profileImage || uploaded?.profilePicture) {
              const url = uploaded.profileImage || uploaded.profilePicture;
              signedInUser = {
                ...signedInUser,
                profilePicture: url,
                profileImage: url
              };
            }
          } catch (uploadError) {
            photoFailed = true;
            console.error("Profile upload error:", uploadError.message);
          } finally {
            setUploadingPhoto(false);
          }
        }

        onLogin(
          signedInUser,
          photoFailed
            ? "Account created, but the profile picture could not be uploaded."
            : data.message
        );
        return;
      }
      if (mode === "forgot") {
        const data = await api("/api/auth/forgot-password", "POST", { email: forgotEmail.trim() });
        setEmail(forgotEmail.trim().toLowerCase());
        setMessage({ kind: "ok", text: data.message });
        return;
      }
      if (mode === "reset") {
        const data = await api(`/api/auth/reset/${encodeURIComponent(resetToken)}`, "POST", {
          password: newPassword,
          confirmPassword: confirmPassword
        });
        clearResetUrl();
        setTokenValid(false);
        setNewPassword("");
        setConfirmPassword("");
        setEmail(email.trim().toLowerCase());
        setMessage({ kind: "ok", text: data.message });
      }
    } catch (e) {
      setMessage({ kind: "err", text: e.message });
      if (mode === "login" || mode === "signup") onToast(e.message, "err");
    } finally {
      setBusy(false);
    }
  }

  const authTab = mode === "login" || mode === "signup";
  const forgotSent = mode === "forgot" && message.kind === "ok";
  const resetDone = mode === "reset" && message.kind === "ok" && !tokenValid;

  return (
    <div className="auth-wrap">
      {onHome && (
        <button type="button" className="auth-home" onClick={onHome}>
          <ArrowLeft size={15} aria-hidden="true" /> Back to home
        </button>
      )}

      <div className="auth-layout">
        <div className="auth-brand">
          <span className="auth-brand-badge"><ShieldCheck size={14} aria-hidden="true" /> HD SCORES · Secure exams</span>
          <h1>HD SCORES</h1>
          <p className="sub">
            Teachers create tests · Students take them on a computer, touch screen or phone ·
            The system grades automatically and shows scores and rankings
          </p>
        </div>

        <div className="auth-card">
          <div className="auth-heading">
            <span className="auth-heading-icon" aria-hidden="true">
              {mode === "forgot" ? <Mail size={18} /> : <KeyRound size={18} />}
            </span>
            <h2>{titleOf(mode)}</h2>
          </div>

          {!authTab && (
            <button type="button" className="auth-back" onClick={() => showMode("login")}>
              <ArrowLeft size={15} aria-hidden="true" /> Back to log in
            </button>
          )}

          {authTab && (
            <div className="tabs">
              <button type="button" className={mode === "login" ? "active" : ""} onClick={() => showMode("login")}>Log in</button>
              <button type="button" className={mode === "signup" ? "active" : ""} onClick={() => showMode("signup")}>Sign up</button>
            </div>
          )}

          {message.text && !forgotSent && !resetDone && (
            <p className={`auth-message ${message.kind}`} role="status">
              {message.kind === "ok" ? <CheckCircle2 size={15} aria-hidden="true" /> : <ShieldCheck size={15} aria-hidden="true" />}
              <span>{message.text}</span>
            </p>
          )}

          {forgotSent ? (
            <div className="auth-success">
              <span className="auth-success-icon"><Mail size={22} aria-hidden="true" /></span>
              <h3>Check your inbox</h3>
              <p>
                If that email is registered, a reset link is on its way. The link works for 30 minutes
                and can be used once.
              </p>
              <p className="auth-hint">If it does not arrive, check your spam folder or contact your administrator.</p>
              <button type="button" className="btn secondary auth-return" onClick={() => showMode("login")}>
                <ArrowLeft size={15} aria-hidden="true" /> Back to log in
              </button>
            </div>
          ) : resetDone ? (
            <div className="auth-success">
              <span className="auth-success-icon"><CheckCircle2 size={22} aria-hidden="true" /></span>
              <h3>Password updated</h3>
              <p>{message.text}</p>
              <button type="button" className="btn primary auth-return" onClick={() => showMode("login")}>
                Go to log in
              </button>
            </div>
          ) : mode === "reset" && checkingToken ? (
            <div className="auth-checking"><Loader2 size={18} className="auth-spin" aria-hidden="true" /> Verifying your reset link...</div>
          ) : mode === "reset" && !tokenValid ? (
            <div className="auth-success">
              <span className="auth-success-icon bad"><ShieldCheck size={22} aria-hidden="true" /></span>
              <h3>Reset link unavailable</h3>
              <p>{message.text || "This reset link is invalid."}</p>
              <button type="button" className="btn primary auth-return" onClick={() => showMode("forgot")}>
                Request a new link
              </button>
            </div>
          ) : (
            <form onSubmit={submit} autoComplete="off" noValidate>
              {mode === "signup" && (
                <>
                  <label>Role</label>
                  <select value={role} onChange={(e) => setRole(e.target.value)}>
                    <option value="student">Student</option>
                    <option value="teacher">Teacher</option>
                  </select>
                  <label>Full name</label>
                  <input name="exam-full-name" autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} required placeholder="Your full name" />
                  {fieldError("name")}
                </>
              )}

              {mode === "forgot" ? (
                <>
                  <p className="auth-intro">Enter the email you registered with HD SCORES. We will send a one-time reset link.</p>
                  <label>Registered email</label>
                  <input
                    type="email"
                    name="exam-forgot-email"
                    autoComplete="off"
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    required
                    placeholder="name@school.edu"
                  />
                  {fieldError("email")}
                </>
              ) : mode === "reset" ? (
                <>
                  <p className="auth-intro">Create a strong password for your HD SCORES account.</p>
                  <label>New password</label>
                  <input
                    type="password"
                    name="exam-reset-password"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                  />
                  <p className="auth-hint">At least 8 characters, with an uppercase letter, a lowercase letter and a number.</p>
                  {fieldError("newPassword")}
                  <label>Confirm password</label>
                  <input
                    type="password"
                    name="exam-reset-confirm"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    required
                    placeholder="••••••••"
                  />
                  {fieldError("confirmPassword")}
                </>
              ) : (
                <>
                  <label>Email</label>
                  <input
                    type="email"
                    name="exam-login-email"
                    autoComplete="off"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    placeholder="name@school.edu"
                  />
                  {fieldError("email")}
                  <label>Password</label>
                  <input
                    type="password"
                    name="exam-login-password"
                    autoComplete="new-password"
                    data-lpignore="true"
                    data-1p-ignore="true"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    placeholder="••••••"
                  />
                  {fieldError("password")}
                </>
              )}

              {mode === "signup" && role === "student" && (
                <>
                  <div className="row three">
                    <div><label>Student code</label><input name="exam-student-code" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} placeholder="S001" /></div>
                    <div>
                      <label>Class you are in</label>
                      <input name="exam-class" autoComplete="off" value={className} onChange={(e) => setClassName(e.target.value)} placeholder="L5SOD" required />
                      {fieldError("className")}
                    </div>
                    <div>
                      <label>Your school</label>
                      <input name="exam-school" autoComplete="off" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="School A" required />
                      {fieldError("school")}
                    </div>
                  </div>
                  <div className="profile-pic-field">
                    <span className="profile-pic-label">
                      Profile picture <em>optional</em>
                    </span>
                    <div className="profile-pic-uploader">
                      <span className={`profile-pic-preview${profilePicturePreview ? " has-image" : ""}`}>
                        {profilePicturePreview ? (
                          <img src={profilePictureUrl(profilePicturePreview)} alt="Selected profile picture preview" />
                        ) : (
                          <UserRound size={30} aria-hidden="true" />
                        )}
                      </span>
                      <div className="profile-pic-copy">
                        <strong>{profilePicturePreview ? "Photo ready" : "Add a profile photo"}</strong>
                        <p>{profilePicturePreview ? "You can change or remove it before signing up." : "JPG, PNG or WebP · up to 5 MB"}</p>
                        <div className="profile-pic-actions">
                          <input
                            id="authProfilePicture"
                            className="profile-pic-input"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleProfilePictureChange}
                            disabled={uploadingPhoto}
                          />
                          <label className="profile-pic-btn" htmlFor="authProfilePicture">
                            <Camera size={15} aria-hidden="true" />
                            {profilePicturePreview ? "Change photo" : "Choose photo"}
                          </label>
                          {uploadingPhoto && (
                            <span className="profile-pic-status" role="status">
                              <Loader2 className="auth-spin" size={14} aria-hidden="true" /> Uploading…
                            </span>
                          )}
                          {profilePicturePreview && !uploadingPhoto && (
                            <button
                              type="button"
                              className="profile-pic-remove"
                              onClick={clearProfilePicture}
                            >
                              Remove
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                <p className="sub" style={{ margin: "8px 0 0", fontSize: 12 }}>
                  A code may be reused in another class or school, but not by two students in the same class.
                </p>
                </>
              )}

              {mode === "signup" && role === "teacher" && (
                <>
                  <div className="row">
                    <div>
                      <label>Your school</label>
                      <input name="exam-teacher-school" autoComplete="off" value={school} onChange={(e) => setSchool(e.target.value)} placeholder="School A" required />
                      {fieldError("school")}
                    </div>
                  </div>
                  <label>Classes you teach</label>
                  <input name="exam-teacher-classes" autoComplete="off" value={classes} onChange={(e) => setClasses(e.target.value)} placeholder="L5SOD, Senior 3, 3A" required />
                  {fieldError("classes")}
                  <p className="sub" style={{ margin: "8px 0 0", fontSize: 12 }}>
                    Separate classes with commas. Your leaderboard shows only students of this school in these classes.
                  </p>
                </>
              )}

              {mode === "login" && (
                <div className="auth-link-row">
                  <button type="button" className="auth-link" onClick={() => { setForgotEmail(email); showMode("forgot"); }}>
                    Forgot password?
                  </button>
                </div>
              )}

              <div className="form-actions">
                <button className="btn primary" type="submit" disabled={busy}>
                  {busy && <Loader2 size={15} className="auth-spin" aria-hidden="true" />}
                  {busy
                    ? "Please wait..."
                    : mode === "login"
                      ? "Log in"
                      : mode === "signup"
                        ? "Sign up"
                        : mode === "forgot"
                          ? "Send reset link"
                          : "Reset password"}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
