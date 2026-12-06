import React, { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  Bell,
  BookOpen,
  ChevronDown,
  GraduationCap,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PlusCircle,
  ShieldCheck,
  Star,
  Sun,
  User,
  UserRound,
  X
} from "lucide-react";
import Footer from "./Footer";
import { useTheme } from "./themeContext";
import { profilePictureUrl } from "./api";

function initials(name) {
  const parts = String(name || "").trim().split(/\s+/).filter(Boolean).slice(0, 2);
  return parts.map(part => part[0]).join("").toUpperCase() || "?";
}

export default function Shell({ me, tab, onTab, onLogout, children }) {
  const teacher = me.role === "teacher";
  const { theme, setTheme } = useTheme();
  const [navOpen, setNavOpen] = useState(false);
  const [noticeOpen, setNoticeOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const headerRef = useRef(null);

  useEffect(() => {
    function closeOnOutside(event) {
      if (headerRef.current && !headerRef.current.contains(event.target)) {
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
  }, [tab]);

  function choose(next) {
    setNavOpen(false);
    setNoticeOpen(false);
    setProfileOpen(false);
    onTab(next);
  }

  function signOut() {
    setNavOpen(false);
    setNoticeOpen(false);
    setProfileOpen(false);
    onLogout();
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

  const navItems = [
    {
      key: "tests",
      label: teacher ? "My tests" : "Available Tests",
      Icon: teacher ? LayoutDashboard : BookOpen
    },
    teacher
      ? { key: "create", label: "Create test", Icon: PlusCircle }
      : { key: "scores", label: "My Scores", Icon: GraduationCap },
    ...(teacher
      ? [
          { key: "monitoring", label: "Monitoring", Icon: ShieldCheck },
          { key: "profile", label: "My school & classes", Icon: UserRound }
        ]
      : [])
  ];

  return (
    <>
      <header className="topbar" ref={headerRef}>
        <div className="topbar-inner">
          <div className="brand" aria-label="HD SCORES">
            <span className="brand-mark" aria-hidden="true"><BookOpen size={20} /></span>
            <span className="brand-copy">
              <strong>HD SCORES</strong>
              <small>{teacher ? "Teacher workspace" : "Student workspace"}</small>
            </span>
          </div>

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

          <div className="topbar-actions">
            <button
              type="button"
              className="theme-toggle-btn"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              aria-pressed={theme === "dark"}
              title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
            >
              {theme === "dark" ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
            </button>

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
                <div className="header-menu notice-menu open" role="dialog" aria-label="Notifications">
                  <div className="menu-heading">Notifications</div>
                  <p className="menu-note">No unread alerts. System messages appear as a pop-up at the bottom-right.</p>
                </div>
              )}
            </div>

            <div className="header-popover profile-wrap">
              <button
                type="button"
                className="profile-trigger"
                aria-label={`${me.name || "User"} menu`}
                aria-expanded={profileOpen}
                aria-haspopup="menu"
                onClick={toggleProfile}
              >
                <span className={`avatar${me.profilePicture ? " has-image" : ""}`} aria-hidden="true">
                  {me.profilePicture ? (
                    <img className="avatar-img" src={profilePictureUrl(me.profilePicture)} alt="" />
                  ) : initials(me.name)}
                </span>
                <span className="profile-meta">
                  <strong>{me.name || "User"}</strong>
                  <small>{teacher ? "Teacher" : "Student"}</small>
                </span>
                <ChevronDown className="profile-chevron" size={15} aria-hidden="true" />
              </button>
              {profileOpen && (
                <div className="header-menu profile-menu open" role="menu" aria-label="User menu">
                  <div className="menu-head">
                    <span className={`avatar large${me.profilePicture ? " has-image" : ""}`} aria-hidden="true">
                      {me.profilePicture ? (
                        <img className="avatar-img" src={profilePictureUrl(me.profilePicture)} alt="" />
                      ) : initials(me.name)}
                    </span>
                    <div>
                      <strong>{me.name || "User"}</strong>
                      {me.email ? <small>{me.email}</small> : null}
                    </div>
                  </div>
                  <span className="header-role menu-role">{teacher ? "Teacher" : "Student"}</span>
                  <div className="menu-divider" />
                  <button type="button" className="menu-action danger" role="menuitem" onClick={signOut}>
                    <LogOut size={16} aria-hidden="true" /> Log out
                  </button>
                </div>
              )}
            </div>

            <button
              type="button"
              className="menu-toggle"
              aria-label={navOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={navOpen}
              aria-controls="mainTabs"
              onClick={() => {
                setNavOpen(open => !open);
                setNoticeOpen(false);
                setProfileOpen(false);
              }}
            >
              {navOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
            </button>
          </div>
        </div>
      </header>

      <main className="container">
        {children}
      </main>
      <Footer me={me} onTab={choose} onLogout={signOut} />
    </>
  );
}
