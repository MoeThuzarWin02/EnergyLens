import {
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

const tariffRef = collection(db, COLLECTIONS.TARIFF_DATA);

const REQUIRED_TARIFF_MONTHS = 12;
const EPSILON = 1e-12;

function asNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function normalizeVoltageLevel(value) {
  if (typeof value !== "string") return null;

  const normalized = value
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();

  if (
    normalized === "HV" ||
    normalized === "HIGH" ||
    normalized.includes("HIGH VOLTAGE")
  ) {
    return "High Voltage";
  }

  if (
    normalized === "MV" ||
    normalized === "MEDIUM" ||
    normalized.includes("MEDIUM VOLTAGE")
  ) {
    return "Medium Voltage";
  }

  if (
    normalized === "LV" ||
    normalized === "LOW" ||
    normalized.includes("LOW VOLTAGE")
  ) {
    return "Low Voltage";
  }

  return null;
}

function getFacilityId(facility) {
  return String(
    facility.facilityId ||
    facility.facility_id ||
    facility.id ||
    ""
  );
}

function getFacilityName(facility, facilityId) {
  return (
    facility.facilityName ||
    facility.facility_name ||
    facility.name ||
    facilityId
  );
}

function getFloorArea(facility) {
  return asNumber(
    facility.floor_area_m2 ??
    facility.floorAreaM2 ??
    facility.facilitySize ??
    facility.facility_size
  );
}

function getEUI(facility, floorArea) {
  const storedEUI = asNumber(
    facility.eui_kwh_m2_year ??
    facility.euiKwhM2Year ??
    facility.energy_use_intensity ??
    facility.eui
  );

  if (storedEUI !== null && storedEUI > 0) {
    return storedEUI;
  }

  const annualEnergy = asNumber(
    facility.annual_energy_kwh ?? facility.annualEnergyKwh
  );

  if (annualEnergy !== null && annualEnergy > 0 && floorArea > 0) {
    return annualEnergy / floorArea;
  }

  return null;
}

function getMonthlyTariffCost(record) {
  const total = asNumber(
    record.total_electricity_cost_rm ?? record.totalElectricityCostRm
  );

  if (total !== null) return total;

  const components = [
    record.energy_charge_rm,
    record.capacity_charge_rm,
    record.network_charge_rm,
    record.retail_charge_rm,
  ].map(asNumber);

  if (components.every((value) => value === null)) {
    return null;
  }

  return components.reduce(
    (sum, value) => sum + (value ?? 0),
    0
  );
}


function getPeakDemandKw(tariffRows, energyByFacility) {
  const ABNORMAL_OCR_RECORD_ID = "xMbReWwiRWbofvSo7bck";

  // 1. Exclude the abnormal OCR billing-period record.
  const validEnergyRecords = (energyByFacility || []).filter(
    (record) =>
      record.energy_id !== ABNORMAL_OCR_RECORD_ID &&
      record.id !== ABNORMAL_OCR_RECORD_ID
  );

  // 2. Prefer estimated peak demand from General tariff records.
  const tariffPeaks = (tariffRows || [])
    .map((row) => asNumber(row.estimated_peak_kw))
    .filter((value) => value !== null && value > 0);

  if (tariffPeaks.length > 0) {
    return {
      value: Math.max(...tariffPeaks),
      source: "estimated_peak_kw from General tariff records",
    };
  }

  // 3. Use explicitly recorded peak demand when available.
  const recordedPeaks = validEnergyRecords
    .map((record) => asNumber(record.peak_demand_kw))
    .filter((value) => value !== null && value > 0);

  if (recordedPeaks.length > 0) {
    return {
      value: Math.max(...recordedPeaks),
      source: "recorded peak_demand_kw from energy records",
    };
  }

  // 4. Restore the original hourly energy fallback.
  // One-hour kWh readings can serve as average kW proxies.
  const hourlyPeaks = validEnergyRecords
    .map((record) =>
      asNumber(
        record.electricity_consumption_kwh ??
        record.facility_energy_kwh
      )
    )
    .filter((value) => value !== null && value > 0);

  if (hourlyPeaks.length > 0) {
    return {
      value: Math.max(...hourlyPeaks),
      source: "maximum hourly energy reading (kW proxy)",
    };
  }

  // 5. No valid peak-demand information.
  return {
    value: null,
    source: null,
  };
}

function calculateEntropyWeights(matrix, criteria) {
  const alternativeCount = matrix.length;
  const entropyConstant = 1 / Math.log(alternativeCount);

  const divergences = criteria.map((criterion) => {
    const values = matrix.map((row) => row[criterion.key]);
    const sum = values.reduce((total, value) => total + value, 0);

    if (sum <= EPSILON) return 0;

    const entropy = -entropyConstant * values.reduce((total, value) => {
      const proportion = value / sum;
      return proportion > 0
        ? total + proportion * Math.log(proportion)
        : total;
    }, 0);

    return Math.max(0, 1 - entropy);
  });

  const divergenceTotal = divergences.reduce(
    (total, value) => total + value,
    0
  );

  // If every criterion has effectively identical values, entropy cannot
  // distinguish their information content. Use equal weights transparently.
  if (divergenceTotal <= EPSILON) {
    return criteria.map((criterion) => ({
      ...criterion,
      weight: 1 / criteria.length,
      divergence: 0,
      weightingNote: "Equal weight: no meaningful variation across alternatives",
    }));
  }

  return criteria.map((criterion, index) => ({
    ...criterion,
    weight: divergences[index] / divergenceTotal,
    divergence: divergences[index],
    weightingNote: "Entropy-derived objective weight",
  }));
}

function runTOPSIS(matrix, weightedCriteria) {
  const normalizedRows = matrix.map((row) => ({ ...row }));

  const denominators = Object.fromEntries(
    weightedCriteria.map((criterion) => [
      criterion.key,
      Math.sqrt(
        matrix.reduce(
          (sum, row) => sum + row[criterion.key] ** 2,
          0
        )
      ),
    ])
  );

  const weightedRows = normalizedRows.map((row) => {
    const result = {};

    weightedCriteria.forEach((criterion) => {
      const denominator = denominators[criterion.key];
      const normalizedValue = denominator > EPSILON
        ? row[criterion.key] / denominator
        : 0;

      result[criterion.key] = normalizedValue * criterion.weight;
    });

    return result;
  });

  const positiveIdeal = {};
  const negativeIdeal = {};

  weightedCriteria.forEach((criterion) => {
    const values = weightedRows.map((row) => row[criterion.key]);

    if (criterion.direction === "benefit") {
      positiveIdeal[criterion.key] = Math.max(...values);
      negativeIdeal[criterion.key] = Math.min(...values);
    } else {
      positiveIdeal[criterion.key] = Math.min(...values);
      negativeIdeal[criterion.key] = Math.max(...values);
    }
  });

  const rankings = matrix.map((row, index) => {
    const positiveDistance = Math.sqrt(
      weightedCriteria.reduce((sum, criterion) => {
        const difference =
          weightedRows[index][criterion.key] - positiveIdeal[criterion.key];
        return sum + difference ** 2;
      }, 0)
    );

    const negativeDistance = Math.sqrt(
      weightedCriteria.reduce((sum, criterion) => {
        const difference =
          weightedRows[index][criterion.key] - negativeIdeal[criterion.key];
        return sum + difference ** 2;
      }, 0)
    );

    const distanceTotal = positiveDistance + negativeDistance;
    const rci = distanceTotal > EPSILON
      ? negativeDistance / distanceTotal
      : 0.5;

    return {
      facilityId: row.facilityId,
      facilityName: row.facilityName,
      voltageLevel: row.voltageLevel,
      voltageField: row.voltageField,
      floorAreaM2: row.floorAreaM2,
      euiKwhM2Year: row.eui_kwh_m2_year,
      generalTariffAnnualCostRm: row.general_tariff_annual_cost_rm,
      generalTariffCostRmM2Year: row.general_tariff_cost_rm_m2_year,
      peakDemandKw: row.peak_demand_kw,
      peakDemandIntensityKwM2: row.peak_demand_kw_m2,
      peakDemandSource: row.peakDemandSource,
      tariffMonths: row.tariffMonths,
      positiveDistance,
      negativeDistance,
      rci,
      score: rci,
    };
  });

  return {
    rankings,
    positiveIdeal,
    negativeIdeal,
  };
}

// Read General tariff scenarios one facility at a time.
// IMPORTANT: Firestore rules require every scoped record query to constrain
// facility_id. A collection-wide query filtered only by tariff_type is denied
// for Analyst users by the project's canReadScopedRecord() rule.

export async function getGeneralTariffRecords(facilities = []) {
  if (!Array.isArray(facilities)) {
    throw new Error("Facilities must be supplied as an array.");
  }

  const facilityIds = [
    ...new Set(facilities.map(getFacilityId).filter(Boolean)),
  ];

  if (!facilityIds.length) {
    return [];
  }

  const snapshots = await Promise.all(
    facilityIds.map(async (facilityId) => {
      try {
        const facilityTariffQuery = query(
          tariffRef,
          where("facility_id", "==", facilityId),
          where("tariff_type", "==", "General")
        );

        return await getDocs(facilityTariffQuery);
      } catch (error) {
        console.error(
          `Failed to read General tariff records for facility ${facilityId}:`,
          error
        );

        throw new Error(
          `Unable to read General tariff records for ${facilityId}: ${
            error?.message || "Permission denied or query failed."
          }`
        );
      }
    })
  );

  // Combine all facility tariff records
  return snapshots.flatMap((snapshot) =>
  snapshot.docs
    .filter(
      (item) => !item.id.startsWith("TEST_TARIFF_")
    )
    .map((item) => ({
      ...item.data(),
      tariff_doc_id: item.id,
    }))
);
}


// Pure calculation function: it does not write to Firestore.
export function calculateTOPSIS({
  facilities = [],
  energyRecords = [],
  tariffRecords = [],
  voltageScenario,
}) {
  const selectedVoltage = normalizeVoltageLevel(voltageScenario);

  if (!selectedVoltage) {
    throw new Error(
      "A valid voltage scenario must be selected."
    );
  }
  if (!Array.isArray(facilities) || !Array.isArray(energyRecords) || !Array.isArray(tariffRecords)) {
    throw new Error("TOPSIS inputs must be arrays.");
  }

  const energyByFacility = new Map();

  energyRecords.forEach((record) => {
    const facilityId = String(record.facility_id || record.facilityId || "");
    if (!facilityId) return;

    if (!energyByFacility.has(facilityId)) {
      energyByFacility.set(facilityId, []);
    }

    energyByFacility.get(facilityId).push(record);
  });

  const eligibleRows = [];
  const excludedFacilities = [];

  facilities.forEach((facility) => {
    const facilityId = getFacilityId(facility);
    const facilityName = getFacilityName(facility, facilityId);

    if (!facilityId) {
      excludedFacilities.push({ facilityId: "Unknown", facilityName, reason: "Facility ID is missing." });
      return;
    }

    if (facility.active === false) {
      return;
    }

    const area = getFloorArea(facility);
    if (area === null || area <= 0) {
      excludedFacilities.push({ facilityId, facilityName, reason: "Valid floor_area_m2 / facilitySize is missing." });
      return;
    }

    const eui = getEUI(facility, area);
    if (eui === null || eui <= 0) {
      excludedFacilities.push({ facilityId, facilityName, reason: "Valid annual EUI is missing." });
      return;
    }

    // Voltage is selected from the tariff scenario,
    // not retrieved from the facilities document.

    const voltageLevel = selectedVoltage;

    const selectedTariffRows = tariffRecords.filter(
        (record) =>
            String(record.facility_id || "") === facilityId &&
            normalizeVoltageLevel(record.voltage_level) ===
            selectedVoltage &&
            String(record.tariff_type || "")
            .trim()
            .toLowerCase() === "general"
        );

    
const monthGroups = new Map();

selectedTariffRows.forEach((record) => {
  const month = String(record.month || "").slice(0, 7);

  if (!month) return;

  if (!monthGroups.has(month)) {
    monthGroups.set(month, []);
  }

  monthGroups.get(month).push(record);
});

// Check for duplicate monthly records
const duplicateMonthEntries = [...monthGroups.entries()]
  .filter(([, rows]) => rows.length > 1);

if (duplicateMonthEntries.length > 0) {
  const details = duplicateMonthEntries.map(
    ([month, rows]) => ({
      month,
      documentIds: rows.map(
        (row) => row.tariff_doc_id || "Unknown"
      ),
    })
  );

  excludedFacilities.push({
    facilityId,
    facilityName,
    reason: `Duplicate General tariff documents found for ${selectedVoltage}: ${
      details.map(
        (item) =>
          `${item.month}: ${item.documentIds.join(", ")}`
      ).join("; ")
    }.`,
  });

  return;
}

// Build monthly map
const monthMap = new Map(
  [...monthGroups.entries()].map(
    ([month, rows]) => [month, rows[0]]
  )
);

if (monthMap.size !== REQUIRED_TARIFF_MONTHS) {
  excludedFacilities.push({
    facilityId,
    facilityName,
    reason: `Expected ${REQUIRED_TARIFF_MONTHS} General tariff months for ${selectedVoltage}; found ${monthMap.size}.`,
  });

  return;
}

const monthlyRows = [...monthMap.values()].sort(
  (a, b) => String(a.month).localeCompare(String(b.month))
);

    const monthlyCosts = monthlyRows.map(getMonthlyTariffCost);
    if (monthlyCosts.some((value) => value === null || value < 0)) {
      excludedFacilities.push({
        facilityId,
        facilityName,
        reason: "One or more General tariff months are missing valid charge components.",
      });
      return;
    }

    const annualGeneralTariffCost = monthlyCosts.reduce(
      (sum, value) => sum + value,
      0
    );

    if (annualGeneralTariffCost <= 0) {
      excludedFacilities.push({ facilityId, facilityName, reason: "Annual General tariff cost is zero or invalid." });
      return;
    }

    const energyForFacility = energyByFacility.get(facilityId) || [];
    const peakDemand = getPeakDemandKw(monthlyRows, energyForFacility);

    if (peakDemand.value === null || peakDemand.value <= 0) {
      excludedFacilities.push({ facilityId, facilityName, reason: "Peak demand is unavailable in tariff and hourly energy records." });
      return;
    }

    eligibleRows.push({
      facilityId,
      facilityName,
      voltageLevel: selectedVoltage,
      voltageField: "Selected tariff scenario",
      floorAreaM2: area,
      eui_kwh_m2_year: eui,
      general_tariff_annual_cost_rm: annualGeneralTariffCost,
      general_tariff_cost_rm_m2_year: annualGeneralTariffCost / area,
      peak_demand_kw: peakDemand.value,
      peak_demand_kw_m2: peakDemand.value / area,
      peakDemandSource: peakDemand.source,
      tariffMonths: [...monthMap.keys()].sort(),
    });
  });

  
if (eligibleRows.length < 2) {
  return {
    rankings: [],
    decisionMatrix: [],
    weights: [],
    criteria: [],
    excludedFacilities,
    eligibleFacilityCount: eligibleRows.length,
    voltageScenario: selectedVoltage,
    criteriaCount: 3,
    averageRCI: null,
    bestFacility: null,
    positiveIdeal: {},
    negativeIdeal: {},
    period: null,
    message:
      "At least two eligible facilities with complete data are required to calculate TOPSIS.",
    methodology:
      "Entropy weighting + vector-normalized TOPSIS; all three criteria are cost criteria (lower is better).",
  };
}

  const criteria = [
    {
      key: "eui_kwh_m2_year",
      label: "Energy Use Intensity (EUI)",
      unit: "kWh/m²/year",
      direction: "cost",
    },
    {
      key: "general_tariff_cost_rm_m2_year",
      label: "General Tariff Cost Intensity",
      unit: "RM/m²/year",
      direction: "cost",
    },
    {
      key: "peak_demand_kw_m2",
      label: "Peak Demand Intensity",
      unit: "kW/m²",
      direction: "cost",
    },
  ];

  const entropyWeights = calculateEntropyWeights(eligibleRows, criteria);
  const topsisResult = runTOPSIS(eligibleRows, entropyWeights);

  const rankings = topsisResult.rankings
    .sort((a, b) => b.rci - a.rci)
    .map((row, index) => ({ ...row, rank: index + 1 }));

  const allMonths = eligibleRows.flatMap((row) => row.tariffMonths);
  const uniqueMonths = [...new Set(allMonths)].sort();

  return {
    rankings,
    weights: entropyWeights.map((item) => ({
      key: item.key,
      label: item.label,
      unit: item.unit,
      direction: item.direction,
      weight: item.weight,
      weightPercent: item.weight * 100,
      divergence: item.divergence,
      weightingNote: item.weightingNote,
    })),
    excludedFacilities,
    eligibleFacilityCount: rankings.length,
    criteriaCount: criteria.length,
    averageRCI: rankings.reduce((sum, row) => sum + row.rci, 0) / rankings.length,
    bestFacility: rankings[0],
    positiveIdeal: topsisResult.positiveIdeal,
    negativeIdeal: topsisResult.negativeIdeal,
    period: uniqueMonths.length
      ? `${uniqueMonths[0]} to ${uniqueMonths[uniqueMonths.length - 1]}`
      : null,
    criteria,
    decisionMatrix: eligibleRows.map((row) => ({
      facilityId: row.facilityId,
      facilityName: row.facilityName,
      voltageLevel: row.voltageLevel,
      eui_kwh_m2_year: row.eui_kwh_m2_year,
      general_tariff_cost_rm_m2_year: row.general_tariff_cost_rm_m2_year,
      peak_demand_kw_m2: row.peak_demand_kw_m2,
    })),
    methodology: "Entropy weighting + vector-normalized TOPSIS; all three criteria are cost criteria (lower is better).",
  };
}
