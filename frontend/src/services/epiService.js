
import { getEnergyLensFacilities } from "./facilityService";


const NORMALISED_HOURS = 2000;

const REPORTING_PERIOD = {
  start: "2025-07",
  end: "2026-06",
};

// EnergyLens working benchmarks.
// Values are provisional until official applicability
// and source documentation have been verified.
const EPI_BENCHMARKS = [
  {
    match: /office/i,
    value: 128,
    label: "Office",
    provisional: false,
  },
  {
    match: /mall|retail|commercial/i,
    value: 154,
    label: "Retail / Mall",
    provisional: false,
  },
  {
    match: /hotel|lodging|residential/i,
    value: 173,
    label: "Hotel / Lodging",
    provisional: false,
  },
  {
    match: /education|school/i,
    value: 128,
    label: "Education",
    provisional: false,
  },
  {
    match: /health|hospital/i,
    value: 230,
    label: "Healthcare",
    provisional: false,
  },
  {
    match: /manufacturing|industrial/i,
    value: 180,
    label: "Manufacturing / Industrial",
    provisional: true,
  },
  {
    match: /government|public services/i,
    value: 180,
    label: "Government / Public Services",
    provisional: true,
  },
  {
    match: /technology|science/i,
    value: 180,
    label: "Technology / Science",
    provisional: true,
  },
  {
    match: /convention|entertainment|public assembly/i,
    value: 180,
    label: "Convention / Public Assembly",
    provisional: true,
  },
];

// Building classification.
function getBenchmark(type = "") {
  return (
    EPI_BENCHMARKS.find((item) =>
      item.match.test(type)
    ) || null
  );
}

// Performance rating.
function getRating(score) {
  if (score >= 125) return "Excellent";
  if (score >= 100) return "Good";
  if (score >= 75) return "Moderate";

  return "Needs Improvement";
}

// Explain performance relative to benchmark.
function getRatingDescription(score) {
  if (score >= 125) {
    return "At least 20% better than benchmark.";
  }

  if (score >= 100) {
    return "Meets or exceeds benchmark.";
  }

  if (score >= 75) {
    return "Below benchmark; improvement recommended.";
  }

  return "Significantly below benchmark.";
}

// Main EPI calculation.
export async function calculateEPI() {
  const facilities = await getEnergyLensFacilities();

  const results = [];
  const excluded = [];

  for (const facility of facilities) {
    const facilityId = facility.facilityId;

    const facilityName =
      facility.facilityName ||
      facility.facility_name ||
      "Unnamed Facility";

    const facilityType =
      facility.facilityType ||
      facility.facility_type ||
      "";

    // STEP 1: Validate floor area.
    const floorArea = Number(
      facility.floor_area_m2 ??
      facility.facilitySize
    );

    if (!Number.isFinite(floorArea) || floorArea <= 0) {
      excluded.push({
        facilityId,
        facilityName,
        reason: "Valid floor area is missing.",
      });

      continue;
    }

    // STEP 2: Retrieve verified annual consumption.
    const annualConsumption = Number(
      facility.annual_energy_kwh
    );

    if (
      !Number.isFinite(annualConsumption) ||
      annualConsumption <= 0
    ) {
      excluded.push({
        facilityId,
        facilityName,
        reason: "Valid annual energy consumption is missing.",
      });

      continue;
    }

    // STEP 3: Calculate actual EUI.
    const actualEUI =
      annualConsumption / floorArea;

    // STEP 4: Validate reference EUI.
    const referenceEUI = Number(
      facility.eui_kwh_m2_year
    );

    if (
      !Number.isFinite(referenceEUI) ||
      referenceEUI <= 0
    ) {
      excluded.push({
        facilityId,
        facilityName,
        reason: "Reference EUI is missing.",
      });

      continue;
    }

    const differencePercent =
      Math.abs(actualEUI - referenceEUI) /
      referenceEUI * 100;

    if (differencePercent > 1) {
      excluded.push({
        facilityId,
        facilityName,
        reason: "Calculated EUI does not match reference EUI.",
      });

      continue;
    }

    // STEP 5: Identify building-specific benchmark.
    const benchmark = getBenchmark(facilityType);

    if (!benchmark) {
      excluded.push({
        facilityId,
        facilityName,
        reason: `No benchmark mapping available for ${facilityType}.`,
      });

      continue;
    }

    // STEP 6: Normalise operating hours.
    const storedHours = Number(
      facility.operating_hours_per_year ??
      facility.operatingHoursPerYear
    );

    const hasValidOperatingHours =
      Number.isFinite(storedHours) &&
      storedHours > 0 &&
      storedHours <= 8760;

    const operatingHours =
      hasValidOperatingHours
        ? storedHours
        : NORMALISED_HOURS;

    const normalisedEUI =
      actualEUI *
      (NORMALISED_HOURS / operatingHours);

    // STEP 7: Calculate EPI.
    const epiScore =
      (benchmark.value / normalisedEUI) * 100;

    if (!Number.isFinite(epiScore) || epiScore <= 0) {
      excluded.push({
        facilityId,
        facilityName,
        reason: "Unable to calculate a valid EPI score.",
      });

      continue;
    }

    // STEP 8: Prepare results.
    const rating = getRating(epiScore);

    results.push({
      facilityId,
      facilityName,
      facilityType,

      floorArea,
      annualConsumption,

      actualEUI,
      referenceEUI,
      normalisedEUI,
      differencePercent,

      benchmarkEUI: benchmark.value,
      benchmarkCategory: benchmark.label,
      benchmarkProvisional: benchmark.provisional,

      operatingHours,
      operatingHoursAssumed: !hasValidOperatingHours,

      epiScore,
      rating,
      ratingDescription:
        getRatingDescription(epiScore),
    });
  }

  // Rank facilities from highest to lowest EPI.
  results.sort(
    (a, b) => b.epiScore - a.epiScore
  );

  return {
    results: results.map((item, index) => ({
      ...item,
      rank: index + 1,
    })),

    excluded,

    period: REPORTING_PERIOD,

    benchmarkSource:
      "EnergyLens working building benchmarks (provisional)",

    ratingGuide: [
      {
        rating: "Excellent",
        minimum: 125,
        description: "At least 20% better than benchmark.",
      },
      {
        rating: "Good",
        minimum: 100,
        description: "Meets or exceeds benchmark.",
      },
      {
        rating: "Moderate",
        minimum: 75,
        description: "Below benchmark.",
      },
      {
        rating: "Needs Improvement",
        minimum: 0,
        description: "Significantly below benchmark.",
      },
    ],
  };
}
