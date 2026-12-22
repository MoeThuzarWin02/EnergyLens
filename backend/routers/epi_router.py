
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from services.auth_service import get_current_user
from services.epi_service import calculate_epi


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/analytics",
    tags=["Analytics"]
)


class EPIRequest(BaseModel):
    facilities: list[dict] = Field(default_factory=list)


@router.post("/epi")
def calculate_epi_endpoint(
    request: EPIRequest,
    user=Depends(get_current_user)
):
    """
    Calculate Energy Performance Index.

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
                "can access EPI analysis."
            )
        )

    try:
        logger.info(
            "EPI analysis requested by user: %s",
            user["uid"]
        )

        result = calculate_epi(
            facilities=request.facilities
        )

        logger.info(
            "EPI analysis completed for user: %s",
            user["uid"]
        )

        return result

    except ValueError as error:
        logger.warning(
            "EPI validation error for user %s: %s",
            user["uid"],
            error
        )

        raise HTTPException(
            status_code=422,
            detail=str(error)
        ) from error

    except Exception as error:
        logger.exception(
            "Unexpected EPI error for user: %s",
            user["uid"]
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "An unexpected error occurred during EPI analysis."
            )
        ) from error
