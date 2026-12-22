
import logging

from fastapi import (
    APIRouter,
    Depends,
    HTTPException,
    Query,
)
from pydantic import BaseModel, Field

from services.auth_service import get_current_user

from services.prediction_service import (
    get_predictions,
    get_prediction_page,
)


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/predictions",
    tags=["Predictions"]
)


# ==========================================
# REQUEST MODEL
# ==========================================

class PredictionRequest(BaseModel):
    records: list[dict] = Field(default_factory=list)


# ==========================================
# GET PAGINATED PREDICTIONS FROM FIRESTORE
# ==========================================

@router.get("")
def get_prediction_page_endpoint(
    limit: int = Query(default=10, ge=1, le=100),
    cursor: str | None = Query(default=None),
    facility_id: str | None = Query(default=None),
    user=Depends(get_current_user),
):
    """
    Retrieve paginated prediction records directly
    from Firestore.

    Access is determined by the authenticated role.

    Manager: All prediction records.
    Analyst: Predictions from active facilities.
    Staff: Predictions from assigned facilities.
    Stakeholder: Predictions from assigned facilities.

    Read-only endpoint.
    """

    try:
        result = get_prediction_page(
    user=user,
    limit=limit,
    cursor=cursor,
    facility_id=facility_id,
)

        logger.info(
            "Prediction page retrieved for user %s: %s records",
            user["uid"],
            result["totalRecords"],
        )

        return result
    
    except PermissionError as error:
        raise HTTPException(
            status_code=403,
            detail=str(error),
        ) from error

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    except Exception as error:
        logger.exception(
            "Prediction retrieval failed for user %s",
            user["uid"],
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve prediction records.",
        ) from error


# ==========================================
# POST LEGACY PREDICTION VALIDATION
# Retained for backward compatibility
# ==========================================

@router.post("")
def get_predictions_endpoint(
    request: PredictionRequest,
    user=Depends(get_current_user),
):
    """
    Validate and filter supplied prediction records.

    Does not retrieve data from Firestore.
    Retained for existing frontend compatibility.
    """

    try:
        return get_predictions(
            request.records,
            user,
        )

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    except Exception as error:
        logger.exception(
            "Prediction API error for user %s",
            user["uid"],
        )

        raise HTTPException(
            status_code=500,
            detail="Prediction processing failed.",
        ) from error
