import { auth } from "../firebase/auth";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

export async function calculateEPI() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please sign in before accessing EPI analysis.");
  }

  const token = await user.getIdToken(true);

  const response = await fetch(
    `${API_BASE_URL}/api/analytics/epi`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    }
  );

  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.detail || "Unable to retrieve EPI results."
    );
  }

  if (
    !Array.isArray(result.results) ||
    !Array.isArray(result.excluded) ||
    !Array.isArray(result.ratingGuide)
  ) {
    throw new Error("Invalid EPI response received from backend.");
  }

  return result;
}