
import math
import time
import threading
import copy

from datetime import datetime, timezone
from collections import defaultdict

from services.firebase_service import db

# ==========================================
# PCA RESULT CACHE
# ==========================================

PCA_CACHE_TTL = 60  # seconds

_pca_cache = {
    "result": None,
    "expires_at": 0
}

_pca_cache_lock = threading.Lock()


FEATURE_LABELS = {
    "electricity_consumption_kwh": "Electricity Consumption",
    "peak_demand_kw": "Peak Demand",
    "energy_use_intensity": "Energy Use Intensity",
    "electricity_cost": "Electricity Cost",
    "cost_per_kwh": "Cost per kWh",
    "temperature": "Temperature",
    "humidity": "Humidity",
    "rainfall": "Rainfall",
    "solar_radiation": "Solar Radiation",
}


# ==========================================
# DATA NORMALIZATION
# ==========================================

def to_number(value):
    if value is None or value == "":
        return None

    try:
        number = float(value)
    except (TypeError, ValueError):
        return None

    return number if math.isfinite(number) else None


def to_date(value):
    if value is None:
        return None

    if isinstance(value, datetime):
        date = value

    elif isinstance(value, dict) and "seconds" in value:
        date = datetime.fromtimestamp(
            value["seconds"],
            tz=timezone.utc
        )

    elif isinstance(value, str):
        try:
            date = datetime.fromisoformat(
                value.replace("Z", "+00:00")
            )
        except ValueError:
            return None

    else:
        return None

    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)

    return date.astimezone(timezone.utc)


def get_hourly_key(value):
    date = to_date(value)

    if date is None:
        return None

    return date.strftime("%Y-%m-%dT%H")


# ==========================================
# JACOBI EIGEN DECOMPOSITION
# Preserves JavaScript algorithm
# ==========================================

def calculate_eigen_decomposition(matrix):

    size = len(matrix)

    a = [row[:] for row in matrix]

    vectors = [
        [
            1.0 if i == j else 0.0
            for j in range(size)
        ]
        for i in range(size)
    ]

    if size == 0:
        return []

    max_iterations = 100 * size * size

    for _ in range(max_iterations):

        p = 0
        q = 1
        max_value = 0.0

        for i in range(size):
            for j in range(i + 1, size):

                if abs(a[i][j]) > max_value:
                    max_value = abs(a[i][j])
                    p = i
                    q = j

        if max_value < 1e-10:
            break

        angle = 0.5 * math.atan2(
            2 * a[p][q],
            a[q][q] - a[p][p]
        )

        c = math.cos(angle)
        s = math.sin(angle)

        app = a[p][p]
        aqq = a[q][q]
        apq = a[p][q]

        a[p][p] = (
            c * c * app
            - 2 * s * c * apq
            + s * s * aqq
        )

        a[q][q] = (
            s * s * app
            + 2 * s * c * apq
            + c * c * aqq
        )

        a[p][q] = 0.0
        a[q][p] = 0.0

        for k in range(size):

            if k == p or k == q:
                continue

            akp = a[k][p]
            akq = a[k][q]

            a[k][p] = c * akp - s * akq
            a[p][k] = a[k][p]

            a[k][q] = s * akp + c * akq
            a[q][k] = a[k][q]

        # Update eigenvectors
        for k in range(size):

            vkp = vectors[k][p]
            vkq = vectors[k][q]

            vectors[k][p] = c * vkp - s * vkq
            vectors[k][q] = s * vkp + c * vkq

    eigen_pairs = []

    for index in range(size):

        vector = [
            vectors[row][index]
            for row in range(size)
        ]

        largest_index = max(
            range(size),
            key=lambda i: abs(vector[i])
        )

        if vector[largest_index] < 0:
            vector = [-value for value in vector]

        eigen_pairs.append({
            "value": max(0.0, a[index][index]),
            "vector": vector
        })

    return sorted(
        eigen_pairs,
        key=lambda item: item["value"],
        reverse=True
    )


# ==========================================
# STANDARDIZATION
# ==========================================

def standardize_data(rows, features):

    means = {}
    standard_deviations = {}

    for feature in features:

        values = [
            row[feature]
            for row in rows
            if row[feature] is not None
        ]

        mean = sum(values) / len(values)

        variance = sum(
            (value - mean) ** 2
            for value in values
        ) / (len(values) - 1)

        std = math.sqrt(variance)

        if std == 0 or not math.isfinite(std):
            raise ValueError(
                f"Invalid standard deviation for {feature}"
            )

        means[feature] = mean
        standard_deviations[feature] = std

    standardized = []

    for row in rows:

        values = []

        for feature in features:

            value = row[feature]

            if value is None:
                value = means[feature]

            values.append(
                (value - means[feature])
                / standard_deviations[feature]
            )

        standardized.append(values)

    return standardized


# ==========================================
# PERFORM PCA
# ==========================================

def perform_pca(rows):

    if len(rows) < 2:
        raise ValueError(
            "At least two hourly energy observations are required."
        )

    candidate_features = list(FEATURE_LABELS.keys())

    features = []

    for feature in candidate_features:

        values = [
            row[feature]
            for row in rows
            if row[feature] is not None
        ]

        if len(values) < 2:
            continue

        mean = sum(values) / len(values)

        variance = sum(
            (value - mean) ** 2
            for value in values
        ) / (len(values) - 1)

        if variance > 1e-12:
            features.append(feature)

    if len(features) < 2:
        raise ValueError(
            "PCA requires at least two numerical variables with sufficient variation."
        )

    standardized = standardize_data(rows, features)

    feature_count = len(features)
    observation_count = len(standardized)

    # Build covariance matrix
    covariance = [
        [0.0] * feature_count
        for _ in range(feature_count)
    ]

    for i in range(feature_count):

        for j in range(i, feature_count):

            total = sum(
                standardized[k][i] * standardized[k][j]
                for k in range(observation_count)
            )

            value = total / (observation_count - 1)

            covariance[i][j] = value
            covariance[j][i] = value

    eigen_pairs = calculate_eigen_decomposition(
        covariance
    )

    total_variance = sum(
        item["value"]
        for item in eigen_pairs
    )

    if total_variance <= 0:
        raise ValueError(
            "PCA could not calculate meaningful variance."
        )

    cumulative = 0.0
    components = []

    for index, item in enumerate(eigen_pairs):

        variance = (
            item["value"] / total_variance
        ) * 100

        cumulative += variance

        components.append({
            "component": f"PC{index + 1}",
            "eigenvalue": item["value"],
            "variance": variance,
            "cumulativeVariance": cumulative
        })

    # Project observations
    all_scores = []

    for row_index, values in enumerate(standardized):

        component_scores = []

        for item in eigen_pairs:

            score = sum(
                values[feature_index] * item["vector"][feature_index]
                for feature_index in range(feature_count)
            )

            component_scores.append(score)

        all_scores.append({
            "facilityId": rows[row_index]["facility_id"],
            "pc1": component_scores[0] if component_scores else 0,
            "pc2": component_scores[1] if len(component_scores) > 1 else 0,
            "pc3": component_scores[2] if len(component_scores) > 2 else 0,
            "componentScores": component_scores,
            "residualTo1D": math.sqrt(
                sum(value ** 2 for value in component_scores[1:])
            ),
            "residualTo2D": math.sqrt(
                sum(value ** 2 for value in component_scores[2:])
            )
        })

    # Facility averages
    groups = {}

    for point in all_scores:

        facility_id = point["facilityId"]

        if facility_id not in groups:
            groups[facility_id] = {
                "count": 0,
                "sums": [0.0] * len(eigen_pairs)
            }

        group = groups[facility_id]
        group["count"] += 1

        for index, value in enumerate(
            point["componentScores"]
        ):
            group["sums"][index] += value

    facility_scores = []

    for facility_id, group in groups.items():

        scores = [
            value / group["count"]
            for value in group["sums"]
        ]

        facility_scores.append({
            "facilityId": facility_id,
            "observations": group["count"],
            "pc1": scores[0] if scores else 0,
            "pc2": scores[1] if len(scores) > 1 else 0,
            "pc3": scores[2] if len(scores) > 2 else 0,
            "componentScores": scores,
            "residualTo1D": math.sqrt(
                sum(value ** 2 for value in scores[1:])
            ),
            "residualTo2D": math.sqrt(
                sum(value ** 2 for value in scores[2:])
            )
        })

    # Scatter sampling
    points_by_facility = defaultdict(list)

    for point in all_scores:
        points_by_facility[point["facilityId"]].append(point)

    scatter_points = []
    max_points_per_facility = 120

    for points in points_by_facility.values():

        stride = max(
            1,
            math.ceil(len(points) / max_points_per_facility)
        )

        for index, point in enumerate(points):

            if index % stride == 0:
                scatter_points.append(point)

    # Variable loadings
    loadings = []

    for index, feature in enumerate(features):

        loadings.append({
            "key": feature,
            "label": FEATURE_LABELS[feature],
            "pc1": (
                eigen_pairs[0]["vector"][index]
                * math.sqrt(eigen_pairs[0]["value"])
            ),
            "pc2": (
                eigen_pairs[1]["vector"][index]
                * math.sqrt(eigen_pairs[1]["value"])
                if len(eigen_pairs) > 1
                else 0
            )
        })

    return {
        "components": components,
        "features": [
            {
                "key": feature,
                "label": FEATURE_LABELS[feature]
            }
            for feature in features
        ],
        "loadings": loadings,
        "facilityScores": facility_scores,
        "scatterPoints": scatter_points,
        "observationCount": observation_count,
        "variableCount": feature_count,
        "varianceExplained": sum(
            item["variance"]
            for item in components[:min(3, len(components))]
        )
    }


# ==========================================
# FIRESTORE DATA RETRIEVAL
# OPTIMIZED BATCH RETRIEVAL
# ==========================================

def get_collection_records(collection_name, facility_ids):

    facility_ids = list(dict.fromkeys(facility_ids))

    if not facility_ids:
        return {}

    records_by_facility = defaultdict(list)

    # Firestore IN queries support up to 30 values
    # per query. Split larger facility lists into batches.
    batch_size = 30

    for start in range(0, len(facility_ids), batch_size):

        facility_batch = facility_ids[
            start:start + batch_size
        ]

        query = (
            db.collection(collection_name)
            .where("facility_id", "in", facility_batch)
        )

        for document in query.stream():

            record = document.to_dict()

            if not record:
                record = {}

            record["_document_id"] = document.id

            facility_id = record.get("facility_id")

            if facility_id:
                records_by_facility[facility_id].append(record)

    return records_by_facility


def _build_pca_results():

    # Retrieve active facilities
    facilities = [
        {
            **document.to_dict(),
            "facilityId": document.id
        }
        for document in db.collection("facilities").stream()
        if document.to_dict().get("active") is not False
    ]

    if not facilities:
        raise ValueError("No active facilities found.")

    facility_ids = [
        facility["facilityId"]
        for facility in facilities
    ]

    # Retrieve all three collections in batches
    energy_by_facility = get_collection_records(
        "energy_data",
        facility_ids
    )

    costs_by_facility = get_collection_records(
        "cost_data",
        facility_ids
    )

    environmental_by_facility = get_collection_records(
        "environmental_data",
        facility_ids
    )

    rows = []

    # Process facilities individually to preserve
    # the original PCA observation grouping.
    for facility in facilities:

        facility_id = facility["facilityId"]

        energy = energy_by_facility.get(
            facility_id, []
        )

        costs = costs_by_facility.get(
            facility_id, []
        )

        environmental = environmental_by_facility.get(
            facility_id, []
        )

        # Match costs using energy_id
        cost_by_energy_id = {}

        for cost in costs:

            energy_id = cost.get("energy_id")

            if energy_id:
                cost_by_energy_id[energy_id] = cost

        # Match environmental data by UTC hour
        environment_by_hour = {}

        for record in environmental:

            key = get_hourly_key(
                record.get("timestamp")
            )

            if key:
                environment_by_hour[
                    f"{facility_id}_{key}"
                ] = record

        # One hourly observation per energy record
        for record in energy:

            hour_key = get_hourly_key(
                record.get("record_date")
                or record.get("timestamp")
            )

            energy_id = (
                record.get("energy_id")
                or record["_document_id"]
            )

            cost = cost_by_energy_id.get(
                energy_id
            )

            environment = (
                environment_by_hour.get(
                    f"{facility_id}_{hour_key}"
                )
                if hour_key
                else None
            )

            rows.append({
                "facility_id": facility_id,

                "electricity_consumption_kwh": to_number(
                    record.get("electricity_consumption_kwh")
                ),

                "peak_demand_kw": to_number(
                    record.get("peak_demand_kw")
                ),

                "energy_use_intensity": to_number(
                    record.get("energy_use_intensity")
                ),

                "electricity_cost": to_number(
                    cost.get("electricity_cost") if cost else None
                ),

                "cost_per_kwh": to_number(
                    cost.get("cost_per_kwh") if cost else None
                ),

                "temperature": to_number(
                    environment.get("temperature") if environment else None
                ),

                "humidity": to_number(
                    environment.get("humidity") if environment else None
                ),

                "rainfall": to_number(
                    environment.get("rainfall") if environment else None
                ),

                "solar_radiation": to_number(
                    environment.get("solar_radiation") if environment else None
                )
            })

    if len(rows) < 2:
        raise ValueError(
            "Insufficient hourly energy records."
        )

    result = perform_pca(rows)

    result["facilityCount"] = len({
        row["facility_id"] for row in rows
    })

    result["analysisType"] = "Hourly"
    result["firstObservation"] = None
    result["lastObservation"] = None

    return result

# ==========================================
# CACHED PCA RESULTS
# ==========================================

def get_pca_results():

    current_time = time.monotonic()

    with _pca_cache_lock:

        # Return cached results if still valid
        if (
            _pca_cache["result"] is not None
            and current_time < _pca_cache["expires_at"]
        ):
            return copy.deepcopy(_pca_cache["result"])

        # Retrieve fresh data and calculate PCA
        result = _build_pca_results()

        # Store a separate copy in cache
        _pca_cache["result"] = copy.deepcopy(result)

        _pca_cache["expires_at"] = (
            time.monotonic() + PCA_CACHE_TTL
        )

        return copy.deepcopy(result)
