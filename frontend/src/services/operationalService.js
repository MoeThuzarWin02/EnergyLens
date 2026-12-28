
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
  orderBy,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

const operationalRef = collection(
  db,
  COLLECTIONS.OPERATIONAL_DATA
);

// ========================================
// ROLE PERMISSIONS
// ========================================

const normalizeRole = (role) =>
  String(role || "").trim().toLowerCase();

const canCreate = (role) =>
  ["manager", "staff"].includes(normalizeRole(role));

const canEdit = canCreate;

function assertAuthenticatedUser(currentUser) {
  if (!currentUser?.uid || !canCreate(currentUser.role)) {
    throw new Error(
      "Only authenticated Managers and Staff can manage operational records."
    );
  }
}

// ========================================
// DATE CONVERSION
// ========================================

function convertRecordDate(value) {
  if (!value) return null;

  if (value instanceof Timestamp) return value;

  const date =
    value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid operational record date.");
  }

  return Timestamp.fromDate(date);
}

// ========================================
// NUMBER VALIDATION
// ========================================

function optionalNumber(value, label, minimum = 0) {
  if (value === "" || value === null || value === undefined) {
    return null;
  }

  const number = Number(value);

  if (!Number.isFinite(number) || number < minimum) {
    throw new Error(
      `${label} must be a valid number greater than or equal to ${minimum}.`
    );
  }

  return number;
}

// ========================================
// FACILITY VALIDATION
// ========================================

async function validateFacility(facilityId) {
  if (!facilityId) {
    throw new Error("Please select a facility.");
  }

  const facilityDoc = doc(
    db,
    COLLECTIONS.FACILITIES,
    facilityId
  );

  const snapshot = await getDoc(facilityDoc);

  if (!snapshot.exists()) {
    throw new Error("Selected facility does not exist.");
  }

  if (snapshot.data().active === false) {
    throw new Error("Selected facility is no longer active.");
  }
}

// ========================================
// PREPARE OPERATIONAL DATA
// Maps the actual EntryPage form fields.
// ========================================

function prepareOperationalData(data) {
  if (!data.facility) {
    throw new Error("Please select a facility.");
  }

  return {
    facility_id: data.facility,

    record_date: convertRecordDate(data.record_date),

    department: String(data.department || "").trim(),

    activity: String(data.activity || "").trim(),

    reference_code: String(data.reference_code || "").trim(),

    metric_name: String(data.metric_name || "").trim(),

    metric_value: optionalNumber(
      data.metric_value,
      "Measured value"
    ),

    unit: String(data.unit || "").trim(),

    reporting_period: String(
      data.reporting_period || ""
    ).trim(),

    remarks: String(data.remarks || "").trim(),

    // Retain compatibility with existing analytics.
    operating_hours: optionalNumber(
      data.operating_hours,
      "Operating hours"
    ),

    occupancy: optionalNumber(
      data.occupancy,
      "Occupancy"
    ),

    utilization_rate: optionalNumber(
      data.utilization_rate,
      "Utilization rate"
    ),
  };
}

// ========================================
// NORMALIZE FIRESTORE RECORD
// ========================================

function normalizeOperationalRecord(snapshot) {
  const data = snapshot.data();

  return {
    ...data,

    id: snapshot.id,

    operation_id: snapshot.id,

    facility: data.facility_id || "",

    record_date: data.record_date || null,
  };
}

// ========================================
// GET RECORDS BY FACILITY
// ========================================


export async function getOperationalRecords(facilityId) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  const q = query(
    operationalRef,
    where("facility_id", "==", facilityId)
  );

  const snapshot = await getDocs(q);

  const records = snapshot.docs.map(normalizeOperationalRecord);

  records.sort((a, b) => {
    const dateA = a.record_date?.toMillis?.() ??
      new Date(a.record_date || 0).getTime();

    const dateB = b.record_date?.toMillis?.() ??
      new Date(b.record_date || 0).getTime();

    return dateB - dateA;
  });

  return records;
}


// ========================================
// GET SINGLE RECORD
// ========================================

export async function getOperationalRecordById(operationId) {
  if (!operationId) {
    throw new Error("Operational record ID is required.");
  }

  const recordRef = doc(
    db,
    COLLECTIONS.OPERATIONAL_DATA,
    operationId
  );

  const snapshot = await getDoc(recordRef);

  if (!snapshot.exists()) return null;

  return normalizeOperationalRecord(snapshot);
}

// ========================================
// CREATE OPERATIONAL RECORD
// ========================================

export async function createOperationalRecord(
  data,
  currentUser
) {
  assertAuthenticatedUser(currentUser);

  const operationalData = prepareOperationalData(data);

  await validateFacility(operationalData.facility_id);

  const result = await addDoc(operationalRef, {
    ...operationalData,

    created_by: currentUser.uid,
    created_at: serverTimestamp(),

    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  });

  return result.id;
}

// ========================================
// UPDATE OPERATIONAL RECORD
// ========================================

export async function updateOperationalRecord(
  operationId,
  data,
  currentUser
) {
  assertAuthenticatedUser(currentUser);

  if (!operationId) {
    throw new Error("Operational record ID is required.");
  }

  const recordRef = doc(
    db,
    COLLECTIONS.OPERATIONAL_DATA,
    operationId
  );

  const existing = await getDoc(recordRef);

  if (!existing.exists()) {
    throw new Error("Operational record does not exist.");
  }

  const operationalData = prepareOperationalData(data);

  // Do not allow moving an existing record to another facility.
  if (
    operationalData.facility_id !==
    existing.data().facility_id
  ) {
    throw new Error(
      "You cannot move a record to another facility."
    );
  }

  await validateFacility(operationalData.facility_id);

  await updateDoc(recordRef, {
    ...operationalData,

    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  });

  return true;
}

// ========================================
// DELETE OPERATIONAL RECORD
// MANAGER ONLY
// ========================================

export async function deleteOperationalRecord(
  operationId,
  currentUser
) {
  if (normalizeRole(currentUser?.role) !== "manager") {
    throw new Error(
      "Only Managers can delete operational records."
    );
  }

  if (!operationId) {
    throw new Error("Operational record ID is required.");
  }

  const recordRef = doc(
    db,
    COLLECTIONS.OPERATIONAL_DATA,
    operationId
  );

  const snapshot = await getDoc(recordRef);

  if (!snapshot.exists()) {
    throw new Error("Operational record does not exist.");
  }

  await deleteDoc(recordRef);

  return true;
}
