
import {
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  updateDoc,
  query,
  where,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

const facilitiesRef = collection(db, COLLECTIONS.FACILITIES);


// ==========================================
// VALIDATE FACILITY INFORMATION
// ==========================================

function validateFacility(data) {
  if (!data.facilityName?.trim()) {
    throw new Error("Facility name is required.");
  }

  if (!data.facilityType?.trim()) {
    throw new Error("Facility type is required.");
  }

  if (!data.location?.trim()) {
    throw new Error("Facility location is required.");
  }

  if (
    !Number.isFinite(Number(data.facilitySize)) ||
    Number(data.facilitySize) <= 0
  ) {
    throw new Error("Facility size must be greater than zero.");
  }
}


// ==========================================
// GET ALL ACTIVE FACILITIES
// Manager and Analyst
// ==========================================

// Get all active facilities

export async function getAllFacilities() {
  try {
    const q = query(
      facilitiesRef,
      where("active", "==", true),
      orderBy("facilityName", "asc")
    );

    const snapshot = await getDocs(q);

    return snapshot.docs.map((item) => ({
      ...item.data(),
      facilityId: item.id,
      active: item.data().active === true,
    }));
  } catch (error) {
    console.error("Get all facilities error:", error);
    throw error;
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

  const uniqueIds = [...new Set(facilityIds)];

  const results = await Promise.all(
    uniqueIds.map((id) => getFacilityById(id))
  );

  return results.filter(
    (facility) => facility && facility.active === true
  );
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

  if (!snapshot.exists()) {
    return null;
  }

  const data = snapshot.data();

  return {
    facilityId: snapshot.id,
    ...data,
    active: data.active === true,
  };
}


// ==========================================
// CREATE FACILITY
// Manager Only
// ==========================================

export async function createFacility(data, currentUser) {
  if (currentUser?.role !== "manager") {
    throw new Error(
      "Only Managers can create facilities."
    );
  }

  validateFacility(data);

  const facilityData = {
    facilityName: data.facilityName.trim(),
    facilitySize: Number(data.facilitySize),
    facilityType: data.facilityType.trim(),
    location: data.location.trim(),

    active: true,

    createdBy: currentUser.uid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  const result = await addDoc(
    facilitiesRef,
    facilityData
  );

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
  if (currentUser?.role !== "manager") {
    throw new Error(
      "Only Managers can update facilities."
    );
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
    location: data.location.trim(),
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
  if (currentUser?.role !== "manager") {
    throw new Error(
      "Only Managers can archive facilities."
    );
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
  const q = query(
    facilitiesRef,
    where(
      "dataOrigin",
      "==",
      "ENERGYLENS_SYNTHETIC_MASTER"
    ),
    where("active", "==", true),
    orderBy("facilityName", "asc")
  );

  const snapshot = await getDocs(q);

  return snapshot.docs.map((item) => ({
    facilityId: item.id,
    ...item.data(),
    active: true,
  }));
}
