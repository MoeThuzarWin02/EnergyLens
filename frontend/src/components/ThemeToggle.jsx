import { Moon, Sun } from "lucide-react";
import { useThemePreference } from "../hooks/useThemePreference";

/** Place this control in each dashboard's existing top-header actions area. */
export default function ThemeToggle({ user, className = "" }) {
  const { theme, toggleTheme, saving } = useThemePreference(user);

  return (
    <button
      type="button"
      className={`energylens-theme-toggle ${className}`.trim()}
      onClick={toggleTheme}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      aria-pressed={theme === "dark"}
      title={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
      disabled={saving}
    >
      {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
      <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
    </button>
  );
}
