
/**
 * EnergyLens - Simulation Service
 *
 * Purpose:
 * - Aggregate hourly energy consumption into monthly totals.
 * - Match monthly electricity cost records.
 * - Calculate hypothetical energy reduction scenarios.
 *
 * IMPORTANT:
 * This service performs calculations only.
 * It does not write to Firebase.
 */

// -------------------------------------
// DATE HELPERS
// -------------------------------------

function getValidDate(value) {
  if (!value) return null;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value.toDate === "function") {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function getRecordMonth(record) {
  if (
    typeof record?.month === "string" &&
    /^\d{4}-\d{2}$/.test(record.month)
  ) {
    return record.month;
  }

  const date = getValidDate(
    record?.record_date ?? record?.timestamp
  );

  if (!date) return null;

  return `${date.getFullYear()}-${String(
    date.getMonth() + 1
  ).padStart(2, "0")}`;
}

function getNumericValue(value) {
  const number = Number(value);

  return Number.isFinite(number) && number >= 0
    ? number
    : null;
}

// -------------------------------------
// ENERGY AGGREGATION
// -------------------------------------

export function calculateMonthlyEnergyBaseline(
  energyRecords,
  facilityId,
  selectedMonth
) {
  if (!Array.isArray(energyRecords)) {
    throw new Error("Energy records must be an array.");
  }

  if (!facilityId || !selectedMonth) {
    throw new Error(
      "Facility and reporting month are required."
    );
  }

  const matchingRecords = energyRecords.filter(
    (record) =>
      String(record.facility_id) === String(facilityId) &&
      getRecordMonth(record) === selectedMonth
  );

  // Avoid counting duplicate Firestore records.
  const uniqueRecords = new Map();

  matchingRecords.forEach((record, index) => {
    const id = record.energy_id || record.id;

    const uniqueKey = id
      ? String(id)
      : `${getRecordMonth(record)}-${index}`;

    if (!uniqueRecords.has(uniqueKey)) {
      uniqueRecords.set(uniqueKey, record);
    }
  });

  const records = [...uniqueRecords.values()];

  if (records.length === 0) {
    return {
      available: false,
      facilityId,
      month: selectedMonth,
      baselineKwh: 0,
      recordCount: 0,
      message: "No energy records found for this month.",
    };
  }

  let baselineKwh = 0;
  let invalidRecordCount = 0;

  records.forEach((record) => {
    const consumption = getNumericValue(
      record.electricity_consumption_kwh
    );

    if (consumption === null) {
      invalidRecordCount += 1;
      return;
    }

    baselineKwh += consumption;
  });

  if (baselineKwh <= 0) {
    return {
      available: false,
      facilityId,
      month: selectedMonth,
      baselineKwh: 0,
      recordCount: records.length,
      invalidRecordCount,
      message: "No valid energy consumption values found.",
    };
  }

  return {
    available: true,
    facilityId,
    month: selectedMonth,
    baselineKwh,
    recordCount: records.length,
    invalidRecordCount,
    message: "Energy baseline calculated successfully.",
  };
}

// -------------------------------------
// MONTHLY COST MATCHING
// -------------------------------------

export function findMonthlyCostBaseline(
  costRecords,
  facilityId,
  selectedMonth,
  selectedCostRecordId = null
) {
  if (!Array.isArray(costRecords)) {
    throw new Error("Cost records must be an array.");
  }

  let matchingRecords = costRecords.filter(
    (record) =>
      String(record.facility_id) === String(facilityId) &&
      getRecordMonth(record) === selectedMonth
  );

  if (selectedCostRecordId) {
    matchingRecords = matchingRecords.filter(
      (record) =>
        String(record.cost_id || record.id) ===
        String(selectedCostRecordId)
    );
  }

  if (matchingRecords.length === 0) {
    return {
      available: false,
      message: "No matching monthly cost record found.",
    };
  }

  // Never silently select between different tariff scenarios.
  if (matchingRecords.length > 1) {
    return {
      available: false,
      requiresSelection: true,
      candidates: matchingRecords,
      message:
        "Multiple monthly cost records exist. Select the appropriate tariff scenario.",
    };
  }

  const record = matchingRecords[0];

  const cost = getNumericValue(
    record.total_electricity_cost_rm ??
    record.electricity_cost
  );

  if (cost === null) {
    return {
      available: false,
      message: "The monthly electricity cost is invalid.",
    };
  }

  return {
    available: true,
    costRecord: record,
    baselineCost: cost,
    monthlyEnergyKwh: getNumericValue(
      record.monthly_energy_kwh
    ),
    costPerKwh: getNumericValue(
      record.cost_per_kwh
    ),
    isTestData: record.is_test_data === true,
    dataType: record.data_type || "Unspecified",
    tariffType: record.tariff_type || "Unspecified",
    message: "Monthly cost record retrieved successfully.",
  };
}

// -------------------------------------
// SCENARIO CALCULATION
// -------------------------------------

export function calculateEnergySimulation({
  energyRecords,
  costRecords,
  facilityId,
  selectedMonth,
  reductionPercent,
  costRecordId = null,
}) {
  const reduction = Number(reductionPercent);

  if (
    !Number.isFinite(reduction) ||
    reduction < 0 ||
    reduction > 50
  ) {
    throw new Error(
      "Reduction target must be between 0% and 50%."
    );
  }

  const energy = calculateMonthlyEnergyBaseline(
    energyRecords,
    facilityId,
    selectedMonth
  );

  if (!energy.available) {
    return {
      available: false,
      message: energy.message,
    };
  }

  const cost = findMonthlyCostBaseline(
    costRecords,
    facilityId,
    selectedMonth,
    costRecordId
  );

  if (!cost.available) {
    return {
      available: false,
      message: cost.message,
      requiresSelection: cost.requiresSelection || false,
      costCandidates: cost.candidates || [],
    };
  }

  const rate = reduction / 100;

  const energySaved = energy.baselineKwh * rate;
  const projectedEnergy = energy.baselineKwh - energySaved;

  // Proportional cost estimate.
  // Assumes electricity charges vary proportionally
  // with consumption. Fixed charges may not decrease.
  const estimatedCostSaved = cost.baselineCost * rate;
  const projectedCost =
    cost.baselineCost - estimatedCostSaved;

  const warnings = [];

  if (cost.isTestData) {
    warnings.push(
      "The selected electricity cost record is synthetic test data."
    );
  }

  if (energy.invalidRecordCount > 0) {
    warnings.push(
      `${energy.invalidRecordCount} energy records were excluded because their consumption values were invalid.`
    );
  }

  if (cost.monthlyEnergyKwh !== null) {
    const difference = Math.abs(
      cost.monthlyEnergyKwh - energy.baselineKwh
    );

    const tolerance = Math.max(
      0.01,
      energy.baselineKwh * 0.01
    );

    if (difference > tolerance) {
      warnings.push(
        "The monthly energy value in the cost record differs from the aggregated hourly energy records."
      );
    }
  }

  return {
    available: true,

    facilityId,
    month: selectedMonth,

    reductionPercent: reduction,

    baselineKwh: energy.baselineKwh,
    energySavedKwh: energySaved,
    projectedKwh: projectedEnergy,

    baselineCost: cost.baselineCost,
    estimatedCostSaved,
    projectedCost,

    recordCount: energy.recordCount,

    costRecordId:
      cost.costRecord.cost_id ||
      cost.costRecord.id ||
      null,

    isTestData: cost.isTestData,
    dataType: cost.dataType,
    tariffType: cost.tariffType,

    costCalculationMethod: "Proportional estimate",

    warnings,

    message: "Simulation calculated successfully.",
  };
}
