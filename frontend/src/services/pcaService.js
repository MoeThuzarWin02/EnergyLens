
import { getAllFacilities } from "./facilityService";
import { getEnergyRecords } from "./energyService";
import { getCostRecords } from "./costService";
import { getEnvironmentalRecords } from "./environmentalService";

// ==========================================
// PCA FEATURE DEFINITIONS
// ==========================================

const FEATURE_LABELS = {
  electricity_consumption_kwh: "Electricity Consumption",
  peak_demand_kw: "Peak Demand",
  energy_use_intensity: "Energy Use Intensity",
  electricity_cost: "Electricity Cost",
  cost_per_kwh: "Cost per kWh",
  temperature: "Temperature",
  humidity: "Humidity",
  rainfall: "Rainfall",
  solar_radiation: "Solar Radiation",
};

// ==========================================
// DATA NORMALIZATION
// ==========================================

function toNumber(value) {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? number : null;
}

function toDate(value) {
  if (!value) return null;

  if (value instanceof Date) return value;

  if (typeof value.toDate === "function") {
    return value.toDate();
  }

  if (typeof value === "object" && value.seconds !== undefined) {
    return new Date(value.seconds * 1000);
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

// Match records by facility and UTC hour.
// Example: 2026-12-05T09
function getHourlyKey(value) {
  const date = toDate(value);

  if (!date) return null;

  return date.toISOString().slice(0, 13);
}

// ==========================================
// EIGENVALUE CALCULATION
// Jacobi rotation method
// ==========================================

function calculateEigenvalues(matrix) {
  const size = matrix.length;

  const a = matrix.map((row) => [...row]);

  if (size === 0) return [];

  const maxIterations = 100 * size * size;

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let p = 0;
    let q = 0;
    let maxValue = 0;

    for (let i = 0; i < size; i++) {
      for (let j = i + 1; j < size; j++) {
        if (Math.abs(a[i][j]) > maxValue) {
          maxValue = Math.abs(a[i][j]);
          p = i;
          q = j;
        }
      }
    }

    if (maxValue < 1e-10) break;

    const angle =
      0.5 *
      Math.atan2(
        2 * a[p][q],
        a[q][q] - a[p][p]
      );

    const c = Math.cos(angle);
    const s = Math.sin(angle);

    const app = a[p][p];
    const aqq = a[q][q];
    const apq = a[p][q];

    a[p][p] =
      c * c * app -
      2 * s * c * apq +
      s * s * aqq;

    a[q][q] =
      s * s * app +
      2 * s * c * apq +
      c * c * aqq;

    a[p][q] = 0;
    a[q][p] = 0;

    for (let k = 0; k < size; k++) {
      if (k === p || k === q) continue;

      const akp = a[k][p];
      const akq = a[k][q];

      a[k][p] = c * akp - s * akq;
      a[p][k] = a[k][p];

      a[k][q] = s * akp + c * akq;
      a[q][k] = a[k][q];
    }
  }

  return a
    .map((row, index) => row[index])
    .map((value) => Math.max(0, value))
    .sort((a, b) => b - a);
}

// ==========================================
// STANDARDIZE DATA
// ==========================================

function standardizeData(rows, features) {
  const means = {};
  const standardDeviations = {};

  features.forEach((feature) => {
    const values = rows
      .map((row) => row[feature])
      .filter((value) => value !== null);

    const mean =
      values.reduce((sum, value) => sum + value, 0) /
      values.length;

    const variance =
      values.reduce(
        (sum, value) => sum + (value - mean) ** 2,
        0
      ) / (values.length - 1);

    means[feature] = mean;
    standardDeviations[feature] = Math.sqrt(variance);
  });

  return rows.map((row) =>
    features.map((feature) => {
      const value = row[feature] ?? means[feature];

      return (
        (value - means[feature]) /
        standardDeviations[feature]
      );
    })
  );
}

// ==========================================
// PERFORM PCA
// ==========================================

function performPCA(rows) {
  if (rows.length < 2) {
    throw new Error(
      "At least two hourly energy observations are required for PCA."
    );
  }

  const candidateFeatures = Object.keys(FEATURE_LABELS);

  // Keep variables with at least two valid observations
  // and sufficient variation.
  const features = candidateFeatures.filter((feature) => {
    const values = rows
      .map((row) => row[feature])
      .filter((value) => value !== null);

    if (values.length < 2) return false;

    const mean =
      values.reduce((sum, value) => sum + value, 0) /
      values.length;

    const variance =
      values.reduce(
        (sum, value) => sum + (value - mean) ** 2,
        0
      ) / (values.length - 1);

    return variance > 1e-12;
  });

  if (features.length < 2) {
    throw new Error(
      "PCA requires at least two numerical variables with sufficient variation."
    );
  }

  // Standardize the hourly observations.
  const standardized = standardizeData(rows, features);

  const featureCount = features.length;
  const observationCount = standardized.length;

  // Build covariance matrix.
  const covariance = Array.from(
    { length: featureCount },
    () => Array(featureCount).fill(0)
  );

  for (let i = 0; i < featureCount; i++) {
    for (let j = i; j < featureCount; j++) {
      let sum = 0;

      for (let k = 0; k < observationCount; k++) {
        sum += standardized[k][i] * standardized[k][j];
      }

      const value = sum / (observationCount - 1);

      covariance[i][j] = value;
      covariance[j][i] = value;
    }
  }

  // Calculate eigenvalues.
  const eigenvalues = calculateEigenvalues(covariance);

  const totalVariance = eigenvalues.reduce(
    (sum, value) => sum + value,
    0
  );

  if (totalVariance <= 0) {
    throw new Error(
      "PCA could not calculate meaningful variance."
    );
  }

  let cumulative = 0;

  const components = eigenvalues.map((eigenvalue, index) => {
    const explainedVariance =
      (eigenvalue / totalVariance) * 100;

    cumulative += explainedVariance;

    return {
      component: `PC${index + 1}`,
      eigenvalue,
      variance: explainedVariance,
      cumulativeVariance: cumulative,
    };
  });

  return {
    components,

    features: features.map((feature) => ({
      key: feature,
      label: FEATURE_LABELS[feature],
    })),

    observationCount,
    variableCount: features.length,

    varianceExplained: components
      .slice(0, Math.min(3, components.length))
      .reduce((sum, item) => sum + item.variance, 0),
  };
}

// ==========================================
// RETRIEVE HOURLY FIRESTORE DATA
// ==========================================

export async function getPCAResults() {
  console.log("PCA: Loading active facilities...");

  const facilities = await getAllFacilities();

  if (!facilities.length) {
    throw new Error("No active facilities found.");
  }

  const facilityResults = await Promise.all(
    facilities.map(async (facility) => {
      const [energy, costs, environmental] =
        await Promise.all([
          getEnergyRecords(facility.facilityId),
          getCostRecords(facility.facilityId),
          getEnvironmentalRecords(facility.facilityId),
        ]);

      return {
        facility,
        energy,
        costs,
        environmental,
      };
    })
  );

  const rows = [];

  facilityResults.forEach(
    ({ facility, energy, costs, environmental }) => {
      // Link costs to the correct energy record.
      const costByEnergyId = new Map();

      costs.forEach((cost) => {
        if (cost.energy_id) {
          costByEnergyId.set(cost.energy_id, cost);
        }
      });

      // Match environmental observations by UTC hour.
      const environmentByHour = new Map();

      environmental.forEach((record) => {
        const key = getHourlyKey(record.timestamp);

        if (key) {
          const mapKey = `${facility.facilityId}_${key}`;

          environmentByHour.set(mapKey, record);
        }
      });

      // Each energy record represents one hourly observation.
      energy.forEach((record) => {
        const hourKey = getHourlyKey(
          record.record_date || record.timestamp
        );

        const cost = costByEnergyId.get(record.energy_id);

        const environment = hourKey
          ? environmentByHour.get(
              `${facility.facilityId}_${hourKey}`
            )
          : null;

        rows.push({
          facility_id: facility.facilityId,

          electricity_consumption_kwh: toNumber(
            record.electricity_consumption_kwh
          ),

          peak_demand_kw: toNumber(
            record.peak_demand_kw
          ),

          energy_use_intensity: toNumber(
            record.energy_use_intensity
          ),

          electricity_cost: toNumber(
            cost?.electricity_cost
          ),

          cost_per_kwh: toNumber(
            cost?.cost_per_kwh
          ),

          temperature: toNumber(
            environment?.temperature
          ),

          humidity: toNumber(
            environment?.humidity
          ),

          rainfall: toNumber(
            environment?.rainfall
          ),

          solar_radiation: toNumber(
            environment?.solar_radiation
          ),
        });
      });
    }
  );

  console.log("PCA: Hourly observations retrieved:", rows.length);

  if (rows.length < 2) {
    throw new Error(
      "Insufficient hourly energy records. At least two observations are required."
    );
  }

  const result = performPCA(rows);

  return {
    ...result,

    facilityCount: new Set(
      rows.map((row) => row.facility_id)
    ).size,

    analysisType: "Hourly",

    firstObservation: null,
    lastObservation: null,
  };
}
