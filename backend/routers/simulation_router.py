
import logging

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from services.auth_service import get_current_user
from services.simulation_service import (
    calculate_monthly_energy_baseline,
    find_monthly_cost_baseline,
    calculate_energy_simulation,
)


logger = logging.getLogger(__name__)

router = APIRouter(
    prefix="/api/simulation",
    tags=["Simulation"],
)


# ==========================================
# REQUEST MODELS
# ==========================================

class SimulationBaseRequest(BaseModel):
    facility_id: str = Field(min_length=1)
    selected_month: str = Field(
        pattern=r"^\d{4}-(0[1-9]|1[0-2])$"
    )
    energy_records: list[dict] = Field(default_factory=list)


class SimulationCostRequest(BaseModel):
    facility_id: str = Field(min_length=1)
    selected_month: str = Field(
        pattern=r"^\d{4}-(0[1-9]|1[0-2])$"
    )
    cost_records: list[dict] = Field(default_factory=list)
    cost_record_id: str | None = None


class SimulationRunRequest(SimulationBaseRequest):
    cost_records: list[dict] = Field(default_factory=list)
    reduction_percent: float = Field(ge=0, le=50)
    cost_record_id: str | None = None


# ==========================================
# AUTHORIZATION
# ==========================================

def verify_analysis_access(user):
    if user["role"] not in {"manager", "analyst"}:
        raise HTTPException(
            status_code=403,
            detail=(
                "Only Managers and Analysts "
                "can run energy simulations."
            ),
        )


# ==========================================
# ENERGY BASELINE
# ==========================================

@router.post("/baseline")
def get_energy_baseline(
    request: SimulationBaseRequest,
    user=Depends(get_current_user),
):
    verify_analysis_access(user)

    try:
        return calculate_monthly_energy_baseline(
            energy_records=request.energy_records,
            facility_id=request.facility_id,
            selected_month=request.selected_month,
        )

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    except Exception as error:
        logger.exception("Energy baseline calculation failed.")

        raise HTTPException(
            status_code=500,
            detail="Unable to calculate energy baseline.",
        ) from error


# ==========================================
# COST BASELINE
# ==========================================

@router.post("/cost-baseline")
def get_cost_baseline(
    request: SimulationCostRequest,
    user=Depends(get_current_user),
):
    verify_analysis_access(user)

    try:
        return find_monthly_cost_baseline(
            cost_records=request.cost_records,
            facility_id=request.facility_id,
            selected_month=request.selected_month,
            selected_cost_record_id=request.cost_record_id,
        )

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    except Exception as error:
        logger.exception("Cost baseline calculation failed.")

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve cost baseline.",
        ) from error


# ==========================================
# COMPLETE SIMULATION
# ==========================================

@router.post("/run")
def run_energy_simulation(
    request: SimulationRunRequest,
    user=Depends(get_current_user),
):
    verify_analysis_access(user)

    try:
        logger.info(
            "Simulation requested by user: %s",
            user["uid"],
        )

        result = calculate_energy_simulation(
            energy_records=request.energy_records,
            cost_records=request.cost_records,
            facility_id=request.facility_id,
            selected_month=request.selected_month,
            reduction_percent=request.reduction_percent,
            cost_record_id=request.cost_record_id,
        )

        logger.info(
            "Simulation completed for user: %s",
            user["uid"],
        )

        return result

    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        ) from error

    except Exception as error:
        logger.exception("Energy simulation failed.")

        raise HTTPException(
            status_code=500,
            detail="Unable to complete energy simulation.",
        ) from error
