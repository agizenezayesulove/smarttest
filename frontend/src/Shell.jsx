
import React, { useEffect, useRef, useState } from "react";
import {
  Bell,
  BookOpen,
  Camera,
  ChevronDown,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  ShieldCheck,
  Sun,
  Trophy,
  UserRound,
  X
} from "lucide-react";

import Footer from "./Footer";
import { useTheme } from "./themeContext";
import { profilePictureUrl } from "./api";

function initials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2);

  return parts.map(part => part[0]).join("").toUpperCase() || "?";
}

export default function Shell({
  me,
  tab,
  onTab,
  onLogout,
  children
}) {
  const teacher = me?.role === "teacher";
  const { theme, setTheme } = useTheme();

  const [navOpen, setNavOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);

  const headerRef = useRef(null);

  const photoUrl = profilePictureUrl(me?.profileImage || me?.profilePicture);
  const hasPhoto = Boolean(photoUrl) && !imageFailed;

  useEffect(() => {
    function closeOnOutside(event) {
      if (
        headerRef.current &&
        !headerRef.current.contains(event.target)
      ) {
        setNavOpen(false);
        setNoticeOpen(false);
        setProfileOpen(false);
      }
    }

    function closeOnEscape(event) {
      if (event.key === "Escape") {
        setNavOpen(false);
        setNoticeOpen(false);
        setProfileOpen(false);
        setPhotoOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeOnOutside);
    document.addEventListener("keydown", closeOnEscape);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  useEffect(() => {
    setNavOpen(false);
    setNoticeOpen(false);
    setProfileOpen(false);
    setPhotoOpen(false);
  }, [tab]);

  useEffect(() => {
    setImageFailed(false);
  }, [me?.profileImage, me?.profilePicture]);

  function closeMenus() {
    setNavOpen(false);
    setNoticeOpen(false);
    setProfileOpen(false);
  }

  function choose(next) {
    closeMenus();
    setPhotoOpen(false);
    onTab?.(next);
  }

  function signOut() {
    closeMenus();
    setPhotoOpen(false);
    onLogout?.();
  }

  function toggleNotice() {
    setNoticeOpen(open => !open);
    setProfileOpen(false);
    setNavOpen(false);
  }

  function toggleProfile() {
    setProfileOpen(open => !open);
    setNoticeOpen(false);
    setNavOpen(false);
  }

  function editProfile() {
    choose("profile");
  }

  // Teacher and student navigation.
  const navItems = [
    {
      key: "tests",
      label: teacher ? "My tests" : "Available Tests",
      Icon: teacher ? LayoutDashboard : BookOpen
    },

    teacher
      ? {
          key: "create",
          label: "Create test",
          Icon: PlusCircle
        }
      : {
          key: "scores",
          label: "My Scores",
          Icon: GraduationCap
        },

    ...(teacher
      ? [
          {
            key: "monitoring",
            label: "Monitoring",
            Icon: ShieldCheck
          },
          {
            key: "results",
            label: "Leaderboard",
            Icon: Trophy
          },
          {
            key: "profile",
            label: "My school & classes",
            Icon: UserRound
          }
        ]
      : [
          {
            key: "profile",
            label: "My Profile",
            Icon: UserRound
          }
        ])
  ];

  return (
    <>
      <header className="topbar" ref={headerRef}>
        <div className="topbar-inner">

          {/* BRAND */}
          <div className="brand" aria-label="HD SCORES">
            <span className="brand-mark" aria-hidden="true">
              <BookOpen size={20} />
            </span>

            <span className="brand-copy">
              <strong>HD SCORES</strong>
              <small>
                {teacher
                  ? "Teacher workspace"
                  : "Student workspace"}
              </small>
            </span>
          </div>

          {/* MAIN NAVIGATION */}
          <nav
            className={`tabs topnav${navOpen ? " open" : ""}`}
            id="mainTabs"
            aria-label="Main navigation"
          >
            {navItems.map(item => {
              const active = tab === item.key;

              return (
                <button
                  type="button"
                  key={item.key}
                  className={active ? "active" : ""}
                  aria-current={active ? "page" : undefined}
                  onClick={() => choose(item.key)}
                >
                  <item.Icon size={16} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* HEADER ACTIONS */}
          <div className="topbar-actions">

            {/* DARK / LIGHT MODE */}
            <button
              type="button"
              className="theme-toggle-btn"
              aria-label={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              aria-pressed={theme === "dark"}
              title={
                theme === "dark"
                  ? "Switch to light mode"
                  : "Switch to dark mode"
              }
              onClick={() =>
                setTheme(theme === "dark" ? "light" : "dark")
              }
            >
              {theme === "dark" ? (
                <Sun size={18} aria-hidden="true" />
              ) : (
                <Moon size={18} aria-hidden="true" />
              )}
            </button>

            {/* NOTIFICATIONS */}
            <div className="header-popover notice-wrap">
              <button
                type="button"
                className="icon-btn"
                aria-label="Notifications"
                aria-expanded={noticeOpen}
                aria-haspopup="dialog"
                title="Notifications"
                onClick={toggleNotice}
              >
                <Bell size={18} aria-hidden="true" />
              </button>

              {noticeOpen && (
                <div
                  className="header-menu notice-menu open"
                  role="dialog"
                  aria-label="Notifications"
                >
                  <div className="menu-heading">
                    Notifications
                  </div>

                  <p className="menu-note">
                    No unread alerts. System messages appear as
                    a pop-up at the bottom-right.
                  </p>
                </div>
              )}
            </div>

            {/* USER PROFILE MENU */}
            <div className="header-popover profile-wrap">
              <button
                type="button"
                className="profile-trigger"
                aria-label={`${me?.name || "User"} menu`}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                onClick={toggleProfile}
              >
                <span
                  className={`avatar${hasPhoto ? " has-image" : ""}`}
                  aria-hidden="true"
                >
                  {hasPhoto ? (
                    <img
                      className="avatar-img"
                      src={photoUrl}
                      alt=""
                      onError={() => setImageFailed(true)}
                    />
                  ) : (
                    initials(me?.name)
                  )}
                </span>

                <span className="profile-meta">
                  <strong>{me?.name || "User"}</strong>
                  <small>
                    {teacher ? "Teacher" : "Student"}
                  </small>
                </span>

                <ChevronDown
                  className="profile-chevron"
                  size={15}
                  aria-hidden="true"
                />
              </button>

              {profileOpen && (
                <div
                  className="header-menu profile-menu open"
                  role="menu"
                  aria-label="User menu"
                >
                  <div className="menu-head">
                    <button
                      type="button"
                      className={`avatar large${hasPhoto ? " has-image" : ""}`}
                      aria-label="View profile picture"
                      title="View profile picture"
                      onClick={() => {
                        setProfileOpen(false);

                        if (hasPhoto) {
                          setPhotoOpen(true);
                        }
                      }}
                    >
                      {hasPhoto ? (
                        <img
                          className="avatar-img"
                          src={photoUrl}
                          alt=""
                          onError={() => setImageFailed(true)}
                        />
                      ) : (
                        initials(me?.name)
                      )}
                    </button>

                    <div>
                      <strong>{me?.name || "User"}</strong>
                      {me?.email ? (
                        <small>{me.email}</small>
                      ) : null}
                    </div>
                  </div>

                  <span className="header-role menu-role">
                    {teacher ? "Teacher" : "Student"}
                  </span>

                  <div className="menu-divider" />

                  {hasPhoto && (
                    <button
                      type="button"
                      className="menu-action"
                      role="menuitem"
                      onClick={() => {
                        setProfileOpen(false);
                        setPhotoOpen(true);
                      }}
                    >
                      <UserRound size={16} aria-hidden="true" />
                      View profile picture
                    </button>
                  )}

                  <button
                    type="button"
                    className="menu-action"
                    role="menuitem"
                    onClick={editProfile}
                  >
                    <Camera size={16} aria-hidden="true" />
                    Edit profile
                  </button>

                  <div className="menu-divider" />

                  <button
                    type="button"
                    className="menu-action danger"
                    role="menuitem"
                    onClick={signOut}
                  >
                    <LogOut size={16} aria-hidden="true" />
                    Log out
                  </button>
                </div>
              )}
            </div>

            {/* MOBILE NAVIGATION */}
            <button
              type="button"
              className="menu-toggle"
              aria-label={
                navOpen
                  ? "Close navigation"
                  : "Open navigation"
              }
              aria-expanded={navOpen}
              aria-controls="mainTabs"
              onClick={() => {
                setNavOpen(open => !open);
                setNoticeOpen(false);
                setProfileOpen(false);
              }}
            >
              {navOpen ? (
                <X size={20} aria-hidden="true" />
              ) : (
                <Menu size={20} aria-hidden="true" />
              )}
            </button>

          </div>
        </div>
      </header>

      {/* APPLICATION CONTENT */}
      <main className="container">
        {children}
      </main>

      {/* EXISTING FOOTER */}
      <Footer
        me={me}
        onTab={choose}
        onLogout={signOut}
      />

      {/* PROFILE PICTURE VIEWER */}
      {photoOpen && hasPhoto && (
        <div
          className="profile-photo-overlay"
          role="dialog"
          aria-modal="true"
          aria-label="Profile picture preview"
          onClick={() => setPhotoOpen(false)}
        >
          <button
            type="button"
            className="profile-photo-close"
            aria-label="Close profile picture"
            onClick={() => setPhotoOpen(false)}
          >
            <X size={22} />
          </button>

          <div
            className="profile-photo-viewer"
            onClick={event => event.stopPropagation()}
          >
            <img
              src={photoUrl}
              alt={`${me?.name || "User"} profile`}
              onError={() => {
                setImageFailed(true);
                setPhotoOpen(false);
              }}
            />

            <div className="profile-photo-caption">
              {me?.name || "User"} · {teacher ? "Teacher" : "Student"}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
