
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from google.api_core.exceptions import (
    ResourceExhausted,
    DeadlineExceeded,
    ServiceUnavailable,
)

from services.auth_service import get_current_user

from services.topsis_service import (
    calculate_topsis,
    get_topsis_firestore_data,
)


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/analytics",
    tags=["Analytics"]
)


class TOPSISRequest(BaseModel):
    voltage_scenario: str


@router.post("/topsis")
def calculate_topsis_endpoint(
    request: TOPSISRequest,
    user=Depends(get_current_user)
):
    """
    Calculate TOPSIS rankings using Firestore data.

    Access:
    - Manager
    - Analyst
    """

    # 1. Authorization
    if user["role"] not in {"manager", "analyst"}:
        raise HTTPException(
            status_code=403,
            detail=(
                "Only Managers and Analysts "
                "can access TOPSIS analysis."
            )
        )

    try:
        logger.info(
            "TOPSIS requested by user: %s",
            user["uid"]
        )

        # 2. Retrieve actual Firestore data
        firestore_data = get_topsis_firestore_data()

        # 3. Perform calculations in Python
        result = calculate_topsis(
            facilities=firestore_data["facilities"],
            energy_records=firestore_data["energy_records"],
            tariff_records=firestore_data["tariff_records"],
            voltage_scenario=request.voltage_scenario,
        )

        logger.info(
            "TOPSIS completed for user: %s",
            user["uid"]
        )

        return result

    except HTTPException:
        raise

    except ValueError as error:
        logger.warning(
            "TOPSIS validation error for user %s: %s",
            user["uid"],
            error
        )

        raise HTTPException(
            status_code=422,
            detail=str(error)
        ) from error

    except ResourceExhausted as error:
        logger.exception(
            "Firestore quota exceeded during TOPSIS."
        )

        raise HTTPException(
            status_code=429,
            detail="Database quota exceeded. Please try again later."
        ) from error

    except (DeadlineExceeded, ServiceUnavailable) as error:
        logger.exception(
            "Firestore unavailable during TOPSIS."
        )

        raise HTTPException(
            status_code=503,
            detail="TOPSIS data retrieval is temporarily unavailable."
        ) from error

    except Exception as error:
        logger.exception(
            "Unexpected TOPSIS error for user: %s",
            user["uid"]
        )

        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred during TOPSIS analysis."
        ) from error
