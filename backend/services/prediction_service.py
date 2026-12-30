import base64
import json

from google.cloud.firestore_v1 import FieldFilter
from google.cloud.firestore_v1.field_path import FieldPath
from google.cloud.firestore_v1.document import DocumentReference

# ==========================================
# FIRESTORE JSON SERIALIZATION
# ==========================================

def make_json_safe(value):
    """
    Convert Firestore values into JSON-compatible values.

    DocumentReference -> document path
    Datetime -> ISO formatted string
    Nested dictionaries and lists -> recursively converted
    """

    if isinstance(value, DocumentReference):
        return value.path

    if isinstance(value, datetime):
        return value.isoformat()

    if isinstance(value, dict):
        return {
            key: make_json_safe(item)
            for key, item in value.items()
        }

    if isinstance(value, (list, tuple)):
        return [
            make_json_safe(item)
            for item in value
        ]

    return value

from datetime import datetime, timezone
import math


ALLOWED_ROLES = {
    "manager",
    "analyst",
    "staff",
    "stakeholder",
}


def normalise_facility_id(value):
    if value is None:
        return ""

    return str(value).strip()


def parse_prediction_date(value):
    """Convert supported prediction dates into UTC datetimes."""

    if value is None:
        return None

    if isinstance(value, datetime):
        date = value

    elif isinstance(value, (int, float)):
        try:
            date = datetime.fromtimestamp(
                value / 1000,
                tz=timezone.utc
            )
        except (ValueError, OverflowError, OSError):
            return None

    elif isinstance(value, str):
        try:
            date = datetime.fromisoformat(
                value.replace("Z", "+00:00")
            )
        except ValueError:
            return None

    elif isinstance(value, dict):
        seconds = value.get("seconds")

        if seconds is None:
            seconds = value.get("_seconds")

        if seconds is None:
            return None

        try:
            date = datetime.fromtimestamp(
                seconds,
                tz=timezone.utc
            )
        except (ValueError, OverflowError, OSError):
            return None

    else:
        return None

    if date.tzinfo is None:
        date = date.replace(tzinfo=timezone.utc)

    return date.astimezone(timezone.utc)


def get_accessible_facility_ids(user):
    """Determine facilities accessible to the current user."""

    role = user.get("role")
    profile = user.get("profile") or {}

    if role not in ALLOWED_ROLES:
        raise ValueError("Invalid user role.")

    if role in {"manager", "analyst"}:
        return None

    facility_ids = profile.get("facilityIds", [])

    if not isinstance(facility_ids, list):
        facility_ids = []

    return {
        normalise_facility_id(item)
        for item in facility_ids
        if normalise_facility_id(item)
    }


def validate_prediction(record):
    if not isinstance(record, dict):
        return None

    facility_id = normalise_facility_id(
        record.get("facility_id")
        or record.get("facilityId")
    )

    if not facility_id:
        return None

    prediction_date = parse_prediction_date(
        record.get("prediction_date")
    )

    if prediction_date is None:
        return None

    predicted = record.get("predicted_energy_kwh")

    if isinstance(predicted, bool):
        return None

    try:
        predicted = float(predicted)
    except (TypeError, ValueError):
        return None

    if not math.isfinite(predicted) or predicted < 0:
        return None

    actual = record.get("actual_energy_kwh")

    if actual not in (None, ""):
        if isinstance(actual, bool):
            return None

        try:
            actual = float(actual)
        except (TypeError, ValueError):
            return None

        if not math.isfinite(actual) or actual < 0:
            return None

    result = {
        key: make_json_safe(value)
        for key, value in record.items()
        if not key.startswith("_cursor_")
    }

    result["facility_id"] = facility_id
    result["predicted_energy_kwh"] = predicted
    result["actual_energy_kwh"] = actual
    result["prediction_date"] = prediction_date.isoformat()

    return result


def get_predictions(records, user):
    """
    Filter and sort supplied prediction records.

    No Firestore reads or writes are performed.
    """

    if not user or not user.get("uid"):
        raise ValueError("User authentication is required.")

    accessible_ids = get_accessible_facility_ids(user)

    if not isinstance(records, list):
        raise ValueError("Prediction records must be a list.")

    results = []

    for record in records:
        validated = validate_prediction(record)

        if validated is None:
            continue

        if (
            accessible_ids is not None
            and validated["facility_id"] not in accessible_ids
        ):
            continue

        results.append(validated)

    results.sort(
        key=lambda item: item["prediction_date"],
        reverse=True
    )

    return {
        "predictions": results,
        "totalRecords": len(results),
        "accessibleFacilities": (
            None if accessible_ids is None
            else len(accessible_ids)
        ),
    }


# ==========================================
# FIRESTORE PREDICTION RETRIEVAL
# ==========================================

PREDICTION_COLLECTION = "energy_prediction"
FACILITY_COLLECTION = "facilities"

DEFAULT_PAGE_SIZE = 10
MAX_PAGE_SIZE = 100
MAX_IN_FILTER_SIZE = 30


def encode_prediction_cursor(cursors):
    """Encode per-query pagination positions."""

    payload = json.dumps(cursors).encode("utf-8")

    return base64.urlsafe_b64encode(
        payload
    ).decode("utf-8").rstrip("=")


def decode_prediction_cursor(cursor):
    """Decode and validate pagination positions."""

    if not cursor:
        return []

    try:
        padded = cursor + "=" * (-len(cursor) % 4)

        result = json.loads(
            base64.urlsafe_b64decode(
                padded
            ).decode("utf-8")
        )

        if not isinstance(result, list):
            raise ValueError("Invalid cursor.")

        for item in result:

            if not isinstance(item, dict):
                raise ValueError("Invalid cursor.")

            date_value = item.get("date")
            document_id = item.get("id")

            # An untouched query group has no cursor position.
            if date_value is None and document_id is None:
                continue

            # Both values must be supplied together.
            if (
                not isinstance(date_value, str)
                or not isinstance(document_id, str)
                or not document_id
            ):
                raise ValueError("Invalid cursor.")

            if parse_prediction_date(date_value) is None:
                raise ValueError("Invalid cursor date.")

        return result

    except Exception as error:
        raise ValueError(
            "Invalid or corrupted pagination cursor."
        ) from error



def get_prediction_query_groups(db, user, facility_id=None):
    """Build authorized Firestore query groups."""

    role = user.get("role")

    selected_facility = None

    if facility_id is not None:
        selected_facility = normalise_facility_id(facility_id)

        if not selected_facility:
            raise ValueError("Invalid facility ID.")

    # Managers and Analysts can access every facility.
    if role in {"manager", "analyst"}:
        if selected_facility:
            return [[selected_facility]]

        return [None]

    # Analyst can access active facilities.
    # Legacy facilities without an active field remain accessible.
    if role == "analyst":
        facilities = (
            db.collection(FACILITY_COLLECTION)
            .stream()
        )

        facility_ids = sorted({
            document.id
            for document in facilities
            if (document.to_dict() or {}).get("active") is not False
        })

    # Staff and stakeholders can access assigned facilities only.
    elif role in {"staff", "stakeholder"}:
        facility_ids = sorted(
            get_accessible_facility_ids(user) or []
        )

    else:
        raise ValueError("Invalid user role.")

    # Apply facility filter after determining permissions.
    if selected_facility:
        if selected_facility not in facility_ids:
            raise PermissionError(
                "You do not have access to this facility."
            )

        facility_ids = [selected_facility]

    if not facility_ids:
        return []

    return [
        facility_ids[index:index + MAX_IN_FILTER_SIZE]
        for index in range(
            0,
            len(facility_ids),
            MAX_IN_FILTER_SIZE
        )
    ]


def get_prediction_page(
    user,
    limit=DEFAULT_PAGE_SIZE,
    cursor=None,
    facility_id=None,
):
    
    """
    Retrieve one page of authorized prediction records.

    Firestore reads only.
    No Firestore writes.

    Multiple facility groups are merged into one
    globally sorted result.
    """

    if not user or not user.get("uid"):
        raise ValueError("User authentication is required.")

    if isinstance(limit, bool):
        raise ValueError("Invalid page size.")

    try:
        limit = int(limit)
    except (TypeError, ValueError):
        raise ValueError("Invalid page size.")

    if not 1 <= limit <= MAX_PAGE_SIZE:
        raise ValueError(
            f"Page size must be between 1 and {MAX_PAGE_SIZE}."
        )

    # Import lazily so unit tests do not require
    # an active Firebase connection.
    from services.firebase_service import db

    groups = get_prediction_query_groups(
    db,
    user,
    facility_id=facility_id,
)

    if not groups:
        return {
            "predictions": [],
            "totalRecords": 0,
            "pageSize": limit,
            "hasMore": False,
            "nextCursor": None,
        }

    positions = decode_prediction_cursor(cursor)

    if positions and len(positions) != len(groups):
        raise ValueError(
            "Pagination cursor does not match accessible facilities."
        )

    if not positions:
        positions = [
            {"date": None, "id": None}
            for _ in groups
        ]

    collection_ref = db.collection(
        PREDICTION_COLLECTION
    )

    candidates = []

    for group_index, facility_ids in enumerate(groups):

        query = collection_ref

        if facility_ids is not None:
            query = query.where(
                filter=FieldFilter(
                    "facility_id",
                    "in",
                    facility_ids
                )
            )

        query = (
            query
            .order_by(
                "prediction_date",
                direction="DESCENDING"
            )
            .order_by(
                FieldPath.document_id(),
                direction="DESCENDING"
            )
        )

        position = positions[group_index]

        if position["date"] is not None:
            date = parse_prediction_date(
                position["date"]
            )

            query = query.start_after({
                "prediction_date": date,
                FieldPath.document_id(): position["id"],
            })

        documents = list(
            query.limit(limit + 1).stream()
        )

        for document in documents:
            record = document.to_dict() or {}

            record["prediction_id"] = document.id

            record["_cursor_group"] = group_index
            record["_cursor_date"] = record.get(
                "prediction_date"
            )

            candidates.append(record)

    # Merge records from all groups.
    candidates.sort(
        key=lambda record: (
            parse_prediction_date(
                record.get("_cursor_date")
            ),
            record["prediction_id"],
        ),
        reverse=True,
    )

    has_more = len(candidates) > limit

    page_candidates = candidates[:limit]

    predictions = []
    next_positions = [
        dict(position)
        for position in positions
    ]

    for record in page_candidates:

        validated = validate_prediction(record)

        group_index = record["_cursor_group"]

        date = parse_prediction_date(
            record["_cursor_date"]
        )

        if date is None:
            raise ValueError(
                "Invalid prediction date in database."
            )

        # Advance the cursor for every consumed document.
        next_positions[group_index] = {
            "date": date.isoformat(),
            "id": record["prediction_id"],
        }

        if validated is not None:
            validated["prediction_id"] = record["prediction_id"]
            predictions.append(validated)

    return {
        "predictions": predictions,
        "totalRecords": len(predictions),
        "pageSize": limit,
        "hasMore": has_more,
        "nextCursor": (
            encode_prediction_cursor(next_positions)
            if has_more else None
        ),
    }

