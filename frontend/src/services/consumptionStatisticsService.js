
import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";
import { ROLE_PERMISSIONS } from "../constants/roles";

const statisticsRef = collection(
  db,
  COLLECTIONS.CONSUMPTION_STATISTICS
);

// Check user permissions
function checkPermission(currentUser, permission) {
  if (!currentUser?.uid || !currentUser?.role) {
    throw new Error("Authenticated user is required.");
  }

  const permissions = ROLE_PERMISSIONS[currentUser.role];

  if (!permissions?.[permission]) {
    throw new Error(
      `You do not have permission to ${permission} consumption statistics.`
    );
  }
}

// Validate statistics data
function validateStatisticsData(data) {
  if (
    typeof data.period !== "string" ||
    !data.period.trim()
  ) {
    throw new Error("Reporting period is required.");
  }

  const numericFields = [
    "total_energy_kwh",
    "average_energy_kwh",
    "eui",
  ];

  for (const field of numericFields) {
    const value = data[field];

    if (
      value === undefined ||
      value === null ||
      String(value).trim() === "" ||
      !Number.isFinite(Number(value)) ||
      Number(value) < 0
    ) {
      throw new Error(
        `${field} must be a valid non-negative number.`
      );
    }
  }

  if (
    typeof data.facility_id !== "string" ||
    !data.facility_id.trim()
  ) {
    throw new Error("Facility ID is required.");
  }
}

// Verify facility exists
async function getFacility(facilityId) {
  const facilityDocRef = doc(
    db,
    COLLECTIONS.FACILITIES,
    facilityId
  );

  const snapshot = await getDoc(facilityDocRef);

  if (!snapshot.exists()) {
    throw new Error("Selected facility does not exist.");
  }

  const facility = snapshot.data();

  // Match the established facilityService.js field.
  const facilityName =
    facility.facilityName || facility.name;

  if (!facilityName) {
    throw new Error("Facility name is missing.");
  }

  return {
    facilityId: snapshot.id,
    facilityName,
  };
}

// Prepare statistics data using consistent snake_case fields
async function prepareStatisticsData(data) {
  validateStatisticsData(data);

  const facility = await getFacility(data.facility_id);

  return {
    period: data.period.trim(),

    total_energy_kwh: Number(data.total_energy_kwh),

    average_energy_kwh: Number(data.average_energy_kwh),

    eui: Number(data.eui),

    facility_id: facility.facilityId,

    facility_name: facility.facilityName,
  };
}

// Normalize statistics records.
// Supports older camelCase records while returning standard fields.
function normalizeStatistics(item) {
  const data = item.data();

  return {
    log_id: item.id,

    period: data.period || "",

    total_energy_kwh:
      data.total_energy_kwh ??
      data.totalEnergyKwh ??
      0,

    average_energy_kwh:
      data.average_energy_kwh ??
      data.averageEnergyKwh ??
      0,

    eui: data.eui ?? 0,

    facility_id:
      data.facility_id ??
      data.facilityId ??
      "",

    facility_name:
      data.facility_name ??
      data.facilityName ??
      "",
  };
}

// GET ALL STATISTICS FOR A FACILITY
export async function getConsumptionStatistics(facilityId) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  // Read both field formats for backward compatibility.
  const [newSnapshot, oldSnapshot] = await Promise.all([
    getDocs(
      query(
        statisticsRef,
        where("facility_id", "==", facilityId)
      )
    ),

    getDocs(
      query(
        statisticsRef,
        where("facilityId", "==", facilityId)
      )
    ),
  ]);

  // Avoid duplicate documents.
  const documents = new Map();

  [...newSnapshot.docs, ...oldSnapshot.docs].forEach(
    (item) => {
      documents.set(item.id, item);
    }
  );

  return Array.from(documents.values())
    .map(normalizeStatistics)
    .sort((a, b) =>
      b.period.localeCompare(a.period)
    );
}

// GET STATISTICS BY ID
export async function getConsumptionStatisticsById(logId) {
  if (!logId) {
    throw new Error("Statistics ID is required.");
  }

  const statisticsDocRef = doc(
    db,
    COLLECTIONS.CONSUMPTION_STATISTICS,
    logId
  );

  const snapshot = await getDoc(statisticsDocRef);

  if (!snapshot.exists()) {
    return null;
  }

  return normalizeStatistics(snapshot);
}

// CREATE STATISTICS
export async function createConsumptionStatistics(
  data,
  currentUser
) {
  checkPermission(currentUser, "create");

  const statisticsData =
    await prepareStatisticsData(data);

  const newStatisticsRef = doc(statisticsRef);

  await setDoc(newStatisticsRef, {
    ...statisticsData,
    log_id: newStatisticsRef.id,
  });

  return newStatisticsRef.id;
}

// UPDATE STATISTICS
export async function updateConsumptionStatistics(
  logId,
  data,
  currentUser
) {
  checkPermission(currentUser, "update");

  if (!logId) {
    throw new Error("Statistics ID is required.");
  }

  const statisticsDocRef = doc(
    db,
    COLLECTIONS.CONSUMPTION_STATISTICS,
    logId
  );

  const snapshot = await getDoc(statisticsDocRef);

  if (!snapshot.exists()) {
    throw new Error("Consumption statistics not found.");
  }

  const statisticsData =
    await prepareStatisticsData(data);

  await updateDoc(
    statisticsDocRef,
    statisticsData
  );

  return true;
}

// DELETE STATISTICS
export async function deleteConsumptionStatistics(
  logId,
  currentUser
) {
  checkPermission(currentUser, "delete");

  if (!logId) {
    throw new Error("Statistics ID is required.");
  }

  const statisticsDocRef = doc(
    db,
    COLLECTIONS.CONSUMPTION_STATISTICS,
    logId
  );

  const snapshot = await getDoc(statisticsDocRef);

  if (!snapshot.exists()) {
    throw new Error("Consumption statistics not found.");
  }

  await deleteDoc(statisticsDocRef);

  return true;
}
