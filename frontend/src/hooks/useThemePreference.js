
import {
  useCallback,
  useEffect,
  useState,
} from "react";

import {
  doc,
  getDoc,
  updateDoc,
} from "firebase/firestore";

import { db } from "../firebase/config";

export function useThemePreference(user) {
  const uid = user?.uid || user?.id || null;

  const storageKey = uid
    ? `energylens_theme_${uid}`
    : "energylens_theme_guest";

  const [theme, setTheme] = useState("light");
  const [saving, setSaving] = useState(false);

  // LOAD USER THEME
  useEffect(() => {
    let active = true;

    async function loadTheme() {
      let cachedTheme = "light";

      try {
        cachedTheme =
          localStorage.getItem(storageKey) || "light";
      } catch (error) {
        console.warn("Theme cache unavailable:", error);
      }

      if (active) {
        setTheme(
          cachedTheme === "dark" ? "dark" : "light"
        );
      }

      if (!uid) return;

      try {
        const userRef = doc(db, "users", uid);
        const snapshot = await getDoc(userRef);

        const savedTheme = snapshot.exists()
          ? snapshot.data()?.preferences?.theme
          : null;

        if (
          active &&
          (savedTheme === "light" || savedTheme === "dark")
        ) {
          setTheme(savedTheme);

          localStorage.setItem(storageKey, savedTheme);
        }
      } catch (error) {
        console.error("Unable to load saved theme:", error);
      }
    }

    loadTheme();

    return () => {
      active = false;
    };
  }, [uid, storageKey]);

  // APPLY THEME GLOBALLY
  useEffect(() => {
    document.documentElement.dataset.energylensTheme = theme;
  }, [theme]);

  // TOGGLE THEME
  const toggleTheme = useCallback(async () => {
    const nextTheme =
      theme === "light" ? "dark" : "light";

    setTheme(nextTheme);

    try {
      localStorage.setItem(storageKey, nextTheme);
    } catch (error) {
      console.warn("Unable to cache theme:", error);
    }

    if (!uid) return;

    setSaving(true);

    try {
      await updateDoc(
        doc(db, "users", uid),
        {
          "preferences.theme": nextTheme,
        }
      );
    } catch (error) {
      console.error("Unable to save theme:", error);
    } finally {
      setSaving(false);
    }
  }, [theme, storageKey, uid]);

  return {
    theme,
    toggleTheme,
    saving,
  };
}
