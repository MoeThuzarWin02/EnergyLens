
import {
  collection,
  doc,
  getDoc,
  writeBatch,
  serverTimestamp,
  Timestamp,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

// ==========================================
// FIRESTORE COLLECTIONS
// ==========================================

const energyRef = collection(
  db,
  COLLECTIONS.ENERGY_DATA
);

const costRef = collection(
  db,
  COLLECTIONS.COST_DATA
);

const facilityRef = collection(
  db,
  COLLECTIONS.FACILITIES
);

const auditRef = collection(
  db,
  COLLECTIONS.AUDIT_LOGS
);

const ALLOWED_ROLES = ["manager", "staff"];


// ==========================================
// AUTHENTICATION VALIDATION
// ==========================================

function validateUser(currentUser) {
  if (!currentUser?.uid) {
    throw new Error("Authenticated user is required.");
  }

  if (!ALLOWED_ROLES.includes(currentUser.role)) {
    throw new Error(
      "Only Managers and Staff can manage monthly bills."
    );
  }
}


// ==========================================
// NUMERIC VALIDATION
// ==========================================

// Required numeric field.

function requiredNumber(value, fieldName) {
  if (
    value === null ||
    value === undefined ||
    value === "" ||
    typeof value === "boolean"
  ) {
    throw new Error(`${fieldName} is required.`);
  }

  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    throw new Error(
      `${fieldName} must be a valid non-negative number.`
    );
  }

  return number;
}


// Optional numeric field.
// Missing values are stored as null, never as zero.


// Optional numeric fields.
// Empty, null, undefined and N/A are stored as null.
function optionalNumber(value, fieldName) {
  if (
    value === null ||
    value === undefined ||
    (typeof value === "string" &&
      ["", "n/a", "na", "not available"].includes(
        value.trim().toLowerCase()
      ))
  ) {
    return null;
  }

  if (typeof value === "boolean") {
    throw new Error(`${fieldName} must be a valid number.`);
  }

  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    throw new Error(
      `${fieldName} must be a valid non-negative number or N/A.`
    );
  }

  return number;
}



// ==========================================
// DATE VALIDATION
// ==========================================

function convertDate(value, fieldName) {
  if (!value) {
    throw new Error(`${fieldName} is required.`);
  }

  let date;

  if (value instanceof Timestamp) {
    date = value.toDate();
  } else if (value instanceof Date) {
    date = value;
  } else {
    date = new Date(value);
  }

  if (Number.isNaN(date.getTime())) {
    throw new Error(`${fieldName} is invalid.`);
  }

  return Timestamp.fromDate(date);
}


// ==========================================
// FACILITY VALIDATION
// ==========================================

async function validateFacility(facilityId) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  const facilityDocument = doc(
    facilityRef,
    facilityId
  );

  const facilitySnapshot = await getDoc(
    facilityDocument
  );

  if (!facilitySnapshot.exists()) {
    throw new Error("Selected facility does not exist.");
  }

  const facilityData = facilitySnapshot.data();

  if (facilityData.active !== true) {
    throw new Error("Selected facility is inactive.");
  }

  return facilityData;
}


// ==========================================
// PREPARE MONTHLY BILL DATA
// ==========================================

function prepareMonthlyBill(data, facilityData) {

  // ----------------------------------------
  // 1. ESSENTIAL BILLING PERIOD
  // ----------------------------------------

  const billingStart = convertDate(
    data.billing_start,
    "Billing period start"
  );

  const billingEnd = convertDate(
    data.billing_end,
    "Billing period end"
  );

  if (
    billingStart.toMillis() >
    billingEnd.toMillis()
  ) {
    throw new Error(
      "Billing start date cannot be after billing end date."
    );
  }


  // ----------------------------------------
  // 2. ESSENTIAL ELECTRICITY CONSUMPTION
  // ----------------------------------------

  const consumption = requiredNumber(
    data.electricity_consumption_kwh,
    "Electricity consumption"
  );

  if (consumption <= 0) {
    throw new Error(
      "Electricity consumption must be greater than zero."
    );
  }


  // ----------------------------------------
  // 3. ESSENTIAL TOTAL BILL AMOUNT
  // ----------------------------------------

  const electricityCost = requiredNumber(
    data.electricity_cost,
    "Total electricity bill amount"
  );

  if (electricityCost <= 0) {
    throw new Error(
      "Total electricity bill amount must be greater than zero."
    );
  }


  // ----------------------------------------
  // 4. OPTIONAL ENERGY INFORMATION
  // ----------------------------------------

  const demand = optionalNumber(
    data.peak_demand_kw,
    "Peak demand"
  );

  const historicalConsumption = optionalNumber(
    data.historical_consumption,
    "Historical consumption"
  );


  // ----------------------------------------
  // 5. ENERGY USE INTENSITY
  // ----------------------------------------

  const facilitySize = Number(
    facilityData.facilitySize ??
    facilityData.floor_area_m2
  );

  let eui = optionalNumber(
    data.energy_use_intensity,
    "Energy use intensity"
  );

  // Calculate EUI when not provided.

  if (
    eui === null &&
    Number.isFinite(facilitySize) &&
    facilitySize > 0
  ) {
    eui = Number(
      (consumption / facilitySize).toFixed(4)
    );
  }


  // ----------------------------------------
  // 6. OPTIONAL FINANCIAL INFORMATION
  // ----------------------------------------

  const amount = optionalNumber(
    data.amount,
    "Amount before tax"
  );

  const taxAmount = optionalNumber(
    data.tax_amount,
    "Tax amount"
  );


  // ----------------------------------------
  // 7. OPTIONAL SUPPORTING INFORMATION
  // ----------------------------------------

  const invoiceReference = String(
    data.invoice_reference || ""
  ).trim() || null;

  const currency = String(
    data.currency || "MYR"
  ).trim();

  if (!currency) {
    throw new Error("Currency is invalid.");
  }

  const remarks = String(
    data.remarks || ""
  ).trim();


  // ----------------------------------------
  // 8. COST PER KWH
  // ----------------------------------------

  const costPerKwh = Number(
    (electricityCost / consumption).toFixed(6)
  );


  // ----------------------------------------
  // 9. RETURN VALIDATED VALUES
  // ----------------------------------------

  return {
    billingStart,
    billingEnd,

    consumption,
    electricityCost,

    demand,
    eui,
    historicalConsumption,

    amount,
    taxAmount,

    currency,
    invoiceReference,
    remarks,

    costPerKwh,
  };
}


// ==========================================
// ESTIMATION APPROVAL VALIDATION
// ==========================================

function validateEstimationApproval(data) {

  const estimates = Array.isArray(
    data.estimation_metadata
  )
    ? data.estimation_metadata
    : [];

  const approvals = data.approved_estimates || {};

  const unapproved = estimates.filter(
    (estimate) => {

      // No approval required when explicitly configured.
      if (estimate?.requires_approval === false) {
        return false;
      }

      return approvals[estimate.field] !== true;
    }
  );

  if (unapproved.length > 0) {
    throw new Error(
      "Approval is required for: " +
      unapproved
        .map((item) => item.field)
        .join(", ") +
      "."
    );
  }

  return {
    estimates,
    approvals,
  };
}


// ==========================================
// SAVE INCOMPLETE OCR DOCUMENT AS DRAFT
// ==========================================

/**
 * Save an incomplete monthly electricity bill
 * for later Staff/Manager review.
 *
 * IMPORTANT:
 * Drafts are stored in OCR_DOCUMENTS only.
 *
 * They are NOT added to:
 * - energy_data
 * - cost_data
 *
 * Therefore, incomplete bills do not affect
 * energy analytics or financial calculations.
 *
 * Requires an existing OCR document ID.
 */

export async function saveMonthlyBillDraft(
  data,
  currentUser
) {

  validateUser(currentUser);

  if (!data?.facility_id) {
    throw new Error("Facility ID is required.");
  }

  if (data.billing_frequency !== "monthly") {
    throw new Error(
      "Only monthly electricity bills are supported."
    );
  }

  if (!data.ocr_document_id) {
    throw new Error(
      "OCR document ID is required to save a draft."
    );
  }

  // Verify facility.
  await validateFacility(data.facility_id);

  // Verify source OCR document exists.
  const ocrDocument = doc(
    db,
    COLLECTIONS.OCR_DOCUMENTS,
    data.ocr_document_id
  );

  const ocrSnapshot = await getDoc(ocrDocument);

  if (!ocrSnapshot.exists()) {
    throw new Error(
      "Source OCR document does not exist."
    );
  }

  const batch = writeBatch(db);

  const auditDocument = doc(auditRef);

  // Store the incomplete form separately.
  // Do not create energy_data or cost_data records.

  batch.update(ocrDocument, {

    status: "draft",

    reviewRequired: true,

    draftData: {
      facility_id: data.facility_id,

      billing_frequency: "monthly",

      billing_start: data.billing_start || null,
      billing_end: data.billing_end || null,

      electricity_consumption_kwh:
        optionalNumber(
          data.electricity_consumption_kwh,
          "Electricity consumption"
        ),

      electricity_cost: optionalNumber(
        data.electricity_cost,
        "Total electricity bill amount"
      ),

      peak_demand_kw: optionalNumber(
        data.peak_demand_kw,
        "Peak demand"
      ),

      energy_use_intensity: optionalNumber(
        data.energy_use_intensity,
        "Energy use intensity"
      ),

      historical_consumption: optionalNumber(
        data.historical_consumption,
        "Historical consumption"
      ),

      amount: optionalNumber(
        data.amount,
        "Amount before tax"
      ),

      tax_amount: optionalNumber(
        data.tax_amount,
        "Tax amount"
      ),

      invoice_reference:
        String(data.invoice_reference || "").trim(),

      currency: String(data.currency || "MYR").trim(),

      remarks: String(data.remarks || "").trim(),

      estimation_metadata:
        Array.isArray(data.estimation_metadata)
          ? data.estimation_metadata
          : [],

      approved_estimates:
        data.approved_estimates || {},
    },

    updatedBy: currentUser.uid,
    updatedAt: serverTimestamp(),

  });


  // Record draft-saving activity.

  batch.set(auditDocument, {

    userId: currentUser.uid,

    userRole: currentUser.role,

    action: "MONTHLY_BILL_DRAFT_SAVED",

    entityType: "monthlyElectricityBillDraft",

    entityId: data.ocr_document_id,

    details: {
      facilityId: data.facility_id,
      ocrDocumentId: data.ocr_document_id,
      billingFrequency: "monthly",
    },

    createdAt: serverTimestamp(),

  });


  await batch.commit();

  return {
    success: true,

    status: "draft",

    ocr_document_id: data.ocr_document_id,

    facility_id: data.facility_id,

    message: "Monthly electricity bill draft saved successfully.",
  };
}


// ==========================================
// SAVE APPROVED MONTHLY BILL
// ==========================================

/**
 * Save a complete and approved monthly electricity bill.
 *
 * Creates:
 * 1. energy_data document
 * 2. cost_data document
 * 3. auditLogs document
 *
 * All records are saved in one Firestore batch.
 *
 * Incomplete monthly bills must be saved as drafts instead.
 *
 * Estimated values require explicit approval.
 */

export async function createMonthlyBillRecords(
  data,
  currentUser
) {

  // ----------------------------------------
  // 1. AUTHENTICATION
  // ----------------------------------------

  validateUser(currentUser);


  // ----------------------------------------
  // 2. ESSENTIAL VALIDATION
  // ----------------------------------------

  if (!data?.facility_id) {
    throw new Error("Facility ID is required.");
  }

  if (data.billing_frequency !== "monthly") {
    throw new Error(
      "Only monthly billing is supported."
    );
  }


  // ----------------------------------------
  // 3. VERIFY FACILITY
  // ----------------------------------------

  const facilityData = await validateFacility(
    data.facility_id
  );


  // ----------------------------------------
  // 4. VALIDATE MONTHLY BILL
  // ----------------------------------------

  const values = prepareMonthlyBill(
    data,
    facilityData
  );


  // ----------------------------------------
  // 5. CHECK ESTIMATION APPROVAL
  // ----------------------------------------

  const {
    estimates,
    approvals,
  } = validateEstimationApproval(data);


  // ----------------------------------------
  // 6. GENERATE DOCUMENT REFERENCES
  // ----------------------------------------

  const energyDocument = doc(energyRef);

  const costDocument = doc(costRef);

  const auditDocument = doc(auditRef);

  const energyId = energyDocument.id;

  const costId = costDocument.id;

  const batch = writeBatch(db);


  // ----------------------------------------
  // 7. APPROVAL METADATA
  // ----------------------------------------

  const approvalFields = {

    approval_status: "approved",

    approved_by: currentUser.uid,

    approved_at: serverTimestamp(),

    approved_estimates: approvals,

    estimation_metadata: estimates,

  };


  // ========================================
  // 8. ENERGY COLLECTION
  // ========================================

  batch.set(energyDocument, {

    energy_id: energyId,

    record_type: "monthly_bill",

    facility_id: data.facility_id,

    record_date: values.billingEnd,

    billing_period_start: values.billingStart,

    billing_period_end: values.billingEnd,

    billing_frequency: "monthly",

    electricity_consumption_kwh:
      values.consumption,

    peak_demand_kw:
      values.demand,

    energy_use_intensity:
      values.eui,

    historical_consumption:
      values.historicalConsumption,

    invoice_reference:
      values.invoiceReference,

    currency:
      values.currency,

    source: "monthly_electricity_bill",

    source_document_id:
      data.ocr_document_id || null,

    ...approvalFields,

    created_by: currentUser.uid,

    created_at: serverTimestamp(),

    updated_by: currentUser.uid,

    updated_at: serverTimestamp(),

  });


  // ========================================
  // 9. COST COLLECTION
  // ========================================

  batch.set(costDocument, {

    cost_id: costId,

    record_type: "monthly_bill",

    facility_id: data.facility_id,

    energy_id: energyId,

    record_date: values.billingEnd,

    billing_period_start: values.billingStart,

    billing_period_end: values.billingEnd,

    billing_frequency: "monthly",

    electricity_cost:
      values.electricityCost,

    cost_per_kwh:
      values.costPerKwh,

    amount_before_tax:
      values.amount,

    tax_amount:
      values.taxAmount,

    total_amount:
      values.electricityCost,

    currency:
      values.currency,

    invoice_reference:
      values.invoiceReference,

    remarks:
      values.remarks,

    source: "monthly_electricity_bill",

    source_document_id:
      data.ocr_document_id || null,

    ...approvalFields,

    created_by: currentUser.uid,

    created_at: serverTimestamp(),

    updated_by: currentUser.uid,

    updated_at: serverTimestamp(),

  });


  // ========================================
  // 10. AUDIT LOG
  // ========================================

  batch.set(auditDocument, {

    userId: currentUser.uid,

    userRole: currentUser.role,

    action: "MONTHLY_BILL_APPROVED_AND_SAVED",

    entityType: "monthlyElectricityBill",

    entityId: energyId,

    details: {

      facilityId: data.facility_id,

      energyId,

      costId,

      billingFrequency: "monthly",

      invoiceReference:
        values.invoiceReference,

      approvedEstimates: approvals,

      estimationCount: estimates.length,

    },

    createdAt: serverTimestamp(),

  });


  // ========================================
  // 11. UPDATE SOURCE OCR DOCUMENT
  // ========================================

  if (data.ocr_document_id) {

    const ocrDocument = doc(
      db,
      COLLECTIONS.OCR_DOCUMENTS,
      data.ocr_document_id
    );

    batch.update(ocrDocument, {

      status: "approved",

      reviewRequired: false,

      approvedBy: currentUser.uid,

      approvedAt: serverTimestamp(),

      updatedAt: serverTimestamp(),

      linkedEnergyId: energyId,

      linkedCostId: costId,

      // Clear the previous incomplete draft.
      draftData: null,

    });

  }


  // ========================================
  // 12. COMMIT ALL RECORDS
  // ========================================

  await batch.commit();


  // ========================================
  // 13. RETURN RESULT
  // ========================================

  return {

    success: true,

    status: "approved",

    energy_id: energyId,

    cost_id: costId,

    audit_id: auditDocument.id,

    facility_id: data.facility_id,

    billing_frequency: "monthly",

    record_date: values.billingEnd.toDate(),

  };

}
