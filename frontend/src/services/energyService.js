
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
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

const energyRef = collection(
  db,
  COLLECTIONS.ENERGY_DATA
);

const canCreate = (role) =>
  ["manager", "staff"].includes(role);

const canEdit = (role) =>
  ["manager", "staff"].includes(role);

// Validate energy record
function validateEnergyData(data) {
  if (!data.facility_id) {
    throw new Error("Facility ID is required.");
  }

  if (!data.record_date) {
    throw new Error("Record date is required.");
  }

  const numericFields = [
    "electricity_consumption_kwh",
    "peak_demand_kw",
    "energy_use_intensity",
  ];

  for (const field of numericFields) {
    const value = Number(data[field]);

    if (!Number.isFinite(value) || value < 0) {
      throw new Error(
        `${field} must be a valid non-negative number.`
      );
    }
  }

  if (
    data.historical_consumption === undefined ||
    data.historical_consumption === null
  ) {
    throw new Error("Historical consumption is required.");
  }
}

// Validate facility FK
async function validateFacilityReference(facilityId) {
  const facilityRef = doc(
    db,
    COLLECTIONS.FACILITIES,
    facilityId
  );

  const snapshot = await getDoc(facilityRef);

  if (!snapshot.exists()) {
    throw new Error(
      `Facility ${facilityId} does not exist.`
    );
  }
}

// Convert date to Firestore Timestamp
function convertRecordDate(value) {
  if (value instanceof Timestamp) {
    return value;
  }

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid record date.");
  }

  return Timestamp.fromDate(date);
}

// Prepare energy data according to ERD
function prepareEnergyData(data) {
  validateEnergyData(data);

  return {
    facility_id: data.facility_id,
    record_date: convertRecordDate(data.record_date),
    electricity_consumption_kwh:
      Number(data.electricity_consumption_kwh),
    peak_demand_kw: Number(data.peak_demand_kw),
    energy_use_intensity:
      Number(data.energy_use_intensity),
    historical_consumption:
      data.historical_consumption,
  };
}

// Normalize records from imported dataset and CRUD records
function normalizeEnergyRecord(item) {
  const data = item.data();

  return {
    ...data,
    energy_id: data.energy_id || item.id,
    record_date: data.record_date
      ? convertRecordDate(data.record_date)
      : data.timestamp
        ? convertRecordDate(data.timestamp)
        : null,
  };
}

// Get energy records for one facility
export async function getEnergyRecords(facilityId) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  const q = query(
    energyRef,
    where("facility_id", "==", facilityId)
  );

  const snapshot = await getDocs(q);

  const records = snapshot.docs.map(
    normalizeEnergyRecord
  );

  records.sort((a, b) => {
  const dateA = a.record_date?.toMillis?.() || 0;
  const dateB = b.record_date?.toMillis?.() || 0;

  return dateB - dateA;
});

  return records;
}

// Get one energy record
export async function getEnergyRecordById(energyId) {
  if (!energyId) {
    throw new Error("Energy record ID is required.");
  }

  const recordRef = doc(
    db,
    COLLECTIONS.ENERGY_DATA,
    energyId
  );

  const snapshot = await getDoc(recordRef);

  if (!snapshot.exists()) {
    return null;
  }

  return normalizeEnergyRecord(snapshot);
}

// Create an energy record
export async function createEnergyRecord(data, currentUser) {
  if (!canCreate(currentUser?.role)) {
    throw new Error(
      "You do not have permission to create energy records."
    );
  }

  const energyData = prepareEnergyData(data);

  await validateFacilityReference(data.facility_id);

  // Firestore document ID serves as energy_id PK
  const recordRef = doc(energyRef);

  await setDoc(recordRef, {
    ...energyData,
    energy_id: recordRef.id,
    created_by: currentUser.uid,
    created_at: serverTimestamp(),
    updated_at: serverTimestamp(),
  });

  return recordRef.id;
}

// Update an existing energy record
export async function updateEnergyRecord(
  energyId,
  data,
  currentUser
) {
  if (!canEdit(currentUser?.role)) {
    throw new Error(
      "Only Managers and Staff can edit energy records."
    );
  }

  if (!energyId) {
    throw new Error("Energy record ID is required.");
  }

  const recordRef = doc(
    db,
    COLLECTIONS.ENERGY_DATA,
    energyId
  );

  const existingRecord = await getDoc(recordRef);

  if (!existingRecord.exists()) {
    throw new Error("Energy record does not exist.");
  }

  const energyData = prepareEnergyData(data);

  await validateFacilityReference(data.facility_id);

  await updateDoc(recordRef, {
    ...energyData,
    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  });

  return true;
}

// Permanently delete an energy record
export async function deleteEnergyRecord(
  energyId,
  currentUser
) {
  if (currentUser?.role !== "manager") {
    throw new Error(
      "Only Managers can delete energy records."
    );
  }

  if (!energyId) {
    throw new Error("Energy record ID is required.");
  }

  const recordRef = doc(
    db,
    COLLECTIONS.ENERGY_DATA,
    energyId
  );

  const snapshot = await getDoc(recordRef);

  if (!snapshot.exists()) {
    throw new Error("Energy record does not exist.");
  }

  await deleteDoc(recordRef);

  return true;
}


// Create a manual Energy Data Entry record
export async function createManualEnergyRecord(data, currentUser) {
  if (!canCreate(currentUser?.role) || !currentUser?.uid) {
    throw new Error(
      "Only authenticated Managers and Staff can create energy records."
    );
  }

  if (!data.facility_id) {
    throw new Error("Please select a valid facility.");
  }

  if (!data.record_date) {
    throw new Error("Record date is required.");
  }

  const consumption = Number(data.consumption);

  if (!Number.isFinite(consumption) || consumption <= 0) {
    throw new Error("Consumption must be greater than zero.");
  }

  const demand =
    data.demand === "" || data.demand == null
      ? null
      : Number(data.demand);

  if (demand !== null && (!Number.isFinite(demand) || demand < 0)) {
    throw new Error("Maximum demand must be a valid non-negative number.");
  }

  await validateFacilityReference(data.facility_id);

  const recordRef = doc(energyRef);

  const recordDate = convertRecordDate(data.record_date);

  const record = {
    energy_id: recordRef.id,
    record_type: "manual_entry",
    facility_id: data.facility_id,
    record_date: recordDate,

    meter_number: data.meter_number || "",
    energy_source: data.energy_source || "",
    meter_type: data.meter_type || "",

    electricity_consumption_kwh: consumption,
    consumption_unit: data.consumption_unit || "kWh",

    peak_consumption: data.peak_consumption === ""
      ? null
      : Number(data.peak_consumption),

    off_peak_consumption: data.off_peak_consumption === ""
      ? null
      : Number(data.off_peak_consumption),

    peak_demand_kw: demand,
    demand_unit: data.demand_unit || "kW",

    remarks: data.remarks || "",

    source: "manual_entry",
    created_by: currentUser.uid,
    created_at: serverTimestamp(),
    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  };

  await setDoc(recordRef, record);

  return {
    success: true,
    energy_id: recordRef.id,
  };
}
