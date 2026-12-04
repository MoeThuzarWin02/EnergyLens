
import {
  collection,
  getDocs,
  query,
  where,
  orderBy,
  limit,
  Timestamp,
} from "firebase/firestore";

import { db } from "../firebase/firestore";
import { COLLECTIONS } from "../constants/collections";

const energyLensRef = collection(
  db,
  COLLECTIONS.ENERGY_DATA
);

// Convert Firestore Timestamp into JavaScript Date
function convertTimestamp(value) {
  if (value instanceof Timestamp) {
    return value.toDate();
  }

  if (value?.toDate instanceof Function) {
    return value.toDate();
  }

  if (value instanceof Date) {
    return value;
  }

  return value ? new Date(value) : null;
}

// Retrieve hourly energy records for one facility
export async function getEnergyLensRecords(
  facilityId,
  maxRecords = 500
) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  const q = query(
    energyLensRef,
    where("facility_id", "==", facilityId),
    orderBy("timestamp", "desc"),
    limit(maxRecords)
  );

  const snapshot = await getDocs(q);

  return snapshot.docs.map((item) => {
    const data = item.data();

    return {
      ...data,
      energy_id: data.energy_id || item.id,
      timestamp: convertTimestamp(data.timestamp),
      electricity_consumption_kwh: Number(
        data.electricity_consumption_kwh ?? 0
      ),
      facility_energy_kwh: Number(
        data.facility_energy_kwh ??
        data.electricity_consumption_kwh ??
        0
      ),
    };
  });
}

// Retrieve the latest energy reading
export async function getLatestEnergyReading(facilityId) {
  const records = await getEnergyLensRecords(facilityId, 1);

  return records.length ? records[0] : null;
}

// Calculate energy consumption statistics
export async function getEnergyLensStatistics(facilityId) {
  const records = await getEnergyLensRecords(
    facilityId,
    10000
  );

  const values = records
    .map((record) => Number(record.facility_energy_kwh))
    .filter((value) => Number.isFinite(value));

  if (!values.length) {
    return {
      totalConsumption: 0,
      averageConsumption: 0,
      maximumConsumption: 0,
      minimumConsumption: 0,
      recordCount: 0,
    };
  }

  const total = values.reduce(
    (sum, value) => sum + value,
    0
  );

  return {
    totalConsumption: total,
    averageConsumption: total / values.length,
    maximumConsumption: Math.max(...values),
    minimumConsumption: Math.min(...values),
    recordCount: values.length,
  };
}
