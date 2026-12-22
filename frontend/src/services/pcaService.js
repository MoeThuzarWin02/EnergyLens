
import { getAllFacilities } from "./facilityService";
import { getEnergyRecords } from "./energyService";
import { getCostRecords } from "./costService";
import { getEnvironmentalRecords } from "./environmentalService";

// ==========================================
// PCA FEATURE DEFINITIONS
// ==========================================

const FEATURE_LABELS = {
  electricity_consumption_kwh: "Electricity Consumption",
  electricity_cost: "Electricity Cost",
  cost_per_kwh: "Cost per kWh",
  temperature: "Temperature",
  humidity: "Humidity",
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

// ==========================================
// EIGENVALUE + EIGENVECTOR CALCULATION
// Jacobi rotation method
// ==========================================

function calculateEigenDecomposition(matrix) {
  const size = matrix.length;
  const a = matrix.map((row) => [...row]);

  const vectors = Array.from(
    { length: size },
    (_, i) =>
      Array.from(
        { length: size },
        (_, j) => (i === j ? 1 : 0)
      )
  );

  if (size === 0) return [];

  const maxIterations = 100 * size * size;

  for (let iteration = 0; iteration < maxIterations; iteration++) {
    let p = 0;
    let q = 1;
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

    // Update eigenvectors
    for (let k = 0; k < size; k++) {
      const vkp = vectors[k][p];
      const vkq = vectors[k][q];

      vectors[k][p] = c * vkp - s * vkq;
      vectors[k][q] = s * vkp + c * vkq;
    }
  }

  // Pair each eigenvalue with its corresponding eigenvector.
  return Array.from({ length: size }, (_, index) => {
    let vector = vectors.map((row) => row[index]);

    // Keep eigenvector signs consistent for easier interpretation.
    const largestIndex = vector.reduce(
      (best, value, i) =>
        Math.abs(value) > Math.abs(vector[best]) ? i : best,
      0
    );

    if (vector[largestIndex] < 0) {
      vector = vector.map((value) => -value);
    }

    return {
      value: Math.max(0, a[index][index]),
      vector,
    };
  }).sort((a, b) => b.value - a.value);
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


// ==========================================
// PERFORM PCA + FACILITY PROJECTION
// ==========================================

function performPCA(rows) {
  if (rows.length < 2) {
    throw new Error(
      "At least two hourly energy observations are required for PCA."
    );
  }

  const candidateFeatures = Object.keys(FEATURE_LABELS);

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

  // Standardize observations.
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

  // Calculate eigenvalues AND eigenvectors.
  // Calculate eigenvalues and eigenvectors
const allEigenPairs = calculateEigenDecomposition(covariance);

// Calculate total variance using all eigenvalues
const totalVariance = allEigenPairs.reduce(
  (sum, item) => sum + item.value,
  0
);

// Retain only the five highest principal components
const eigenPairs = allEigenPairs.slice(0, 5);

console.log("PCA COMPONENT LIMIT:", eigenPairs.length);

  if (totalVariance <= 0) {
    throw new Error("PCA could not calculate meaningful variance.");
  }

  // Calculate explained and cumulative variance.
  let cumulative = 0;

  const components = eigenPairs.map((item, index) => {
    const variance = (item.value / totalVariance) * 100;

    cumulative += variance;

    return {
      component: `PC${index + 1}`,
      eigenvalue: item.value,
      variance,
      cumulativeVariance: cumulative,
    };
  });

  // Project every hourly observation onto principal components.
  const allScores = standardized.map((values, rowIndex) => {
    const componentScores = eigenPairs.map(({ vector }) =>
      values.reduce(
        (sum, value, featureIndex) =>
          sum + value * vector[featureIndex],
        0
      )
    );

    return {
      facilityId: rows[rowIndex].facility_id,
      pc1: componentScores[0] ?? 0,
      pc2: componentScores[1] ?? 0,
      pc3: componentScores[2] ?? 0,
      componentScores,
      residualTo1D: Math.sqrt(
        componentScores
          .slice(1)
          .reduce((sum, value) => sum + value ** 2, 0)
      ),
      residualTo2D: Math.sqrt(
        componentScores
          .slice(2)
          .reduce((sum, value) => sum + value ** 2, 0)
      ),
    };
  });

  console.log("========== PCA EXTREME VALUES ==========");

const extremePoints = allScores
  .map((point, index) => ({
    ...point,
    raw: rows[index],
    standardized: standardized[index],
  }))
  .sort((a, b) => Math.abs(b.pc1) - Math.abs(a.pc1))
  .slice(0, 10);

console.table(
  extremePoints.map((point) => ({
    facilityId: point.facilityId,
    PC1: point.pc1,
    PC2: point.pc2,
    electricityConsumption:
      point.raw.electricity_consumption_kwh,
    electricityCost: point.raw.electricity_cost,
    costPerKwh: point.raw.cost_per_kwh,
    temperature: point.raw.temperature,
    humidity: point.raw.humidity,
  }))
);

  // Group observations by facility.
  const groups = new Map();

  allScores.forEach((point) => {
    if (!groups.has(point.facilityId)) {
      groups.set(point.facilityId, {
        count: 0,
        sums: Array(eigenPairs.length).fill(0),
      });
    }

    const group = groups.get(point.facilityId);

    group.count++;

    point.componentScores.forEach((value, index) => {
      group.sums[index] += value;
    });
  });

  // Calculate facility-level average PCA coordinates.
  const facilityScores = Array.from(
    groups.entries()
  ).map(([facilityId, group]) => {
    const componentScores = group.sums.map(
      (value) => value / group.count
    );

    return {
      facilityId,
      observations: group.count,
      pc1: componentScores[0] ?? 0,
      pc2: componentScores[1] ?? 0,
      pc3: componentScores[2] ?? 0,
      componentScores,

      residualTo1D: Math.sqrt(
        componentScores
          .slice(1)
          .reduce((sum, value) => sum + value ** 2, 0)
      ),

      residualTo2D: Math.sqrt(
        componentScores
          .slice(2)
          .reduce((sum, value) => sum + value ** 2, 0)
      ),
    };
  });

  // Keep a representative sample for a responsive scatter plot.
  const pointsByFacility = new Map();

  allScores.forEach((point) => {
    if (!pointsByFacility.has(point.facilityId)) {
      pointsByFacility.set(point.facilityId, []);
    }

    pointsByFacility.get(point.facilityId).push(point);
  });

  const scatterPoints = [];
  const MAX_POINTS_PER_FACILITY = 120;

  pointsByFacility.forEach((points) => {
    const stride = Math.max(
      1,
      Math.ceil(points.length / MAX_POINTS_PER_FACILITY)
    );

    points.forEach((point, index) => {
      if (index % stride === 0) {
        scatterPoints.push(point);
      }
    });
  });

  // Calculate variable loadings for the PC1-PC2 plot.
  const loadings = features.map((feature, index) => ({
    key: feature,
    label: FEATURE_LABELS[feature],

    pc1:
      eigenPairs[0].vector[index] *
      Math.sqrt(eigenPairs[0].value),

    pc2: eigenPairs[1]
      ? eigenPairs[1].vector[index] *
        Math.sqrt(eigenPairs[1].value)
      : 0,
  }));

  return {
    components,

    features: features.map((feature) => ({
      key: feature,
      label: FEATURE_LABELS[feature],
    })),

    loadings,
    facilityScores,
    scatterPoints,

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

      // DEBUG: Inspect original F001 Firestore records
if (String(facility.facilityId).trim() === "F001") {
  console.warn(
    "========== F001 ORIGINAL ENERGY DATA =========="
  );

  console.log("F001 total records:", energy.length);

  const highestRecords = [...energy]
    .sort(
      (a, b) =>
        Number(b.electricity_consumption_kwh || 0) -
        Number(a.electricity_consumption_kwh || 0)
    )
    .slice(0, 5);

  console.table(
    highestRecords.map((record) => ({
      energyId: record.energy_id,
      recordDate: record.record_date,
      timestamp: record.timestamp,
      consumption: record.electricity_consumption_kwh,
      peakDemand: record.peak_demand_kw,
      energyUseIntensity: record.energy_use_intensity,
      electricityCost: record.electricity_cost,
      costPerKwh: record.cost_per_kwh,
    }))
  );

  console.log("Complete original F001 records:", highestRecords);
}

      // Each energy record represents one hourly observation.
      energy.forEach((record) => {

      // DEBUG: INVESTIGATE EXTREME F001 RECORD
if (
  facility.facilityId === "F001" &&
  Number(record.electricity_consumption_kwh) > 100000
) {
  console.log(
    "========== EXTREME F001 RECORD =========="
  );

  console.log({
    facilityId: facility.facilityId,
    energyId: record.energy_id,
    recordDate: record.record_date,
    timestamp: record.timestamp,

    electricityConsumption:
      record.electricity_consumption_kwh,

    peakDemand:
      record.peak_demand_kw,

    energyUseIntensity:
      record.energy_use_intensity,

    completeRecord: record,
  });
}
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

console.log("========== PCA FACILITY DATA AUDIT ==========");

const facilityAudit = {};

rows.forEach((row) => {
  const id = row.facility_id;

  if (!facilityAudit[id]) {
    facilityAudit[id] = {
      count: 0,
      missingCost: 0,
      missingCostPerKwh: 0,
      maxConsumption: 0,
      minConsumption: Infinity,
    };
  }

  const item = facilityAudit[id];

  item.count++;

  if (row.electricity_cost === null) {
    item.missingCost++;
  }

  if (row.cost_per_kwh === null) {
    item.missingCostPerKwh++;
  }

  item.maxConsumption = Math.max(
    item.maxConsumption,
    row.electricity_consumption_kwh ?? 0
  );

  item.minConsumption = Math.min(
    item.minConsumption,
    row.electricity_consumption_kwh ?? Infinity
  );
});

console.table(
  Object.entries(facilityAudit).map(([id, data]) => ({
    facilityId: id,
    observations: data.count,
    missingCost: data.missingCost,
    missingCostPerKwh: data.missingCostPerKwh,
    maxConsumption: data.maxConsumption,
    minConsumption: data.minConsumption,
  }))
);

console.log("========== TOP 15 CONSUMPTION RECORDS ==========");

console.table(
  [...rows]
    .sort(
      (a, b) =>
        (b.electricity_consumption_kwh || 0) -
        (a.electricity_consumption_kwh || 0)
    )
    .slice(0, 15)
    .map((row) => ({
      facilityId: row.facility_id,
      consumption: row.electricity_consumption_kwh,
      electricityCost: row.electricity_cost,
      costPerKwh: row.cost_per_kwh,
    }))
);


  if (rows.length < 2) {
    throw new Error(
      "Insufficient hourly energy records. At least two observations are required."
    );
  }

  const result = performPCA(rows);

console.log("PCA FACILITY SCORES:");
console.table(result.facilityScores);

console.log("PCA VARIABLE LOADINGS:");
console.table(result.loadings);

console.log("PCA SCATTER POINTS:");
console.log(result.scatterPoints.length);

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
