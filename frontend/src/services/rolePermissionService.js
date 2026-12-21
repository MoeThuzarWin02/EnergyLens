
import {
  doc,
  getDoc,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "../firebase/firestore";

// Default role descriptions and permission text.
// These are display descriptions, not actual access-control rules.

export const DEFAULT_ROLE_DETAILS = [
  {
    role: "Manager",
    description: "Full system control and administration.",
    permissions: [
      "Manage users and groups",
      "Assign roles and permissions",
      "Manage system configuration",
      "View, add, edit and delete all records",
      "Access all dashboards and system functions",
    ],
  },
  {
    role: "Analyst",
    description: "Data quality, processing and analytical results.",
    permissions: [
      "Perform PCA and TOPSIS analysis",
      "View EPI results and energy predictions",
      "Run simulation and scenario analysis",
      "View and correct OCR extraction results",
    ],
  },
  {
    role: "Staff",
    description: "Daily facility data collection and submission.",
    permissions: [
      "View existing records",
      "Manually enter energy, cost and operational data",
      "Add equipment and environmental information",
      "Upload documents using OCR",
      "Review extracted information before submitting",
    ],
  },
  {
    role: "Stakeholder",
    description: "Read-only facility monitoring.",
    permissions: [
      "View facility statistics",
      "Monitor energy consumption and electricity costs",
      "View monthly charts and reports",
      "Review EPI performance",
      "No data modification",
    ],
  },
];

const COLLECTION_NAME = "rolePermissions";

export async function getRolePermissions() {
  const results = await Promise.all(
    DEFAULT_ROLE_DETAILS.map(async (defaultRole) => {
      const roleId = defaultRole.role.toLowerCase();

      const snapshot = await getDoc(
        doc(db, COLLECTION_NAME, roleId)
      );

      if (!snapshot.exists()) {
        return defaultRole;
      }

      return {
        ...defaultRole,
        ...snapshot.data(),
        role: defaultRole.role,
      };
    })
  );

  return results;
}

export async function saveRolePermissions(roleData) {
  const roleId = roleData.role.toLowerCase();

  if (
    !DEFAULT_ROLE_DETAILS.some(
      (item) => item.role === roleData.role
    )
  ) {
    throw new Error("Invalid role.");
  }

  if (
    typeof roleData.description !== "string" ||
    !Array.isArray(roleData.permissions) ||
    roleData.permissions.length === 0 ||
    roleData.permissions.some(
      (permission) =>
        typeof permission !== "string" ||
        !permission.trim()
    )
  ) {
    throw new Error("Please provide a valid description and permissions.");
  }

  await setDoc(
    doc(db, COLLECTION_NAME, roleId),
    {
      role: roleData.role,
      description: roleData.description.trim(),
      permissions: roleData.permissions.map(
        (permission) => permission.trim()
      ),
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
