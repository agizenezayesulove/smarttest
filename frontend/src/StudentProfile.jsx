
import React, { useEffect, useRef, useState } from "react";
import { api, uploadApi, profilePictureUrl } from "./api";
import {
  Camera,
  CheckCircle2,
  Loader2,
  School,
  ShieldCheck,
  UserRound,
  BookOpen,
  X
} from "lucide-react";

export default function StudentProfile({ me, onSaved, onToast }) {
  const [profilePicture, setProfilePicture] = useState(
    me?.profileImage || me?.profilePicture || ""
  );

  const [profilePicturePreview, setProfilePicturePreview] = useState(
    me?.profileImage || me?.profilePicture || ""
  );

  const [localPreview, setLocalPreview] = useState("");
  const [imageFailed, setImageFailed] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const fileInputRef = useRef(null);

  // Release temporary image URLs.
  useEffect(() => {
    return () => {
      if (localPreview) {
        URL.revokeObjectURL(localPreview);
      }
    };
  }, [localPreview]);

  // Update profile when logged-in student changes.
  useEffect(() => {
    setProfilePicture(me?.profileImage || me?.profilePicture || "");
    setProfilePicturePreview(me?.profileImage || me?.profilePicture || "");
    setImageFailed(false);
  }, [me]);

  // Get server image URL safely.
  const serverImageUrl = (() => {
    if (!profilePicturePreview) return "";

    try {
      return profilePictureUrl(profilePicturePreview) || "";
    } catch (error) {
      console.error("Profile image URL error:", error);
      return "";
    }
  })();

  const displayedImage =
    imageFailed && localPreview
      ? localPreview
      : serverImageUrl || localPreview;

  async function handleProfilePictureChange(event) {
    const file = event.target.files?.[0];

    if (!file) return;

    if (!file.type.startsWith("image/")) {
      onToast?.("Please select a valid image file.", "err");
      event.target.value = "";
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp"
    ];

    if (!allowedTypes.includes(file.type)) {
      onToast?.("Only JPG, PNG and WebP images are supported.", "err");
      event.target.value = "";
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      onToast?.("Profile picture must be under 5MB.", "err");
      event.target.value = "";
      return;
    }

    try {
      const temporaryUrl = URL.createObjectURL(file);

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

      setProfilePicture(savedUrl);
      setProfilePicturePreview(savedUrl);
      setImageFailed(false);

      // The server has already stored this URL on the student's account, so
      // update the logged-in user in the parent application too.
      if (data?.user) {
        onSaved?.(data.user);
      } else if (me) {
        onSaved?.({
          ...me,
          profilePicture: savedUrl,
          profileImage: savedUrl
        });
      }

      onToast?.("Profile picture uploaded successfully.");
    } catch (error) {
      console.error("Student profile upload error:", error);

      onToast?.(
        error.message || "Failed to upload profile picture.",
        "err"
      );
    } finally {
      setUploadingPhoto(false);
      event.target.value = "";
    }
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

      // The server cleared the URL on the student's account.
      if (data?.user) {
        onSaved?.(data.user);
      } else if (me) {
        onSaved?.({
          ...me,
          profilePicture: "",
          profileImage: ""
        });
      }

      onToast?.(data?.message || "Profile picture removed.");
    } catch (error) {
      console.error("Student profile remove error:", error);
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

  return (
    <section className="card sp-page" aria-labelledby="spTitle">

      <header className="sp-hero">
        <div className="sp-hero-copy">

          <span className="sp-eyebrow">
            <UserRound size={13} aria-hidden="true" />
            Student account
          </span>

          <h2 id="spTitle">My Profile</h2>

          <p>
            View your student information and manage your profile picture.
          </p>

        </div>

        <div className="sp-identity">

          <span className="sp-identity-icon">
            <BookOpen size={18} aria-hidden="true" />
          </span>

          <div>
            <strong>{me?.name || "Student account"}</strong>
            <span>{me?.email || "Signed in"}</span>
          </div>

        </div>
      </header>

      <div className="sp-grid">

        {/* PROFILE PICTURE */}
        <section className="sp-panel">

          <div className="sp-panel-head">

            <span className="sp-panel-icon">
              <Camera size={17} aria-hidden="true" />
            </span>

            <div>
              <h3>Profile Picture</h3>
              <p>Choose a photo to personalize your student account.</p>
            </div>

          </div>

          <div className="sp-picture-area">

            <span
              className={`sp-profile-preview ${
                displayedImage ? "has-image" : ""
              }`}
            >
              {displayedImage ? (
                <img
                  src={displayedImage}
                  alt="Student profile picture"
                  onError={() => {
                    if (!imageFailed && localPreview) {
                      setImageFailed(true);
                    }
                  }}
                />
              ) : (
                <UserRound size={42} aria-hidden="true" />
              )}
            </span>

            <div className="sp-picture-copy">

              <strong>
                {profilePicturePreview || localPreview
                  ? "Your profile photo"
                  : "No profile photo"}
              </strong>

              <p>
                {uploadingPhoto
                  ? "Uploading your picture..."
                  : "JPG, PNG or WebP · Maximum 5 MB"}
              </p>

              <div className="sp-picture-actions">

                <input
                  ref={fileInputRef}
                  id="spProfilePicture"
                  type="file"
                  className="sp-file-input"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleProfilePictureChange}
                  disabled={uploadingPhoto}
                />

                <label
                  htmlFor="spProfilePicture"
                  className="sp-upload-btn"
                >
                  <Camera size={15} aria-hidden="true" />
                  {profilePicturePreview || localPreview
                    ? "Change photo"
                    : "Choose photo"}
                </label>

                {uploadingPhoto && (
                  <span className="sp-upload-status">
                    <Loader2 size={14} className="auth-spin" />
                    Uploading...
                  </span>
                )}

                {(profilePicturePreview || localPreview) &&
                  !uploadingPhoto && (
                    <button
                      type="button"
                      className="sp-remove-btn"
                      onClick={removeProfilePicture}
                    >
                      <X size={14} />
                      Remove
                    </button>
                  )}

              </div>

            </div>

          </div>

        </section>

        {/* STUDENT INFORMATION */}
        <section className="sp-panel">

          <div className="sp-panel-head">

            <span className="sp-panel-icon">
              <School size={17} aria-hidden="true" />
            </span>

            <div>
              <h3>Student Information</h3>
              <p>Your registered school and class information.</p>
            </div>

          </div>

          <div className="sp-info-list">

            <div className="sp-info-item">
              <span>Name</span>
              <strong>{me?.name || "Not provided"}</strong>
            </div>

            <div className="sp-info-item">
              <span>Email Address</span>
              <strong>{me?.email || "Not provided"}</strong>
            </div>

            <div className="sp-info-item">
              <span>School</span>
              <strong>{me?.school || "Not provided"}</strong>
            </div>

            <div className="sp-info-item">
              <span>Class</span>
              <strong>
                {Array.isArray(me?.classes)
                  ? me.classes.join(", ") || "Not provided"
                  : me?.className || me?.class || "Not provided"}
              </strong>
            </div>

          </div>

        </section>

      </div>

      <div className="sp-notice">
        <ShieldCheck size={16} aria-hidden="true" />

        <p>
          Your profile picture is uploaded to your HD SCORES account
          and can be displayed across the student dashboard.
        </p>
      </div>

      <footer className="sp-footer">
        <div>
          <CheckCircle2 size={15} aria-hidden="true" />
          <span>Your student account information.</span>
        </div>

        {uploadingPhoto && (
          <span className="sp-saving">
            <Loader2 size={14} className="auth-spin" />
            Uploading photo...
          </span>
        )}
      </footer>

    </section>
  );
}
