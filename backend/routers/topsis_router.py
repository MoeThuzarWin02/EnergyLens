
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from services.auth_service import get_current_user
from services.topsis_service import calculate_topsis


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/analytics",
    tags=["Analytics"]
)


class TOPSISRequest(BaseModel):
    facilities: list[dict] = Field(default_factory=list)
    energy_records: list[dict] = Field(default_factory=list)
    tariff_records: list[dict] = Field(default_factory=list)
    voltage_scenario: str


@router.post("/topsis")
def calculate_topsis_endpoint(
    request: TOPSISRequest,
    user=Depends(get_current_user)
):
    """
    Calculate TOPSIS rankings using supplied data.

    Access:
    - Manager
    - Analyst

    This endpoint does not retrieve data from Firestore.
    """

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
            "TOPSIS analysis requested by user: %s",
            user["uid"]
        )

        result = calculate_topsis(
            facilities=request.facilities,
            energy_records=request.energy_records,
            tariff_records=request.tariff_records,
            voltage_scenario=request.voltage_scenario,
        )

        logger.info(
            "TOPSIS analysis completed for user: %s",
            user["uid"]
        )

        return result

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

    except Exception as error:
        logger.exception(
            "Unexpected TOPSIS error for user: %s",
            user["uid"]
        )

        raise HTTPException(
            status_code=500,
            detail="An unexpected error occurred during TOPSIS analysis."
        ) from error
