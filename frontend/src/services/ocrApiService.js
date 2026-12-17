
import { auth } from "../firebase/auth";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

// Get Firebase authentication token
async function getAuthHeaders() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please sign in before processing.");
  }

  const token = await user.getIdToken();

  return {
    Authorization: `Bearer ${token}`,
  };
}

// Shared response handler
async function handleOCRResponse(response, defaultMessage) {
  const result = await response.json().catch(() => ({}));

  if (!response.ok) {
    throw new Error(
      result.detail || defaultMessage
    );
  }

  return result;
}

// NEW: Extract document WITHOUT saving to Firestore
export async function extractOCRDocument(
  file,
  facilityId,
  facilityName = ""
) {
  if (!file || !facilityId) {
    throw new Error("File and facility are required.");
  }

  const headers = await getAuthHeaders();
  const formData = new FormData();

  formData.append("file", file);
  formData.append("facility_id", facilityId);
  formData.append("facility_name", facilityName);

  const response = await fetch(
    `${API_BASE_URL}/api/ocr/extract`,
    {
      method: "POST",
      headers,
      body: formData,
    }
  );

  return handleOCRResponse(
    response,
    "Document extraction failed."
  );
}

// EXISTING: Upload and save OCR document
export async function uploadOCRDocument(
  file,
  facilityId,
  facilityName = ""
) {
  if (!file || !facilityId) {
    throw new Error("File and facility are required.");
  }

  const headers = await getAuthHeaders();
  const formData = new FormData();

  formData.append("file", file);
  formData.append("facility_id", facilityId);
  formData.append("facility_name", facilityName);

  const response = await fetch(
    `${API_BASE_URL}/api/ocr/upload`,
    {
      method: "POST",
      headers,
      body: formData,
    }
  );

  return handleOCRResponse(
    response,
    "Document upload failed."
  );
}

// Existing: Retrieve original document for preview
export async function getOCRDocumentPreview(documentId) {
  if (!documentId) {
    throw new Error("Document ID is required.");
  }

  const headers = await getAuthHeaders();

  const response = await fetch(
    `${API_BASE_URL}/api/ocr/documents/${documentId}/file`,
    {
      method: "GET",
      headers,
    }
  );

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));

    throw new Error(
      error.detail || "Unable to load document preview."
    );
  }

  const blob = await response.blob();

  return URL.createObjectURL(blob);
}
