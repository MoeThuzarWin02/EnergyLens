
import logging

from fastapi import APIRouter, Depends, HTTPException
from google.api_core.exceptions import (
    ResourceExhausted,
    DeadlineExceeded,
    ServiceUnavailable,
)

from services.auth_service import get_current_user
from services.pca_service import get_pca_results


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/analytics",
    tags=["Analytics"]
)


@router.get("/pca")
def calculate_pca_endpoint(
    user=Depends(get_current_user)
):
    """
    Calculate PCA results for authorized EnergyLens users.

    Access:
    - Manager
    - Analyst
    """

    # Authorization
    if user["role"] not in {"manager", "analyst"}:
        raise HTTPException(
            status_code=403,
            detail=(
                "Only Managers and Analysts "
                "can access PCA analysis."
            )
        )

    try:
        logger.info(
            "PCA analysis requested by user: %s",
            user["uid"]
        )

        result = get_pca_results()

        logger.info(
            "PCA analysis completed successfully for user: %s",
            user["uid"]
        )

        return result

    except HTTPException:
        raise

    except ValueError as error:
        logger.warning(
            "PCA validation error for user %s: %s",
            user["uid"],
            error
        )

        raise HTTPException(
            status_code=422,
            detail=str(error)
        ) from error

    except ResourceExhausted as error:
        logger.exception(
            "Firestore quota exceeded during PCA analysis."
        )

        raise HTTPException(
            status_code=429,
            detail=(
                "PCA data retrieval is temporarily unavailable "
                "because the database quota has been exceeded."
            )
        ) from error

    except (DeadlineExceeded, ServiceUnavailable) as error:
        logger.exception(
            "Database service unavailable during PCA analysis."
        )

        raise HTTPException(
            status_code=503,
            detail=(
                "PCA analysis is temporarily unavailable. "
                "Please try again later."
            )
        ) from error

    except Exception as error:
        logger.exception(
            "Unexpected PCA error for user: %s",
            user["uid"]
        )

        raise HTTPException(
            status_code=500,
            detail=(
                "An unexpected error occurred "
                "while processing PCA analysis."
            )
        ) from error
