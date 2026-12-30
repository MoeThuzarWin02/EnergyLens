
import logging

from fastapi import APIRouter, Depends, HTTPException

from google.api_core.exceptions import (
    ResourceExhausted,
    DeadlineExceeded,
    ServiceUnavailable,
)

from services.auth_service import get_current_user

from services.epi_service import (
    calculate_epi,
    get_epi_firestore_data,
)


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/analytics",
    tags=["Analytics"]
)


@router.post("/epi")
def calculate_epi_endpoint(
    user=Depends(get_current_user)
):
    """
    Calculate EPI using live Firestore data.

    Access:
    - Manager
    - Analyst
    """

    if user["role"] not in {"manager", "analyst"}:
        raise HTTPException(
            status_code=403,
            detail="Only Managers and Analysts can access EPI analysis."
        )

    try:
        logger.info(
            "EPI analysis requested by user: %s",
            user["uid"]
        )

        # Retrieve actual Firestore records.
        facilities = get_epi_firestore_data()

        if not facilities:
            raise HTTPException(
                status_code=404,
                detail="No active EnergyLens facilities found."
            )

        # Calculate EPI using the existing methodology.
        result = calculate_epi(
            facilities=facilities
        )

        result["facilityCount"] = len(facilities)
        result["dataSource"] = "Firebase Firestore"

        logger.info(
            "EPI completed: %s facilities retrieved, %s eligible.",
            len(facilities),
            len(result["results"])
        )

        return result

    except HTTPException:
        raise

    except ValueError as error:
        logger.warning("EPI validation error: %s", error)

        raise HTTPException(
            status_code=422,
            detail=str(error)
        ) from error

    except ResourceExhausted as error:
        logger.exception("Firestore quota exceeded during EPI.")

        raise HTTPException(
            status_code=429,
            detail="Database quota exceeded. Please try again later."
        ) from error

    except (DeadlineExceeded, ServiceUnavailable) as error:
        logger.exception("Firestore unavailable during EPI.")

        raise HTTPException(
            status_code=503,
            detail="EPI data retrieval is temporarily unavailable."
        ) from error

    except Exception as error:
        logger.exception("Unexpected EPI error.")

        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred during EPI analysis."
        ) from error
