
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
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

const equipmentRef = collection(
  db,
  COLLECTIONS.EQUIPMENT
);

// ==========================================
// ROLE PERMISSIONS
// ==========================================

const normalizeRole = (role) =>
  String(role || "").trim().toLowerCase();

const canCreate = (role) =>
  ["manager", "staff"].includes(normalizeRole(role));

const canEdit = canCreate;

// ==========================================
// VALIDATION
// ==========================================

function validateEquipmentData(data) {
  if (!data.equipment_name?.trim()) {
    throw new Error("Equipment name is required.");
  }

  if (!data.equipment_type?.trim()) {
    throw new Error("Equipment type is required.");
  }

  if (!data.facility_id) {
    throw new Error("Please select an approved facility.");
  }

  if (
    data.rated_capacity !== "" &&
    data.rated_capacity !== null &&
    data.rated_capacity !== undefined
  ) {
    const capacity = Number(data.rated_capacity);

    if (!Number.isFinite(capacity) || capacity < 0) {
      throw new Error("Rated capacity must be a valid non-negative number.");
    }
  }

  if (
    data.installation_date &&
    Number.isNaN(new Date(data.installation_date).getTime())
  ) {
    throw new Error("Installation date is invalid.");
  }
}

// ==========================================
// VALIDATE FACILITY
// ==========================================

async function validateFacility(facilityId) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  const facilityDocRef = doc(
    db,
    COLLECTIONS.FACILITIES,
    facilityId
  );

  const snapshot = await getDoc(facilityDocRef);

  if (!snapshot.exists()) {
    throw new Error("Selected facility does not exist.");
  }

  if (snapshot.data().active === false) {
    throw new Error("This facility is no longer active.");
  }
}

// ==========================================
// PREPARE EQUIPMENT DATA
// ==========================================

function prepareEquipmentData(data) {
  validateEquipmentData(data);

  return {
    equipment_name: data.equipment_name.trim(),

    equipment_id: data.equipment_id?.trim() || "",

    equipment_type: data.equipment_type.trim(),

    facility_id: data.facility_id,

    location: data.location?.trim() || "",

    department: data.department?.trim() || "",

    manufacturer: data.manufacturer?.trim() || "",

    model: data.model?.trim() || "",

    rated_capacity:
      data.rated_capacity === "" ||
      data.rated_capacity === null ||
      data.rated_capacity === undefined
        ? null
        : Number(data.rated_capacity),

    capacity_unit: data.capacity_unit || "",

    installation_date: data.installation_date || null,

    operating_status: data.operating_status || "Operational",

    remarks: data.remarks?.trim() || "",
  };
}

// ==========================================
// NORMALIZE EQUIPMENT RECORD
// ==========================================

function normalizeEquipment(snapshot) {
  const data = snapshot.data();

  return {
    ...data,
    id: snapshot.id,
    firestore_id: snapshot.id,
    equipment_doc_id: snapshot.id,
    equipment_id: data.equipment_id || snapshot.id,
  };
}

// ==========================================
// GET EQUIPMENT BY FACILITY
// ==========================================

export async function getEquipmentByFacility(facilityId) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  const q = query(
    equipmentRef,
    where("facility_id", "==", facilityId)
  );

  const snapshot = await getDocs(q);

  return snapshot.docs
    .map(normalizeEquipment)
    .sort((a, b) =>
      String(a.equipment_name || "").localeCompare(
        String(b.equipment_name || "")
      )
    );
}

// ==========================================
// GET EQUIPMENT BY ID
// ==========================================

export async function getEquipmentById(equipmentId) {
  if (!equipmentId) {
    throw new Error("Equipment ID is required.");
  }

  const equipmentDocRef = doc(
    db,
    COLLECTIONS.EQUIPMENT,
    equipmentId
  );

  const snapshot = await getDoc(equipmentDocRef);

  return snapshot.exists()
    ? normalizeEquipment(snapshot)
    : null;
}

// ==========================================
// CREATE EQUIPMENT
// MANAGER AND STAFF
// ==========================================

export async function createEquipment(data, currentUser) {
  if (
    !canCreate(currentUser?.role) ||
    !currentUser?.uid
  ) {
    throw new Error(
      "Only authenticated Managers and Staff can register equipment."
    );
  }

  const equipmentData = prepareEquipmentData(data);

  await validateFacility(equipmentData.facility_id);

  const result = await addDoc(equipmentRef, {
    ...equipmentData,

    created_by: currentUser.uid,
    created_at: serverTimestamp(),

    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  });

  return result.id;
}

// ==========================================
// UPDATE EQUIPMENT
// MANAGER AND STAFF
// ==========================================

export async function updateEquipment(
  equipmentId,
  data,
  currentUser
) {
  if (
    !canEdit(currentUser?.role) ||
    !currentUser?.uid
  ) {
    throw new Error(
      "Only authenticated Managers and Staff can edit equipment."
    );
  }

  if (!equipmentId) {
    throw new Error("Equipment ID is required.");
  }

  const equipmentData = prepareEquipmentData(data);

  await validateFacility(equipmentData.facility_id);

  const equipmentDocRef = doc(
    db,
    COLLECTIONS.EQUIPMENT,
    equipmentId
  );

  const snapshot = await getDoc(equipmentDocRef);

  if (!snapshot.exists()) {
    throw new Error("Equipment record does not exist.");
  }

  if (
    snapshot.data().facility_id !== equipmentData.facility_id &&
    normalizeRole(currentUser.role) !== "manager"
  ) {
    throw new Error(
      "Staff cannot move equipment between facilities."
    );
  }

  await updateDoc(equipmentDocRef, {
    ...equipmentData,

    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  });

  return true;
}

// ==========================================
// DELETE EQUIPMENT
// MANAGER ONLY
// ==========================================

export async function deleteEquipment(
  equipmentId,
  currentUser
) {
  if (normalizeRole(currentUser?.role) !== "manager") {
    throw new Error(
      "Only Managers can delete equipment records."
    );
  }

  if (!equipmentId) {
    throw new Error("Equipment ID is required.");
  }

  const equipmentDocRef = doc(
    db,
    COLLECTIONS.EQUIPMENT,
    equipmentId
  );

  const snapshot = await getDoc(equipmentDocRef);

  if (!snapshot.exists()) {
    throw new Error("Equipment record does not exist.");
  }

  await deleteDoc(equipmentDocRef);

  return true;
}

