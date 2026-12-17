
import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";
import {
  ROLES,
  ROLE_PERMISSIONS,
} from "../constants/roles";

const predictionRef = collection(
  db,
  COLLECTIONS.ENERGY_PREDICTION
);

// -------------------------------------
// ROLE PERMISSIONS
// -------------------------------------

const hasPermission = (user, permission) =>
  ROLE_PERMISSIONS[user?.role]?.[permission] === true;

function normaliseFacilityId(value) {
  if (value === null || value === undefined) {
    return "";
  }

  return String(value).trim();
}

function sortPredictionsNewestFirst(predictions) {
  return [...predictions].sort(
    (a, b) =>
      getTimestampMillis(b.prediction_date) -
      getTimestampMillis(a.prediction_date)
  );
}

// -------------------------------------
// VALIDATION
// -------------------------------------

function validatePredictionData(data) {
  if (!data || typeof data !== "object") {
    throw new Error("Prediction data is required.");
  }

  if (!normaliseFacilityId(data.facility_id)) {
    throw new Error("Facility ID is required.");
  }

  if (!data.prediction_date) {
    throw new Error("Prediction date is required.");
  }

  const predicted = Number(data.predicted_energy_kwh);

  if (!Number.isFinite(predicted) || predicted < 0) {
    throw new Error(
      "Predicted energy must be a non-negative number."
    );
  }

  if (
    data.actual_energy_kwh !== null &&
    data.actual_energy_kwh !== undefined &&
    data.actual_energy_kwh !== ""
  ) {
    const actual = Number(data.actual_energy_kwh);

    if (!Number.isFinite(actual) || actual < 0) {
      throw new Error(
        "Actual energy must be a non-negative number."
      );
    }
  }

  if (
    data.prediction_error !== null &&
    data.prediction_error !== undefined &&
    data.prediction_error !== "" &&
    !Number.isFinite(Number(data.prediction_error))
  ) {
    throw new Error(
      "Prediction error must be a valid number."
    );
  }
}

// -------------------------------------
// TIMESTAMP CONVERSION
// -------------------------------------

function convertTimestamp(value) {
  if (value instanceof Timestamp) {
    return value;
  }

  const date =
    value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid prediction date.");
  }

  return Timestamp.fromDate(date);
}

function getTimestampMillis(value) {
  if (value instanceof Timestamp) {
    return value.toMillis();
  }

  if (value instanceof Date) {
    return value.getTime();
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? 0
    : date.getTime();
}

// -------------------------------------
// FACILITY VALIDATION
// -------------------------------------

async function validateFacility(facilityId) {
  const facilityRef = doc(
    db,
    COLLECTIONS.FACILITIES,
    facilityId
  );

  const snapshot = await getDoc(facilityRef);

  if (!snapshot.exists()) {
    throw new Error("Facility does not exist.");
  }
}

// -------------------------------------
// PREPARE PREDICTION DATA
// -------------------------------------

function preparePredictionData(data) {
  validatePredictionData(data);

  return {
    prediction_date: convertTimestamp(
      data.prediction_date
    ),

    predicted_energy_kwh: Number(
      data.predicted_energy_kwh
    ),

    actual_energy_kwh:
      data.actual_energy_kwh === null ||
      data.actual_energy_kwh === undefined ||
      data.actual_energy_kwh === ""
        ? null
        : Number(data.actual_energy_kwh),

    prediction_error:
      data.prediction_error === null ||
      data.prediction_error === undefined ||
      data.prediction_error === ""
        ? null
        : Number(data.prediction_error),

    facility_id: normaliseFacilityId(data.facility_id),
  };
}

// -------------------------------------
// GET PREDICTIONS FOR ONE FACILITY
// -------------------------------------

export async function getPredictions(facilityId) {
  const normalizedFacilityId =
    normaliseFacilityId(facilityId);

  if (!normalizedFacilityId) {
    throw new Error("Facility ID is required.");
  }

  // Filter by facility only.
  // Sort locally to avoid requiring a composite Firestore index.

  const q = query(
    predictionRef,
    where("facility_id", "==", normalizedFacilityId)
  );

  const snapshot = await getDocs(q);

  const predictions = snapshot.docs.map((item) => ({
    ...item.data(),
    prediction_id: item.id,
  }));

  return sortPredictionsNewestFirst(predictions);
}

// -------------------------------------
// GET ONE PREDICTION
// -------------------------------------

export async function getPredictionById(predictionId) {
  if (!predictionId) {
    throw new Error("Prediction ID is required.");
  }

  const predictionDocRef = doc(
    db,
    COLLECTIONS.ENERGY_PREDICTION,
    predictionId
  );

  const snapshot = await getDoc(predictionDocRef);

  if (!snapshot.exists()) {
    return null;
  }

  return {
    prediction_id: snapshot.id,
    ...snapshot.data(),
  };
}

// -------------------------------------
// GET ACCESSIBLE FACILITY IDS
// -------------------------------------

async function getAccessibleFacilityIds(currentUser) {
  if (!currentUser?.uid) {
    throw new Error("User authentication is required.");
  }

  if (!ROLE_PERMISSIONS[currentUser.role]?.view) {
    throw new Error(
      "You do not have permission to view predictions."
    );
  }

  // Manager: access all facilities.
  if (currentUser.role === ROLES.MANAGER) {
    return null;
  }

  // Analyst: access all active facilities.
  if (currentUser.role === ROLES.ANALYST) {
    const q = query(
      collection(db, COLLECTIONS.FACILITIES),
      where("active", "==", true)
    );

    const snapshot = await getDocs(q);

    return [
      ...new Set(
        snapshot.docs
          .map((item) =>
            normaliseFacilityId(item.id)
          )
          .filter(Boolean)
      ),
    ];
  }

  // Staff and Stakeholder: assigned facilities only.
  if (
    currentUser.role === ROLES.STAFF ||
    currentUser.role === ROLES.STAKEHOLDER
  ) {
    let facilityIds = currentUser.facilityIds;

    if (!Array.isArray(facilityIds)) {
      const userRef = doc(
        db,
        COLLECTIONS.USERS,
        currentUser.uid
      );

      const userSnapshot = await getDoc(userRef);

      facilityIds = userSnapshot.exists()
        ? userSnapshot.data().facilityIds || []
        : [];
    }

    return [
      ...new Set(
        (Array.isArray(facilityIds) ? facilityIds : [])
          .map(normaliseFacilityId)
          .filter(Boolean)
      ),
    ];
  }

  throw new Error("Invalid user role.");
}

// -------------------------------------
// CHECK FACILITY ACCESS
// -------------------------------------

async function validateFacilityAccess(
  currentUser,
  facilityId
) {
  const facilityIds =
    await getAccessibleFacilityIds(currentUser);

  // Manager can access every facility.
  if (facilityIds === null) {
    return;
  }

  const normalizedFacilityId =
    normaliseFacilityId(facilityId);

  if (!facilityIds.includes(normalizedFacilityId)) {
    throw new Error(
      "You do not have access to this facility."
    );
  }
}

// -------------------------------------
// CREATE PREDICTION
// Manager and Staff
// -------------------------------------

export async function createPrediction(data, currentUser) {
  if (!currentUser?.uid) {
    throw new Error("User authentication is required.");
  }

  if (!hasPermission(currentUser, "create")) {
    throw new Error(
      "You do not have permission to create prediction records."
    );
  }

  const predictionData = preparePredictionData(data);

  await validateFacility(predictionData.facility_id);

  await validateFacilityAccess(
    currentUser,
    predictionData.facility_id
  );

  const result = await addDoc(predictionRef, {
    ...predictionData,
    created_by: currentUser.uid,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });

  return result.id;
}

// -------------------------------------
// UPDATE PREDICTION
// Manager and Staff
// -------------------------------------

export async function updatePrediction(
  predictionId,
  data,
  currentUser
) {
  if (!currentUser?.uid) {
    throw new Error("User authentication is required.");
  }

  if (!hasPermission(currentUser, "update")) {
    throw new Error(
      "You do not have permission to update prediction records."
    );
  }

  if (!predictionId) {
    throw new Error("Prediction ID is required.");
  }

  const predictionData = preparePredictionData(data);

  await validateFacility(predictionData.facility_id);

  await validateFacilityAccess(
    currentUser,
    predictionData.facility_id
  );

  const predictionDocRef = doc(
    db,
    COLLECTIONS.ENERGY_PREDICTION,
    predictionId
  );

  await updateDoc(predictionDocRef, {
    ...predictionData,
    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  });

  return true;
}

// -------------------------------------
// DELETE PREDICTION
// Manager only
// -------------------------------------

export async function deletePrediction(
  predictionId,
  currentUser
) {
  if (!currentUser?.uid) {
    throw new Error("User authentication is required.");
  }

  if (!hasPermission(currentUser, "delete")) {
    throw new Error(
      "You do not have permission to delete prediction records."
    );
  }

  if (!predictionId) {
    throw new Error("Prediction ID is required.");
  }

  const predictionDocRef = doc(
    db,
    COLLECTIONS.ENERGY_PREDICTION,
    predictionId
  );

  await deleteDoc(predictionDocRef);

  return true;
}

// -------------------------------------
// GET ALL ACCESSIBLE PREDICTIONS
// -------------------------------------

export async function getAllPredictions(currentUser) {
  const facilityIds =
    await getAccessibleFacilityIds(currentUser);

  // Manager: retrieve every prediction document.
  if (facilityIds === null) {
    const snapshot = await getDocs(predictionRef);

    const predictions = snapshot.docs.map((item) => ({
      ...item.data(),
      prediction_id: item.id,
    }));

    return sortPredictionsNewestFirst(predictions);
  }

  // Analyst: all active facilities.
  // Staff and Stakeholder: assigned facilities only.

  const uniqueIds = [
    ...new Set(
      (Array.isArray(facilityIds) ? facilityIds : [])
        .map(normaliseFacilityId)
        .filter(Boolean)
    ),
  ];

  if (uniqueIds.length === 0) {
    return [];
  }

  // Retrieve predictions independently for each accessible facility.
  // If any query fails, report the error instead of returning
  // an incomplete result as though it were complete.

  const results = await Promise.all(
    uniqueIds.map(async (facilityId) => {
      try {
        return await getPredictions(facilityId);
      } catch (error) {
        console.error(
          `Failed to retrieve predictions for facility ${facilityId}:`,
          error
        );

        throw new Error(
          `Could not retrieve predictions for facility ${facilityId}: ${
            error?.message || "Unknown Firestore error"
          }`
        );
      }
    })
  );

  return sortPredictionsNewestFirst(results.flat());
}
