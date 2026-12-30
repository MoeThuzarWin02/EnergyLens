
import { auth } from "../firebase/auth";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

async function getAuthHeaders() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "Please sign in before accessing TOPSIS analysis."
    );
  }

  const token = await user.getIdToken(true);

  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

async function handleResponse(response) {
  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.detail || "Unable to retrieve TOPSIS results."
    );
  }

  return result;
}

/**
 * Retrieve and calculate TOPSIS results through FastAPI.
 * Python handles Firestore retrieval and all calculations.
 */
export async function getTOPSISResults(voltageScenario) {
  if (!voltageScenario) {
    throw new Error("Please select a voltage scenario.");
  }

  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_BASE_URL}/api/analytics/topsis`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        voltage_scenario: voltageScenario,
      }),
    }
  );

  const result = await handleResponse(response);

  if (
    !Array.isArray(result.rankings) ||
    !Array.isArray(result.weights) ||
    !Array.isArray(result.excludedFacilities)
  ) {
    throw new Error(
      "Invalid TOPSIS response received from backend."
    );
  }

  return result;
}
