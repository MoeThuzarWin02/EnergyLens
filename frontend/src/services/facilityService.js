import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

const facilitiesRef = collection(db, COLLECTIONS.FACILITIES);

// ==========================================
// VALIDATE FACILITY INFORMATION
// Location is optional because imported dataset
// facilities may not include geographic metadata.
// ==========================================

function validateFacility(data) {
  if (!data.facilityName?.trim()) {
    throw new Error("Facility name is required.");
  }

  if (!data.facilityType?.trim()) {
    throw new Error("Facility type is required.");
  }

  if (
    !Number.isFinite(Number(data.facilitySize)) ||
    Number(data.facilitySize) <= 0
  ) {
    throw new Error("Facility size must be greater than zero.");
  }
}

// ==========================================
// NORMALIZE FACILITY DATA
// Supports both application camelCase fields
// and imported dataset snake_case fields.
// ==========================================

function normalizeFacility(snapshot) {
  const data = snapshot.data();

  const rawLocation =
    data.location ??
    data.address ??
    "";

  return {
    ...data,
    facilityId: snapshot.id,

    facilityName:
      data.facilityName ||
      data.facility_name ||
      data.name ||
      "Unnamed Facility",

    facilityType:
      data.facilityType ||
      data.facility_type ||
      data.type ||
      "Other",

    location:
      typeof rawLocation === "string"
        ? rawLocation.trim()
        : "",

    facilitySize: Number(
      data.facilitySize ??
      data.facility_size ??
      data.floor_area_m2 ??
      data.size ??
      0
    ),

    // Legacy records without an active field remain active
    // unless explicitly archived.
    active: data.active !== false,
  };
}

// ==========================================
// GET ALL ACTIVE FACILITIES
// Manager and Analyst
// ==========================================

export async function getAllFacilities() {
  try {
    const snapshot = await getDocs(facilitiesRef);

    return snapshot.docs
      .map(normalizeFacility)
      .filter((facility) => facility.active === true)
      .sort((a, b) =>
        a.facilityName.localeCompare(b.facilityName)
      );
  } catch (error) {
    console.error("Get all facilities error:", error);
    throw new Error(
      error.message || "Unable to load facilities."
    );
  }
}

// ==========================================
// GET FACILITIES ASSIGNED TO A USER
// Staff and Stakeholder
// ==========================================

export async function getUserFacilities(facilityIds = []) {
  if (!Array.isArray(facilityIds)) {
    throw new Error("Facility IDs must be an array.");
  }

  try {
    const uniqueIds = [
      ...new Set(
        facilityIds.filter(
          (id) => typeof id === "string" && id.trim() !== ""
        )
      ),
    ];

    if (uniqueIds.length === 0) return [];

    const results = await Promise.all(
      uniqueIds.map((id) => getFacilityById(id))
    );

    return results
      .filter((facility) => facility && facility.active === true)
      .sort((a, b) =>
        a.facilityName.localeCompare(b.facilityName)
      );
  } catch (error) {
    console.error("Get user facilities error:", error);
    throw new Error(
      error.message || "Unable to load assigned facilities."
    );
  }
}

// ==========================================
// GET FACILITY BY ID
// ==========================================

export async function getFacilityById(facilityId) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  const facilityRef = doc(
    db,
    COLLECTIONS.FACILITIES,
    facilityId
  );

  const snapshot = await getDoc(facilityRef);

  if (!snapshot.exists()) return null;

  return normalizeFacility(snapshot);
}

// ==========================================
// CREATE FACILITY
// Manager Only
// ==========================================

export async function createFacility(data, currentUser) {
  if (
    String(currentUser?.role || "").toLowerCase() !== "manager"
  ) {
    throw new Error("Only Managers can create facilities.");
  }

  validateFacility(data);

  const facilityData = {
    facilityName: data.facilityName.trim(),
    facilitySize: Number(data.facilitySize),
    facilityType: data.facilityType.trim(),
    location: (data.location || "").trim(),

    active: true,
    createdBy: currentUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const result = await addDoc(facilitiesRef, facilityData);
  return result.id;
}

// ==========================================
// UPDATE FACILITY
// Manager Only
// ==========================================

export async function updateFacility(
  facilityId,
  data,
  currentUser
) {
  if (
    String(currentUser?.role || "").toLowerCase() !== "manager"
  ) {
    throw new Error("Only Managers can update facilities.");
  }

  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  validateFacility(data);

  const facilityRef = doc(
    db,
    COLLECTIONS.FACILITIES,
    facilityId
  );

  await updateDoc(facilityRef, {
    facilityName: data.facilityName.trim(),
    facilitySize: Number(data.facilitySize),
    facilityType: data.facilityType.trim(),
    location: (data.location || "").trim(),
    updatedAt: serverTimestamp(),
  });

  return true;
}

// ==========================================
// ARCHIVE FACILITY
// Manager Only
// ==========================================

export async function archiveFacility(
  facilityId,
  currentUser
) {
  if (
    String(currentUser?.role || "").toLowerCase() !== "manager"
  ) {
    throw new Error("Only Managers can archive facilities.");
  }

  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  const facilityRef = doc(
    db,
    COLLECTIONS.FACILITIES,
    facilityId
  );

  await updateDoc(facilityRef, {
    active: false,
    updatedAt: serverTimestamp(),
    archivedBy: currentUser.uid,
  });

  return true;
}

// ==========================================
// GET ENERGYLENS SYNTHETIC FACILITIES
// Active testing facilities only
// ==========================================

export async function getEnergyLensFacilities() {
  try {
    const snapshot = await getDocs(facilitiesRef);

    return snapshot.docs
      .map(normalizeFacility)
      .filter(
        (facility) =>
          facility.active === true &&
          (
            facility.dataOrigin === "ENERGYLENS_SYNTHETIC_MASTER" ||
            facility.data_origin === "ENERGYLENS_SYNTHETIC_MASTER"
          )
      )
      .sort((a, b) =>
        a.facilityName.localeCompare(b.facilityName)
      );
  } catch (error) {
    console.error("Get EnergyLens facilities error:", error);
    throw error;
  }
}