import React, { createContext, useContext, useState, useEffect, useCallback } from "react";

const ThemeContext = createContext(null);

export function ThemeProvider({ children }) {
  const [theme, setThemeState] = useState(() => {
    // Read from localStorage first, then default to light
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("hd_scores_theme");
      if (saved) return saved;
      return "light";
    }
    return "light";
  });

  const setTheme = useCallback((themeValue) => {
    setThemeState(themeValue);
    try {
      localStorage.setItem("hd_scores_theme", themeValue);
    } catch (e) {
      // localStorage may not be available
    }
  }, []);

  // Apply theme class to document element on mount and change
  useEffect(() => {
    if (typeof document === "undefined") return;
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark-mode");
      root.classList.remove("light-mode");
    } else {
      root.classList.add("light-mode");
      root.classList.remove("dark-mode");
    }
  }, [theme]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }
  return ctx;
}

export default ThemeContext;