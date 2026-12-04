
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
  COLLECTIONS.ENERGYLENS_ENERGY_DATA
);

// Retrieve hourly records for one facility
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

  return snapshot.docs.map((item) => ({
    energy_id: item.id,
    ...item.data(),
    timestamp: item.data().timestamp instanceof Timestamp
      ? item.data().timestamp.toDate()
      : item.data().timestamp,
  }));
}

// Retrieve the latest energy reading
export async function getLatestEnergyReading(facilityId) {
  const records = await getEnergyLensRecords(facilityId, 1);

  return records.length ? records[0] : null;
}

// Calculate consumption statistics
export async function getEnergyLensStatistics(facilityId) {
  const records = await getEnergyLensRecords(
    facilityId,
    10000
  );

  if (!records.length) {
    return {
      totalConsumption: 0,
      averageConsumption: 0,
      maximumConsumption: 0,
      minimumConsumption: 0,
      recordCount: 0,
    };
  }

  const values = records.map(
    (record) => Number(record.facility_energy_kwh)
  );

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
