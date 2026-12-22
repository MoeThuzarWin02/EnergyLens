
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from services.auth_service import get_current_user
from services.historical_estimation_service import (
    estimate_missing_energy_fields,
)


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/ocr",
    tags=["Historical Estimation"],
)


class HistoricalEstimationRequest(BaseModel):
    facility_id: str = Field(min_length=1)
    extracted_fields: dict = Field(default_factory=dict)
    facility_data: dict
    history_records: list[dict] = Field(default_factory=list)


@router.post("/estimate")
def estimate_missing_fields(
    request: HistoricalEstimationRequest,
    user=Depends(get_current_user),
):
    """
    Estimate missing monthly electricity bill fields.

    Access:
    - Manager
    - Analyst
    - Staff

    Historical records must be supplied by the caller.
    This endpoint does not retrieve or write Firestore data.
    """

    if user["role"] not in {"manager", "analyst", "staff"}:
        raise HTTPException(
            status_code=403,
            detail=(
                "You do not have permission "
                "to request historical estimations."
            ),
        )

    try:
        logger.info(
            "Historical estimation requested by user: %s",
            user["uid"],
        )

        result = estimate_missing_energy_fields(
            facility_id=request.facility_id,
            extracted_fields=request.extracted_fields,
            facility_data=request.facility_data,
            history_records=request.history_records,
        )

        logger.info(
            "Historical estimation completed for user: %s",
            user["uid"],
        )

        return result

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    except Exception as error:
        logger.exception(
            "Historical estimation failed for user: %s",
            user["uid"],
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to complete historical estimation.",
        ) from error
