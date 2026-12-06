
import React, { useEffect, useRef, useState } from "react";
import { api, uploadApi, profilePictureUrl } from "./api";
import {
  Camera,
  CheckCircle2,
  Loader2,
  Save,
  School,
  Settings2,
  ShieldCheck,
  UserRound,
  Users,
  X
} from "lucide-react";

function parseClasses(value) {
  return String(value || "")
    .split(/[;,]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function TeacherProfile({ me, onSaved, onToast }) {
  const [school, setSchool] = useState(me?.school || "");
  const [classes, setClasses] = useState((me?.classes || []).join(", "));
  const [profilePicture, setProfilePicture] = useState(me?.profilePicture || "");
  const [profilePicturePreview, setProfilePicturePreview] = useState(me?.profilePicture || "");
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [touched, setTouched] = useState({ school: false, classes: false });
  const submitting = useRef(false);

  useEffect(() => {
    setSchool(me?.school || "");
    setClasses((me?.classes || []).join(", "));
    setProfilePicture(me?.profilePicture || "");
    setProfilePicturePreview(me?.profilePicture || "");
    setTouched({ school: false, classes: false });
  }, [me]);

  const classList = parseClasses(classes);
  const schoolMissing = !school.trim();
  const classesMissing = classList.length === 0;

  function removeClass(index) {
    const remaining = classList.filter((_, position) => position !== index);
    setClasses(remaining.join(", "));
    setTouched((current) => ({ ...current, classes: true }));
  }

  async function save(event) {
    event.preventDefault();

    if (submitting.current) return;

    if (schoolMissing || classesMissing) {
      setTouched({ school: true, classes: true });
      return;
    }

    submitting.current = true;
    setBusy(true);

    try {
      const data = await api("/api/auth/profile", "PUT", {
        school,
        classes: parseClasses(classes),
        profilePicture
      });

      onSaved?.(data.user);
      onToast?.(data.message);
    } catch (e) {
      onToast?.(e.message || "Failed to save profile.", "err");
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function handleProfilePictureChange(e) {
    const file = e.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      onToast?.("Please select an image file.", "err");
      e.target.value = "";
      return;
    }

    const maxSize = 5 * 1024 * 1024;

    if (file.size > maxSize) {
      onToast?.("Profile picture must be under 5MB.", "err");
      e.target.value = "";
      return;
    }

    setUploadingPhoto(true);

    try {
      const data = await uploadApi("/api/auth/upload-profile-picture", file);

      setProfilePicture(data.profilePicture);
      setProfilePicturePreview(data.profilePicture);

      onToast?.("Profile picture uploaded successfully.");
    } catch (err) {
      console.error("Profile upload error:", err);
      onToast?.(err.message || "Failed to upload profile picture.", "err");
    } finally {
      setUploadingPhoto(false);
      e.target.value = "";
    }
  }

  return (
    <section className="card tp-page" aria-labelledby="tpTitle">
      <header className="tp-hero">
        <div className="tp-hero-copy">
          <span className="tp-eyebrow">
            <Settings2 size={13} aria-hidden="true" />
            Profile settings
          </span>

          <h2 id="tpTitle">School &amp; Classes Settings</h2>

          <p>
            These settings determine which classes can access your published tests.
            Students in your school who belong to these classes will see the tests you publish.
          </p>
        </div>

        <div className="tp-identity">
          <span className="tp-identity-icon">
            <School size={18} aria-hidden="true" />
          </span>

          <div>
            <strong>{me?.name || "Teacher account"}</strong>
            <span>{me?.email || "Signed in"}</span>
          </div>
        </div>
      </header>

      <form onSubmit={save} autoComplete="off" noValidate className="tp-form">
        <div className="tp-grid">
          <section className="tp-panel">
            <div className="tp-panel-head">
              <span className="tp-panel-icon">
                <School size={17} aria-hidden="true" />
              </span>

              <div>
                <h3>School Information</h3>
                <p>The school name saved on your teacher profile.</p>
              </div>
            </div>

            <label htmlFor="tpSchool" className="tp-label">
              School Name <span className="tp-required" aria-hidden="true">*</span>
            </label>

            <input
              id="tpSchool"
              className={`tp-input ${touched.school && schoolMissing ? "invalid" : ""}`}
              value={school}
              onChange={(event) => setSchool(event.target.value)}
              onBlur={() => setTouched((current) => ({ ...current, school: true }))}
              placeholder="e.g. L5SOD School"
              required
              aria-invalid={touched.school && schoolMissing}
              disabled={busy}
            />

            <p className="tp-help">
              Use the exact school name your students see when they sign in.
            </p>

            {touched.school && schoolMissing && (
              <p className="tp-error" role="alert">
                School name is required.
              </p>
            )}
          </section>

          <section className="tp-panel">
            <div className="tp-panel-head">
              <span className="tp-panel-icon">
                <UserRound size={17} aria-hidden="true" />
              </span>

              <div>
                <h3>Profile Picture</h3>
                <p>Upload a profile picture for your account.</p>
              </div>
            </div>

            <label htmlFor="tpProfilePicture" className="tp-label">
              Profile Picture
            </label>

            <div className="tp-profile-picture-input profile-pic-field">
              <div className="profile-pic-uploader">
                <span className={`profile-pic-preview${profilePicturePreview ? " has-image" : ""}`}>
                  {profilePicturePreview ? (
                    <img
                      src={profilePictureUrl(profilePicturePreview)}
                      alt="Selected profile picture preview"
                    />
                  ) : (
                    <UserRound size={30} aria-hidden="true" />
                  )}
                </span>

                <div className="profile-pic-copy">
                  <strong>
                    {profilePicturePreview ? "Profile photo ready" : "Add a profile photo"}
                  </strong>

                  <p>
                    {profilePicturePreview
                      ? "Change it any time, then save your profile."
                      : "JPG, PNG or WebP · up to 5 MB"}
                  </p>

                  <div className="profile-pic-actions">
                    <input
                      id="tpProfilePicture"
                      className="profile-pic-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleProfilePictureChange}
                      disabled={uploadingPhoto}
                    />

                    <label className="profile-pic-btn" htmlFor="tpProfilePicture">
                      <Camera size={15} aria-hidden="true" />
                      {profilePicturePreview ? "Change photo" : "Choose photo"}
                    </label>

                    {uploadingPhoto && (
                      <span className="profile-pic-status" role="status">
                        <Loader2 className="auth-spin" size={14} aria-hidden="true" />
                        Uploading…
                      </span>
                    )}

                    {profilePicturePreview && !uploadingPhoto && (
                      <button
                        type="button"
                        className="profile-pic-remove"
                        onClick={() => {
                          setProfilePicture("");
                          setProfilePicturePreview("");
                        }}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </section>

          <section className="tp-panel">
            <div className="tp-panel-head">
              <span className="tp-panel-icon">
                <Users size={17} aria-hidden="true" />
              </span>

              <div>
                <h3>Classes Management</h3>
                <p>Add every class you teach. Separate names with commas or semicolons.</p>
              </div>
            </div>

            <label htmlFor="tpClasses" className="tp-label">
              Classes You Teach <span className="tp-required" aria-hidden="true">*</span>
            </label>

            <input
              id="tpClasses"
              className={`tp-input ${touched.classes && classesMissing ? "invalid" : ""}`}
              value={classes}
              onChange={(event) => setClasses(event.target.value)}
              onBlur={() => setTouched((current) => ({ ...current, classes: true }))}
              placeholder="e.g. 3A, Senior 3; 4B"
              required
              aria-invalid={touched.classes && classesMissing}
              disabled={busy}
            />

            <div className="tp-class-line">
              <span className="tp-count">{classList.length} classes entered</span>
              <span>Use , or ; between class names</span>
            </div>

            {classList.length > 0 && (
              <div className="tp-tags" aria-label="Entered classes">
                {classList.map((item, index) => (
                  <span className="tp-tag" key={`${item}-${index}`}>
                    {item}

                    <button
                      type="button"
                      aria-label={`Remove ${item}`}
                      onClick={() => removeClass(index)}
                      disabled={busy}
                    >
                      <X size={12} aria-hidden="true" />
                    </button>
                  </span>
                ))}
              </div>
            )}

            {touched.classes && classesMissing && (
              <p className="tp-error" role="alert">
                Enter at least one class.
              </p>
            )}
          </section>
        </div>

        <div className="tp-notice">
          <ShieldCheck size={16} aria-hidden="true" />
          <p>
            No class is selected automatically. After saving, tick these classes when you publish a test.
          </p>
        </div>

        <footer className="tp-actions">
          <div className="tp-actions-copy">
            <CheckCircle2 size={15} aria-hidden="true" />
            <span>
              Both fields are required. Changes apply to newly published tests.
            </span>
          </div>

          <button className="tp-save" type="submit" disabled={busy || uploadingPhoto}>
            {busy ? (
              <>
                <Loader2 size={15} className="tp-spin" aria-hidden="true" />
                Saving...
              </>
            ) : (
              <>
                <Save size={15} aria-hidden="true" />
                Save Changes
              </>
            )}
          </button>
        </footer>
      </form>
    </section>
  );
}
