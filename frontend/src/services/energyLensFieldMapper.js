
// ============================================
// ENERGYLENS FIELD MAPPER
// Frontend form fields -> Firestore fields
// ============================================

function toNumber(value, fieldName) {
  if (value === "" || value === null || value === undefined) {
    throw new Error(`${fieldName} is required.`);
  }

  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    throw new Error(`${fieldName} must be a valid non-negative number.`);
  }

  return number;
}

// Convert supported electricity units into kWh
function convertConsumptionToKwh(value, unit) {
  const consumption = toNumber(value, "Electricity consumption");

  switch (unit) {
    case "kWh":
      return consumption;

    case "MWh":
      return consumption * 1000;

    default:
      throw new Error(
        `Cannot convert ${unit || "unknown unit"} into kWh automatically.`
      );
  }
}

// --------------------------------------------
// MAP ENERGY FORM TO FIRESTORE
// --------------------------------------------

export function mapEnergyFormToFirestore({
  values,
  facility,
  facilityId,
  historicalConsumption,
}) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  if (!facility || !facility.facilitySize) {
    throw new Error("Facility size is required to calculate EUI.");
  }

  const consumptionKwh = convertConsumptionToKwh(
    values.consumption,
    values.consumption_unit
  );

  const peakDemand = toNumber(
    values.demand,
    "Maximum demand"
  );

  const facilitySize = toNumber(
    facility.facilitySize,
    "Facility size"
  );

  const historical = toNumber(
    historicalConsumption,
    "Historical consumption"
  );

  if (!values.record_date) {
    throw new Error("Energy record date is required.");
  }

  // Energy Use Intensity
  const energyUseIntensity =
    consumptionKwh / facilitySize;

  return {
    facility_id: facilityId,

    record_date: values.record_date,

    electricity_consumption_kwh: consumptionKwh,

    peak_demand_kw: peakDemand,

    energy_use_intensity: energyUseIntensity,

    historical_consumption: historical,
  };
}

// --------------------------------------------
// MAP COST FORM TO FIRESTORE
// --------------------------------------------

export function mapCostFormToFirestore({
  values,
  facilityId,
  energyId,
  consumptionKwh,
}) {
  if (!facilityId) {
    throw new Error("Facility ID is required.");
  }

  if (!energyId) {
    throw new Error("Energy record ID is required.");
  }

  const electricityCost = toNumber(
    values.total_amount !== "" &&
    values.total_amount !== undefined
      ? values.total_amount
      : values.amount,
    "Electricity cost"
  );

  const consumption = toNumber(
    consumptionKwh,
    "Electricity consumption"
  );

  if (consumption <= 0) {
    throw new Error(
      "Consumption must be greater than zero to calculate cost per kWh."
    );
  }

  // Cost per kWh
  const costPerKwh = electricityCost / consumption;

  // Use the end of the billing period as cost record date.
  const recordDate =
    values.record_date || values.billing_end;

  if (!recordDate) {
    throw new Error("Cost record date is required.");
  }

  return {
    facility_id: facilityId,

    energy_id: energyId,

    record_date: recordDate,

    electricity_cost: electricityCost,

    cost_per_kwh: costPerKwh,
  };
}
