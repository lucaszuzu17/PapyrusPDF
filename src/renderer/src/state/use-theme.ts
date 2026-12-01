import { useCallback, useEffect, useState } from "react";
import type { ThemePref } from "../state.tsx";
import { store, stored, THEME_KEY } from "./storage.ts";

/** The light or dark theme: the system's, or the one the person chose. */
export function useTheme() {
  const [theme, setThemeRaw] = useState<ThemePref>(() => {
    const v = stored(THEME_KEY);
    return v === "light" || v === "dark" ? v : "auto";
  });
  const [systemDark, setSystemDark] = useState<boolean>(() =>
    typeof window !== "undefined" && typeof window.matchMedia === "function"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false,
  );
  useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    setSystemDark(mq.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  const resolvedTheme: "light" | "dark" = theme === "auto" ? (systemDark ? "dark" : "light") : theme;
  const setTheme = useCallback((th: ThemePref) => {
    setThemeRaw(th);
    store(THEME_KEY, th);
  }, []);
  const toggleTheme = useCallback(() => {
    setTheme(resolvedTheme === "dark" ? "light" : "dark");
  }, [resolvedTheme, setTheme]);
  useEffect(() => {
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  return { theme, resolvedTheme, setTheme, toggleTheme };
}
