
import { auth } from "../firebase/auth";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

const DEFAULT_PAGE_SIZE = 10;

// ------------------------------------------
// FIREBASE AUTHENTICATION
// ------------------------------------------

async function getAuthHeaders() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please sign in before loading predictions.");
  }

  const token = await user.getIdToken(true);
  return {
    Authorization: `Bearer ${token}`,
    "Content-Type": "application/json",
  };
}

// ------------------------------------------
// API RESPONSE HANDLER
// ------------------------------------------

async function handleResponse(response) {
  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.detail || "Unable to retrieve prediction records."
    );
  }

  return result;
}

// ------------------------------------------
// GET PAGINATED PREDICTIONS
// ------------------------------------------

export async function getPredictionPage({
  limit = DEFAULT_PAGE_SIZE,
  cursor = null,
  facilityId = "all",
} = {}) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 100) {
    throw new Error("Page size must be between 1 and 100.");
  }

  const headers = await getAuthHeaders();

  const params = new URLSearchParams({
    limit: String(limit),
  });

  if (cursor) {
    params.set("cursor", cursor);
  }

  if (facilityId && facilityId !== "all") {
    params.set("facility_id", facilityId);
  }

  const response = await fetch(
    `${API_BASE_URL}/api/predictions?${params.toString()}`,
    {
      method: "GET",
      headers,
    }
  );

  return handleResponse(response);
}


// ------------------------------------------
// GET ALL PREDICTIONS USING PAGINATED API
// ------------------------------------------

export async function getAllPredictionPages({
  limit = 10,
  facilityId = "all",
} = {}) {
  const MAX_TOTAL_RECORDS = 50;

  const allPredictions = [];
  let cursor = null;
  const seenCursors = new Set();

  while (allPredictions.length < MAX_TOTAL_RECORDS) {

    const remaining =
      MAX_TOTAL_RECORDS - allPredictions.length;

    const result = await getPredictionPage({
      limit: Math.min(limit, remaining),
      cursor,
      facilityId,
    });

    allPredictions.push(
      ...(result.predictions || []).slice(0, remaining)
    );

    if (
      allPredictions.length >= MAX_TOTAL_RECORDS ||
      !result.hasMore
    ) {
      break;
    }

    if (
      !result.nextCursor ||
      seenCursors.has(result.nextCursor)
    ) {
      throw new Error(
        "Invalid prediction pagination response."
      );
    }

    cursor = result.nextCursor;
    seenCursors.add(cursor);
  }

  return allPredictions;
}