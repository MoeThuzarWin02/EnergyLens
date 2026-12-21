
import {
  collection,
  getDocs,
  query,
  where,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

const MASTER_DATA_SOURCE = "ENERGYLENS_SYNTHETIC_MASTER";

const MONTHS = [
  "Jan", "Feb", "Mar", "Apr",
  "May", "Jun", "Jul", "Aug",
  "Sep", "Oct", "Nov", "Dec",
];

function getValidDate(value) {
  if (!value) return null;

  if (typeof value.toDate === "function") {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

export async function getManagerEnergyAnalytics() {
  const energyRef = collection(db, COLLECTIONS.ENERGY_DATA);

  const energyQuery = query(
    energyRef,
    where("dataOrigin", "==", MASTER_DATA_SOURCE)
  );

  const snapshot = await getDocs(energyQuery);

  const yearlyTotals = new Map();
  const facilityTypes = new Map();
  const facilities = new Set();

  let totalEnergyKwh = 0;
  let validRecordCount = 0;

  snapshot.forEach((document) => {
    const data = document.data();

    const date = getValidDate(data.timestamp);
    const consumption = Number(
      data.electricity_consumption_kwh
    );

    if (
      !date ||
      !Number.isFinite(consumption) ||
      consumption < 0
    ) {
      return;
    }

    const year = date.getFullYear();
    const month = date.getMonth();

    if (!yearlyTotals.has(year)) {
      yearlyTotals.set(
        year,
        Array.from({ length: 12 }, () => ({
          consumption: 0,
          recordCount: 0,
        }))
      );
    }

    const monthlyData = yearlyTotals.get(year)[month];

    monthlyData.consumption += consumption;
    monthlyData.recordCount += 1;

    totalEnergyKwh += consumption;
    validRecordCount += 1;

    const facilityId = data.facility_id;

    if (facilityId) {
      facilities.add(facilityId);

      const facilityType =
        data.facility_type ||
        data.facilityType ||
        "Other";

      facilityTypes.set(
        facilityType,
        (facilityTypes.get(facilityType) || 0) + 1
      );
    }
  });

  // All years, newest first.
  const availableYears = [...yearlyTotals.keys()]
    .sort((a, b) => b - a);

  const selectedYear = availableYears[0] || null;

  // Prepare monthly trends for every available year.
  const monthlyTrendsByYear = {};

  const yearlyConsumptionByYear = {};

  availableYears.forEach((year) => {
    const monthlyData = yearlyTotals.get(year);

    const monthlyTrend = MONTHS.map((month, index) => {
      const item = monthlyData[index];

      return {
        month,
        consumption:
          item.recordCount > 0
            ? Number(item.consumption.toFixed(2))
            : null,
        recordCount: item.recordCount,
      };
    });

    monthlyTrendsByYear[year] = monthlyTrend;

    yearlyConsumptionByYear[year] = Number(
      monthlyTrend.reduce(
        (sum, item) => sum + (item.consumption ?? 0),
        0
      ).toFixed(2)
    );
  });

  return {
    availableYears,
    selectedYear,

    // Keep the original fields for compatibility.
    monthlyTrend:
      monthlyTrendsByYear[selectedYear] || [],

    yearlyConsumption:
      yearlyConsumptionByYear[selectedYear] || 0,

    // New fields for the year selector.
    monthlyTrendsByYear,
    yearlyConsumptionByYear,

    totalEnergyKwh: Number(totalEnergyKwh.toFixed(2)),

    recordCount: validRecordCount,
    facilityCount: facilities.size,

    facilityDistribution: [
      ...facilityTypes.entries()
    ].map(([name, records]) => ({
      name,
      records,
    })),
  };
}
