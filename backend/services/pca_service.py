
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


# ==========================================
# PCA CONFIGURATION
# ==========================================

FEATURE_LABELS = {
    "electricity_consumption_kwh": "Electricity Consumption",
    "energy_use_intensity": "Energy Use Intensity",
    "electricity_cost": "Electricity Cost",
    "cost_per_kwh": "Cost per kWh",
    "temperature": "Temperature",
    "humidity": "Humidity",
}

# Fixed six-variable PCA research model
# Five-variable monthly PCA research model
PCA_FEATURES = [
    "electricity_consumption_kwh",
    "electricity_cost",
    "cost_per_kwh",
    "temperature",
    "humidity",
]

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
# PCA STATISTICAL DIAGNOSTICS
# Pure Python implementation
# ==========================================

def calculate_correlation_matrix(data):
    """Calculate Pearson correlation matrix."""

    if len(data) < 2:
        raise ValueError("At least two complete observations are required.")

    feature_count = len(data[0])
    observation_count = len(data)

    means = [
        sum(row[j] for row in data) / observation_count
        for j in range(feature_count)
    ]

    stds = []

    for j in range(feature_count):
        variance = sum(
            (row[j] - means[j]) ** 2
            for row in data
        ) / (observation_count - 1)

        stds.append(math.sqrt(variance))

    matrix = []

    for i in range(feature_count):
        row_values = []

        for j in range(feature_count):
            if stds[i] <= 1e-12 or stds[j] <= 1e-12:
                raise ValueError("A diagnostic variable has zero variance.")

            covariance = sum(
                (row[i] - means[i]) * (row[j] - means[j])
                for row in data
            ) / (observation_count - 1)

            row_values.append(
                covariance / (stds[i] * stds[j])
            )

        matrix.append(row_values)

    return matrix


def calculate_matrix_inverse(matrix):
    """Invert a square matrix using Gauss-Jordan elimination."""

    size = len(matrix)

    augmented = [
        list(matrix[i]) +
        [1.0 if i == j else 0.0 for j in range(size)]
        for i in range(size)
    ]

    for column in range(size):

        pivot = max(
            range(column, size),
            key=lambda row: abs(augmented[row][column])
        )

        if abs(augmented[pivot][column]) < 1e-12:
            raise ValueError("Correlation matrix is singular.")

        augmented[column], augmented[pivot] = (
            augmented[pivot],
            augmented[column]
        )

        divisor = augmented[column][column]

        augmented[column] = [
            value / divisor
            for value in augmented[column]
        ]

        for row in range(size):
            if row == column:
                continue

            factor = augmented[row][column]

            augmented[row] = [
                augmented[row][j] -
                factor * augmented[column][j]
                for j in range(2 * size)
            ]

    return [
        row[size:]
        for row in augmented
    ]


def calculate_matrix_determinant(matrix):
    """Calculate determinant using Gaussian elimination."""

    size = len(matrix)
    work = [row[:] for row in matrix]
    determinant = 1.0

    for column in range(size):

        pivot = max(
            range(column, size),
            key=lambda row: abs(work[row][column])
        )

        if abs(work[pivot][column]) < 1e-15:
            return 0.0

        if pivot != column:
            work[column], work[pivot] = (
                work[pivot],
                work[column]
            )
            determinant *= -1

        pivot_value = work[column][column]
        determinant *= pivot_value

        for row in range(column + 1, size):
            factor = work[row][column] / pivot_value

            for j in range(column + 1, size):
                work[row][j] -= factor * work[column][j]

    return determinant


def calculate_vif(correlation_matrix):
    """Calculate variance inflation factors."""

    inverse = calculate_matrix_inverse(correlation_matrix)

    return [
        max(1.0, inverse[i][i])
        for i in range(len(inverse))
    ]


def calculate_kmo(correlation_matrix):
    """Calculate overall and individual KMO values."""

    inverse = calculate_matrix_inverse(correlation_matrix)

    size = len(correlation_matrix)

    partial = [
        [0.0] * size
        for _ in range(size)
    ]

    for i in range(size):
        for j in range(size):
            if i != j:
                denominator = math.sqrt(
                    max(0.0, inverse[i][i] * inverse[j][j])
                )

                partial[i][j] = (
                    -inverse[i][j] / denominator
                    if denominator > 0 else 0.0
                )

    individual = []

    for i in range(size):

        r2 = sum(
            correlation_matrix[i][j] ** 2
            for j in range(size) if i != j
        )

        p2 = sum(
            partial[i][j] ** 2
            for j in range(size) if i != j
        )

        denominator = r2 + p2

        individual.append(
            r2 / denominator if denominator > 0 else None
        )

    total_r2 = sum(
        correlation_matrix[i][j] ** 2
        for i in range(size)
        for j in range(i + 1, size)
    )

    total_p2 = sum(
        partial[i][j] ** 2
        for i in range(size)
        for j in range(i + 1, size)
    )

    denominator = total_r2 + total_p2

    return {
        "overall": (
            total_r2 / denominator
            if denominator > 0 else None
        ),
        "individual": individual
    }


def regularized_gamma_q(a, x):
    """Regularized upper incomplete gamma function."""

    if a <= 0 or x < 0:
        raise ValueError("Invalid gamma function parameters.")

    if x == 0:
        return 1.0

    epsilon = 1e-14
    max_iterations = 1000

    if x < a + 1.0:
        term = 1.0 / a
        total = term
        ap = a

        for _ in range(max_iterations):
            ap += 1
            term *= x / ap
            total += term

            if abs(term) < abs(total) * epsilon:
                break

        p = total * math.exp(
            -x + a * math.log(x) - math.lgamma(a)
        )

        return max(0.0, min(1.0, 1.0 - p))

    b = x + 1.0 - a
    c = 1e300
    d = 1.0 / b
    h = d

    for i in range(1, max_iterations + 1):
        an = -i * (i - a)
        b += 2

        d = an * d + b

        if abs(d) < 1e-300:
            d = 1e-300

        c = b + an / c

        if abs(c) < 1e-300:
            c = 1e-300

        d = 1.0 / d
        delta = d * c
        h *= delta

        if abs(delta - 1.0) < epsilon:
            break

    return max(
        0.0,
        min(
            1.0,
            math.exp(
                -x + a * math.log(x) - math.lgamma(a)
            ) * h
        )
    )


def calculate_bartlett_test(correlation_matrix, sample_size):
    """Bartlett's test of sphericity."""

    feature_count = len(correlation_matrix)

    if sample_size <= feature_count:
        raise ValueError(
            "Bartlett's test requires sample size greater than variable count."
        )

    determinant = calculate_matrix_determinant(
        correlation_matrix
    )

    if determinant <= 0:
        raise ValueError(
            "Bartlett's test cannot be calculated for a singular correlation matrix."
        )

    degrees_of_freedom = (
        feature_count * (feature_count - 1) // 2
    )

    correction = (
        sample_size - 1 - (2 * feature_count + 5) / 6
    )

    chi_square = -correction * math.log(determinant)

    p_value = regularized_gamma_q(
        degrees_of_freedom / 2,
        chi_square / 2
    )

    return {
        "chiSquare": chi_square,
        "degreesOfFreedom": degrees_of_freedom,
        "pValue": p_value
    }


# ==========================================
# PERFORM PCA
# ==========================================

def perform_pca(rows):

    if len(rows) < 2:
        raise ValueError(
            "At least two hourly energy observations are required."
        )

    candidate_features = PCA_FEATURES.copy()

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


    # Retain only observations containing all selected variables.
    complete_rows = [
        row for row in rows
        if all(
            row.get(feature) is not None
            for feature in features
        )
    ]

    feature_count = len(features)

    if len(complete_rows) <= feature_count:
        raise ValueError(
            f"Insufficient complete observations: "
            f"{len(complete_rows)} available for "
            f"{feature_count} variables."
        )

    # Diagnostics report missingness across original observations.
    diagnostics = calculate_pca_diagnostics(
        rows,
        features
    )

    # PCA uses exactly the complete observations.
    standardized = standardize_data(
        complete_rows,
        features
    )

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

        # Preserve the original dashboard configuration:
        # expose a maximum of five principal components.
    components = components[:5]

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
            "facilityId": complete_rows[row_index]["facility_id"],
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
            "componentScores": scores[:5],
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
                scatter_point = {
                    **point,
                    "componentScores": point["componentScores"][:5]
                }

                scatter_points.append(scatter_point)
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
        "diagnostics": diagnostics,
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


def calculate_pca_diagnostics(rows, features):
    """Calculate diagnostics using complete six-variable observations."""

    complete_rows = [
        row for row in rows
        if all(
            row.get(feature) is not None
            for feature in features
        )
    ]

    sample_size = len(complete_rows)
    feature_count = len(features)

    missing_data = {}

    for feature in features:
        missing_count = sum(
            1 for row in rows
            if row.get(feature) is None
        )

        missing_data[feature] = {
            "missingCount": missing_count,
            "missingPercentage": (
                missing_count / len(rows) * 100
                if rows else 0
            )
        }

    result = {
        "sampleSize": sample_size,
        "totalObservations": len(rows),
        "facilityCount": len({
            row["facility_id"] for row in rows
        }),
        "completeCasePercentage": (
            sample_size / len(rows) * 100
            if rows else 0
        ),
        "missingData": missing_data,
        "correlationMatrix": [],
        "vif": [],
        "kmo": None,
        "bartlett": None,
        "status": "insufficient_data"
    }

    if sample_size <= feature_count:
        result["message"] = (
            "Insufficient complete observations for six-variable diagnostics."
        )
        return result

    data = [
        [row[feature] for feature in features]
        for row in complete_rows
    ]

    try:
        correlation = calculate_correlation_matrix(data)

        result["correlationMatrix"] = [
            {
                "feature": features[i],
                "values": correlation[i]
            }
            for i in range(feature_count)
        ]

        result["vif"] = [
            {
                "feature": features[i],
                "value": value
            }
            for i, value in enumerate(
                calculate_vif(correlation)
            )
        ]

        result["kmo"] = calculate_kmo(correlation)

        result["bartlett"] = calculate_bartlett_test(
            correlation,
            sample_size
        )

        result["status"] = "calculated"

    except ValueError as error:
        result["status"] = "calculation_limited"
        result["message"] = str(error)

    return result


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

    facilities = [
        {
            **(document.to_dict() or {}),
            "facilityId": document.id
        }
        for document in db.collection("facilities").stream()
        if (document.to_dict() or {}).get("active") is not False
    ]

    if not facilities:
        raise ValueError("No active facilities found.")

    facility_ids = [
        facility["facilityId"]
        for facility in facilities
    ]

    energy_by_facility = get_collection_records(
        "energy_data", facility_ids
    )

    costs_by_facility = get_collection_records(
        "cost_data", facility_ids
    )

    environmental_by_facility = get_collection_records(
        "environmental_data", facility_ids
    )

    rows = []

    def get_month(record, fields):

        for field in fields:
            value = record.get(field)

            if isinstance(value, str) and len(value) >= 7:
                if value[4:5] == "-":
                    return value[:7]

            date = to_date(value)

            if date:
                return date.strftime("%Y-%m")

        return None

    def average(values):

        valid = [
            value for value in values
            if value is not None
        ]

        return (
            sum(valid) / len(valid)
            if valid else None
        )

    for facility in facilities:

        facility_id = facility["facilityId"]

        energy = energy_by_facility.get(facility_id, [])
        costs = costs_by_facility.get(facility_id, [])
        environmental = environmental_by_facility.get(
            facility_id, []
        )

        # ----------------------------------
        # MONTHLY ENERGY AGGREGATION
        # ----------------------------------

        energy_months = defaultdict(list)

        for record in energy:

            month = get_month(
                record,
                ["record_date", "timestamp"]
            )

            consumption = to_number(
                record.get("electricity_consumption_kwh")
            )

            if month and consumption is not None:
                energy_months[month].append({
                    "consumption": consumption,
                    "period": record.get("period")
                })

        monthly_energy = {}

        for month, records in energy_months.items():

            # Prefer hourly master records when available.
            # Use daily records only when hourly records
            # are unavailable for that facility/month.
            hourly_records = [
                record for record in records
                if str(record["period"] or "").lower() != "daily"
            ]

            selected = hourly_records or records

            monthly_energy[month] = sum(
                record["consumption"]
                for record in selected
            )

        # ----------------------------------
        # MONTHLY COST AGGREGATION
        # ----------------------------------

        cost_months = defaultdict(list)

        for record in costs:

            month = get_month(
                record,
                ["month", "record_date"]
            )

            if month:
                cost_months[month].append(record)

        monthly_cost = {}

        for month, records in cost_months.items():

            monthly_cost[month] = {
                "electricity_cost": average([
                    to_number(
                        record.get("electricity_cost")
                        if record.get("electricity_cost") is not None
                        else record.get("total_electricity_cost_rm")
                    )
                    for record in records
                ]),

                "cost_per_kwh": average([
                    to_number(record.get("cost_per_kwh"))
                    for record in records
                    if (
                        to_number(record.get("monthly_energy_kwh")) is not None
                        and to_number(record.get("monthly_energy_kwh")) > 0
                        and to_number(record.get("cost_per_kwh")) is not None
                        and to_number(record.get("cost_per_kwh")) > 0
                    )
                ])
            }

        # ----------------------------------
        # MONTHLY ENVIRONMENTAL AGGREGATION
        # ----------------------------------

        environment_months = defaultdict(list)

        for record in environmental:

            month = get_month(
                record,
                ["timestamp", "record_date"]
            )

            if month:
                environment_months[month].append(record)

        monthly_environment = {}

        for month, records in environment_months.items():

            monthly_environment[month] = {
                "temperature": average([
                    to_number(record.get("temperature"))
                    for record in records
                ]),

                "humidity": average([
                    to_number(record.get("humidity"))
                    for record in records
                ])
            }

        # ----------------------------------
        # JOIN USING FACILITY + MONTH
        # ----------------------------------

        for month, consumption in monthly_energy.items():

            cost = monthly_cost.get(month, {})
            environment = monthly_environment.get(month, {})

            rows.append({
                "facility_id": facility_id,
                "month": month,

                "electricity_consumption_kwh": consumption,

                "electricity_cost": cost.get(
                    "electricity_cost"
                ),

                "cost_per_kwh": cost.get(
                    "cost_per_kwh"
                ),

                "temperature": environment.get(
                    "temperature"
                ),

                "humidity": environment.get(
                    "humidity"
                )
            })

    if not rows:
        raise ValueError(
            "No monthly PCA observations could be constructed."
        )

    result = perform_pca(rows)

    result["facilityCount"] = len({
        row["facility_id"] for row in rows
    })

    result["analysisType"] = "Monthly"

    months = sorted({
        row["month"] for row in rows
    })

    result["firstObservation"] = months[0] if months else None
    result["lastObservation"] = months[-1] if months else None

    result["observationUnit"] = "Facility-Month"
    result["excludedPeakDemand"] = True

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
