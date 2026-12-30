
import { auth } from "../firebase/auth";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

// Get authenticated Firebase user token
async function getAuthHeaders() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "Please sign in before accessing PCA analysis."
    );
  }

  const token = await user.getIdToken(true);

  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

// Handle FastAPI responses
async function handleResponse(response) {
  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.detail || "Unable to retrieve PCA results."
    );
  }

  return result;
}

// Retrieve PCA results from Python backend
export async function getPCAResults() {
  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_BASE_URL}/api/analytics/pca`,
    {
      method: "GET",
      headers,
    }
  );

  const result = await handleResponse(response);

  // Validate essential PCA response structure
  if (
    !Array.isArray(result.components) ||
    !Array.isArray(result.features) ||
    !Array.isArray(result.loadings) ||
    !Array.isArray(result.facilityScores)
  ) {
    throw new Error(
      "Invalid PCA response received from backend."
    );
  }

  return result;
}
