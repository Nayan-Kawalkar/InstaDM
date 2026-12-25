// Light, dark, or whatever the device uses. public/theme.js applies it before the first paint.
import { createContext, use, useEffect, useMemo, useState, type ReactNode } from "react";

export type Theme = "light" | "dark" | "system";
const KEY = "ds-theme";
const system = matchMedia("(prefers-color-scheme: dark)");
const saved = (): Theme => {
  const t = localStorage.getItem(KEY);
  return t === "light" || t === "dark" ? t : "system";
};

const Context = createContext<{ theme: Theme; resolved: "light" | "dark"; setTheme: (t: Theme) => void } | null>(null);
export function useTheme() {
  const t = use(Context);
  if (!t) throw new Error("useTheme must be used inside ThemeProvider");
  return t;
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setTheme] = useState(saved);
  const [deviceDark, setDeviceDark] = useState(system.matches);
  useEffect(() => {
    const on = () => setDeviceDark(system.matches);
    system.addEventListener("change", on);
    return () => system.removeEventListener("change", on);
  }, []);
  const resolved = theme === "system" ? (deviceDark ? "dark" : "light") : theme;
  useEffect(() => { document.documentElement.dataset.theme = resolved; }, [resolved]);
  const value = useMemo(() => ({ theme, resolved, setTheme: (t: Theme) => { localStorage.setItem(KEY, t); setTheme(t); } }) as const, [theme, resolved]);
  return <Context value={value}>{children}</Context>;
}
