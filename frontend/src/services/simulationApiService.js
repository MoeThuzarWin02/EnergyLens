
import { auth } from "../firebase/auth";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

async function getAuthHeaders() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error(
      "Please sign in before running energy simulation."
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
      result.detail || "Unable to complete energy simulation."
    );
  }

  return result;
}

export async function runEnergySimulation({
  energyRecords,
  costRecords,
  facilityId,
  selectedMonth,
  reductionPercent,
  costRecordId = null,
}) {
  if (!facilityId || !selectedMonth) {
    throw new Error("Facility and reporting month are required.");
  }

  if (
    !Number.isFinite(Number(reductionPercent)) ||
    reductionPercent < 0 ||
    reductionPercent > 50
  ) {
    throw new Error("Reduction must be between 0% and 50%.");
  }

  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_BASE_URL}/api/simulation/run`,
    {
      method: "POST",
      headers,
      body: JSON.stringify({
        facility_id: facilityId,
        selected_month: selectedMonth,
        energy_records: energyRecords,
        cost_records: costRecords,
        reduction_percent: Number(reductionPercent),
        cost_record_id: costRecordId,
      }),
    }
  );

  return handleResponse(response);
}
