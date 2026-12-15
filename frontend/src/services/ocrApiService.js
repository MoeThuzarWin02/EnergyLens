
import { auth } from "../firebase/auth";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://localhost:8000";

// Get Firebase authentication token
async function getAuthHeaders() {
  const user = auth.currentUser;

  if (!user) {
    throw new Error("Please sign in before uploading.");
  }

  const token = await user.getIdToken();

  return {
    Authorization: `Bearer ${token}`,
  };
}

// Upload document and process OCR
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

  const result = await response.json();

  if (!response.ok) {
    throw new Error(
      result.detail || "Document upload failed."
    );
  }

  return result;
}

// Retrieve original document for preview
export async function getOCRDocumentPreview(documentId) {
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
