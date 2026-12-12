import React from "react";
import { Moon, Sun } from "lucide-react";
import { useTheme } from "./themeContext";

/**
 * Shared light/dark switch used by the public landing page and the app shell.
 * Keeps one source of truth for the accessible label and pressed state.
 */
export default function ThemeToggle({ className = "theme-toggle-btn" }) {
  const { theme, setTheme } = useTheme();
  const dark = theme === "dark";
  const label = dark ? "Switch to light mode" : "Switch to dark mode";

  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      aria-pressed={dark}
      title={label}
      onClick={() => setTheme(dark ? "light" : "dark")}
    >
      {dark ? <Sun size={18} aria-hidden="true" /> : <Moon size={18} aria-hidden="true" />}
    </button>
  );
}
