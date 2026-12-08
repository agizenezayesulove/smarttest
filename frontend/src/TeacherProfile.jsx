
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
  const [classes, setClasses] = useState(
    (me?.classes || []).join(", ")
  );

  const [profilePicture, setProfilePicture] = useState(
    me?.profileImage || me?.profilePicture || ""
  );

  const [profilePicturePreview, setProfilePicturePreview] = useState(
    me?.profileImage || me?.profilePicture || ""
  );

  const [localPreview, setLocalPreview] = useState("");
  const [imageFailed, setImageFailed] = useState(false);

  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);

  const [touched, setTouched] = useState({
    school: false,
    classes: false
  });

  const submitting = useRef(false);
  const fileInputRef = useRef(null);

  // Release temporary browser image URLs when they are replaced.
  useEffect(() => {
    return () => {
      if (localPreview) {
        URL.revokeObjectURL(localPreview);
      }
    };
  }, [localPreview]);

  // Initialize the form when a different teacher signs in.
  useEffect(() => {
    setSchool(me?.school || "");
    setClasses((me?.classes || []).join(", "));
    setTouched({ school: false, classes: false });
  }, [me?.id]);

  // Keep the avatar in sync when the saved image changes, without resetting
  // the school/class fields the teacher may still be editing.
  useEffect(() => {
    const nextImage = me?.profileImage || me?.profilePicture || "";
    setProfilePicture(nextImage);
    setProfilePicturePreview(nextImage);
    setImageFailed(false);
  }, [me?.profileImage, me?.profilePicture]);

  const classList = parseClasses(classes);
  const schoolMissing = !school.trim();
  const classesMissing = classList.length === 0;

  // Get the server image URL safely.
  const serverImageUrl = (() => {
    if (!profilePicturePreview) return "";

    try {
      return profilePictureUrl(profilePicturePreview) || "";
    } catch (error) {
      console.error("Profile image URL error:", error);
      return "";
    }
  })();

  // Use the local image if the server image cannot load.
  const displayedImage = imageFailed && localPreview
    ? localPreview
    : serverImageUrl || localPreview;

  function removeClass(index) {
    const remaining = classList.filter(
      (_, position) => position !== index
    );

    setClasses(remaining.join(", "));
    setTouched((current) => ({
      ...current,
      classes: true
    }));
  }

  async function removeProfilePicture() {
    if (uploadingPhoto) return;

    setUploadingPhoto(true);

    try {
      const data = await api("/api/auth/profile-picture", "DELETE");

      setProfilePicture("");
      setProfilePicturePreview("");
      setLocalPreview("");
      setImageFailed(false);

      // Keep unrelated profile fields (and unsaved edits) untouched.
      if (data?.user) {
        onSaved?.({
          profileImage: "",
          profilePicture: ""
        });
      }

      onToast?.(data?.message || "Profile picture removed.");
    } catch (error) {
      console.error("Profile picture remove error:", error);
      onToast?.(
        error.message || "Failed to remove profile picture.",
        "err"
      );
    } finally {
      setUploadingPhoto(false);

      if (fileInputRef.current) {
        fileInputRef.current.value = "";
      }
    }
  }

  async function save(event) {
    event.preventDefault();

    if (submitting.current) return;

    if (schoolMissing || classesMissing) {
      setTouched({
        school: true,
        classes: true
      });
      return;
    }

    submitting.current = true;
    setBusy(true);

    try {
      const data = await api("/api/auth/profile", "PUT", {
        school: school.trim(),
        classes: parseClasses(classes),
        profilePicture
      });

      if (data?.user) {
        onSaved?.(data.user);
      }

      onToast?.(data?.message || "Profile saved successfully.");
    } catch (error) {
      console.error("Profile save error:", error);

      onToast?.(
        error.message || "Failed to save profile.",
        "err"
      );
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }

  async function handleProfilePictureChange(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    // Validate image type.
    if (!file.type.startsWith("image/")) {
      onToast?.("Please select a valid image file.", "err");
      event.target.value = "";
      return;
    }

    // Validate image size.
    const maxSize = 5 * 1024 * 1024;

    if (file.size > maxSize) {
      onToast?.("Profile picture must be under 5MB.", "err");
      event.target.value = "";
      return;
    }

    // Display the selected image immediately.
    let temporaryUrl = "";

    try {
      temporaryUrl = URL.createObjectURL(file);

      setLocalPreview(temporaryUrl);
      setImageFailed(false);
      setUploadingPhoto(true);

      const data = await uploadApi(
        "/api/auth/upload-profile-picture",
        file
      );

      const savedUrl = data?.profileImage || data?.profilePicture;

      if (!savedUrl) {
        throw new Error(
          "The server did not return the profile picture URL."
        );
      }

      // Save the permanent URL returned by the server and update the
      // authenticated user so the header avatar changes immediately.
      setProfilePicture(savedUrl);
      setProfilePicturePreview(savedUrl);
      setImageFailed(false);

      // Update only the image fields in the authenticated user so unsaved
      // school/class edits in this form are not overwritten.
      onSaved?.({
        profileImage: savedUrl,
        profilePicture: savedUrl
      });

      onToast?.("Profile picture uploaded successfully.");
    } catch (error) {
      console.error("Profile upload error:", error);

      // Keep the local preview so the selected image remains visible.
      onToast?.(
        error.message || "Failed to upload profile picture.",
        "err"
      );
    } finally {
      setUploadingPhoto(false);

      // Allow selecting the same image again.
      event.target.value = "";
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

          <h2 id="tpTitle">
            School &amp; Classes Settings
          </h2>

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

      <form
        onSubmit={save}
        autoComplete="off"
        noValidate
        className="tp-form"
      >

        <div className="tp-grid">

          {/* SCHOOL INFORMATION */}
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
              School Name <span className="tp-required">*</span>
            </label>

            <input
              id="tpSchool"
              className={`tp-input ${
                touched.school && schoolMissing ? "invalid" : ""
              }`}
              value={school}
              onChange={(event) => setSchool(event.target.value)}
              onBlur={() =>
                setTouched((current) => ({
                  ...current,
                  school: true
                }))
              }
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

          {/* PROFILE PICTURE */}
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

                <span
                  className={`profile-pic-preview ${
                    displayedImage ? "has-image" : ""
                  }`}
                >

                  {displayedImage ? (
                    <img
                      src={displayedImage}
                      alt="Teacher profile picture"
                      onLoad={() => {
                        console.log("Profile picture displayed successfully.");
                      }}
                      onError={() => {
                        console.error(
                          "Could not load profile picture:",
                          displayedImage
                        );

                        if (!imageFailed && localPreview) {
                          setImageFailed(true);
                        }
                      }}
                    />
                  ) : (
                    <UserRound size={30} aria-hidden="true" />
                  )}

                </span>

                <div className="profile-pic-copy">

                  <strong>
                    {profilePicturePreview || localPreview
                      ? "Profile photo ready"
                      : "Add a profile photo"}
                  </strong>

                  <p>
                    {uploadingPhoto
                      ? "Uploading your profile picture..."
                      : profilePicturePreview || localPreview
                        ? "Change it any time."
                        : "JPG, PNG or WebP · up to 5 MB"}
                  </p>

                  <div className="profile-pic-actions">

                    <input
                      ref={fileInputRef}
                      id="tpProfilePicture"
                      className="profile-pic-input"
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleProfilePictureChange}
                      disabled={uploadingPhoto}
                    />

                    <label
                      className="profile-pic-btn"
                      htmlFor="tpProfilePicture"
                    >
                      <Camera size={15} aria-hidden="true" />

                      {profilePicturePreview || localPreview
                        ? "Change photo"
                        : "Choose photo"}
                    </label>

                    {uploadingPhoto && (
                      <span
                        className="profile-pic-status"
                        role="status"
                      >
                        <Loader2
                          className="auth-spin"
                          size={14}
                          aria-hidden="true"
                        />
                        Uploading…
                      </span>
                    )}

                    {(profilePicturePreview || localPreview) &&
                      !uploadingPhoto && (
                        <button
                          type="button"
                          className="profile-pic-remove"
                          onClick={removeProfilePicture}
                        >
                          Remove
                        </button>
                      )}

                  </div>

                </div>

              </div>

            </div>

          </section>

          {/* CLASSES MANAGEMENT */}
          <section className="tp-panel">

            <div className="tp-panel-head">

              <span className="tp-panel-icon">
                <Users size={17} aria-hidden="true" />
              </span>

              <div>
                <h3>Classes Management</h3>
                <p>
                  Add every class you teach. Separate names with commas or semicolons.
                </p>
              </div>

            </div>

            <label htmlFor="tpClasses" className="tp-label">
              Classes You Teach <span className="tp-required">*</span>
            </label>

            <input
              id="tpClasses"
              className={`tp-input ${
                touched.classes && classesMissing ? "invalid" : ""
              }`}
              value={classes}
              onChange={(event) => setClasses(event.target.value)}
              onBlur={() =>
                setTouched((current) => ({
                  ...current,
                  classes: true
                }))
              }
              placeholder="e.g. 3A, Senior 3; 4B"
              required
              aria-invalid={touched.classes && classesMissing}
              disabled={busy}
            />

            <div className="tp-class-line">
              <span className="tp-count">
                {classList.length} classes entered
              </span>

              <span>Use , or ; between class names</span>
            </div>

            {classList.length > 0 && (
              <div className="tp-tags" aria-label="Entered classes">

                {classList.map((item, index) => (
                  <span
                    className="tp-tag"
                    key={`${item}-${index}`}
                  >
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

          <button
            className="tp-save"
            type="submit"
            disabled={busy || uploadingPhoto}
          >

            {busy ? (
              <>
                <Loader2
                  size={15}
                  className="tp-spin"
                  aria-hidden="true"
                />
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
