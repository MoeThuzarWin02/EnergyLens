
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

const energyRef = collection(db, COLLECTIONS.ENERGY_DATA);
const costRef = collection(db, COLLECTIONS.COST_DATA);
const facilityRef = collection(db, COLLECTIONS.FACILITIES);
const auditRef = collection(db, COLLECTIONS.AUDIT_LOGS);

const ALLOWED_ROLES = ["manager", "staff"];

function validateNumber(value, fieldName) {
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
    throw new Error(`${fieldName} must be a valid non-negative number.`);
  }

  return number;
}

function convertDate(value, fieldName) {
  if (!value) {
    throw new Error(`${fieldName} is required.`);
  }

  const date = value instanceof Date
    ? value
    : new Date(value);

  if (Number.isNaN(date.getTime())) {
    throw new Error(`${fieldName} is invalid.`);
  }

  return Timestamp.fromDate(date);
}

function prepareMonthlyBill(data, facilityData) {
  const billingStart = convertDate(data.billing_start, "Billing period start");
  const billingEnd = convertDate(data.billing_end, "Billing period end");

  if (billingStart.toMillis() > billingEnd.toMillis()) {
    throw new Error("Billing start date cannot be after billing end date.");
  }

  const consumption = validateNumber(
    data.electricity_consumption_kwh,
    "Electricity consumption"
  );
  if (consumption <= 0) {
    throw new Error("Electricity consumption must be greater than zero.");
  }

  const demand = validateNumber(data.peak_demand_kw, "Peak demand");

  // EUI is derived from consumption and the registered facility area
  // when the user has not supplied an explicit value.
  const facilitySize = Number(facilityData.facilitySize);
  const eui =
    data.energy_use_intensity === "" ||
    data.energy_use_intensity === null ||
    data.energy_use_intensity === undefined
      ? (
          Number.isFinite(facilitySize) && facilitySize > 0
            ? Number((consumption / facilitySize).toFixed(4))
            : null
        )
      : validateNumber(data.energy_use_intensity, "Energy use intensity");

  if (eui === null) {
    throw new Error(
      "Energy use intensity cannot be calculated. Check facility size or enter EUI."
    );
  }

  // Historical consumption must come from actual facility history
  // or a value manually entered and confirmed by Staff.
  const historicalConsumption = validateNumber(
    data.historical_consumption,
    "Historical consumption"
  );
  const electricityCost = validateNumber(
    data.electricity_cost,
    "Total electricity bill amount"
  );
  const amount = validateNumber(data.amount, "Bill amount before tax");
  const taxAmount = validateNumber(data.tax_amount, "Tax amount");

  const invoiceReference = String(data.invoice_reference || "").trim();
  if (!invoiceReference) {
    throw new Error("Invoice / reference number is required.");
  }

  const currency = String(data.currency || "").trim();
  if (!currency) {
    throw new Error("Currency is required.");
  }

  return {
    billingStart,
    billingEnd,
    consumption,
    demand,
    eui,
    historicalConsumption,
    electricityCost,
    amount,
    taxAmount,
    currency,
    invoiceReference,
    remarks: String(data.remarks || ""),
    costPerKwh: Number((electricityCost / consumption).toFixed(6)),
  };
}

/**
 * Save an approved monthly electricity bill.
 *
 * Creates linked energy_data and cost_data documents plus
 * an immutable auditLogs entry in one Firestore write batch.
 *
 * Estimated values are saved ONLY after explicit staff/manager approval.
 */
export async function createMonthlyBillRecords(
  data,
  currentUser
) {
  if (!ALLOWED_ROLES.includes(currentUser?.role)) {
    throw new Error(
      "Only Managers and Staff can save monthly bill records."
    );
  }

  if (!currentUser?.uid) {
    throw new Error("Authenticated user is required.");
  }

  if (!data?.facility_id) {
    throw new Error("Facility ID is required.");
  }

  if (data.billing_frequency !== "monthly") {
    throw new Error("Only monthly billing is supported.");
  }

  // Verify facility exists.
  const facilityDocument = doc(
    facilityRef,
    data.facility_id
  );

  const facilitySnapshot = await getDoc(facilityDocument);

  if (!facilitySnapshot.exists()) {
    throw new Error("Selected facility does not exist.");
  }

  const facilityData = facilitySnapshot.data();

  if (facilityData.active !== true) {
    throw new Error("Selected facility is inactive.");
  }

  const values = prepareMonthlyBill(data, facilityData);

  // Every estimated field must have explicit Staff/Manager approval.
  const estimates = Array.isArray(data.estimation_metadata)
    ? data.estimation_metadata
    : [];
  const approvals = data.approved_estimates || {};
  const unapproved = estimates.filter(
    (estimate) =>
      estimate?.requires_approval !== false &&
      approvals[estimate.field] !== true
  );

  if (unapproved.length > 0) {
    throw new Error(
      `Approval is required for: ${unapproved.map((item) => item.field).join(", ")}.`
    );
  }

  // Generate both document references before saving.
  const energyDocument = doc(energyRef);
  const costDocument = doc(costRef);

  const energyId = energyDocument.id;
  const costId = costDocument.id;

  const auditDocument = doc(auditRef);
  const batch = writeBatch(db);

  const approvalFields = {
    approval_status: "approved",
    approved_by: currentUser.uid,
    approved_at: serverTimestamp(),
    approved_estimates: approvals,
    estimation_metadata: estimates,
  };

  // ENERGY COLLECTION
  batch.set(energyDocument, {
    energy_id: energyId,
    record_type: "monthly_bill",
    facility_id: data.facility_id,
    record_date: values.billingEnd,
    billing_period_start: values.billingStart,
    billing_period_end: values.billingEnd,
    billing_frequency: "monthly",
    electricity_consumption_kwh: values.consumption,
    peak_demand_kw: values.demand,
    energy_use_intensity: values.eui,
    historical_consumption: values.historicalConsumption,
    invoice_reference: values.invoiceReference,
    currency: values.currency,
    source: "monthly_electricity_bill",
    source_document_id: data.ocr_document_id || null,
    ...approvalFields,
    created_by: currentUser.uid,
    created_at: serverTimestamp(),
    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  });

  // COST COLLECTION
  batch.set(costDocument, {
    cost_id: costId,
    record_type: "monthly_bill",
    facility_id: data.facility_id,
    energy_id: energyId,
    record_date: values.billingEnd,
    billing_period_start: values.billingStart,
    billing_period_end: values.billingEnd,
    billing_frequency: "monthly",
    electricity_cost: values.electricityCost,
    cost_per_kwh: values.costPerKwh,
    amount_before_tax: values.amount,
    tax_amount: values.taxAmount,
    total_amount: values.electricityCost,
    currency: values.currency,
    invoice_reference: values.invoiceReference,
    remarks: values.remarks,
    source: "monthly_electricity_bill",
    source_document_id: data.ocr_document_id || null,
    ...approvalFields,
    created_by: currentUser.uid,
    created_at: serverTimestamp(),
    updated_by: currentUser.uid,
    updated_at: serverTimestamp(),
  });

  // Immutable audit event for this monthly bill submission.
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
      invoiceReference: values.invoiceReference,
      approvedEstimates: approvals,
      estimationCount: estimates.length,
    },
    createdAt: serverTimestamp(),
  });

  // Mark the source OCR document approved and link it to the saved records.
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
    });
  }

  // Energy, cost and audit documents succeed together or fail together.
  await batch.commit();

  return {
    success: true,
    energy_id: energyId,
    cost_id: costId,
    audit_id: auditDocument.id,
    facility_id: data.facility_id,
    billing_frequency: "monthly",
    record_date: values.billingEnd.toDate(),
  };
}
