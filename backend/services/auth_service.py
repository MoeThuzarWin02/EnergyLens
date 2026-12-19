from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from firebase_admin import auth

from services.firebase_service import db

import logging

logger = logging.getLogger(__name__)

security = HTTPBearer(auto_error=False)


VALID_ROLES = {
    "manager",
    "analyst",
    "staff",
    "stakeholder",
}


OCR_PERMISSIONS = {
    "manager": {
        "view": True,
        "upload": True,
        "review": True,
        "correct": True,
        "approve": True,
        "reject": True,
        "delete": True,
    },
    "analyst": {
        "view": True,
        "upload": False,
        "review": True,
        "correct": False,
        "approve": False,
        "reject": False,
        "delete": False,
    },
    "staff": {
        "view": True,
        "upload": True,
        "review": True,
        "correct": True,
        "approve": True,
        "reject": True,
        "delete": False,
    },
    "stakeholder": {
        "view": False,
        "upload": False,
        "review": False,
        "correct": False,
        "approve": False,
        "reject": False,
        "delete": False,
    },
}



async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    """Verify Firebase ID token and retrieve active user profile."""

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is required."
        )

    # Step 1: Verify Firebase authentication token
    try:
        decoded_token = auth.verify_id_token(
            credentials.credentials,
            check_revoked=True
        )

        uid = decoded_token["uid"]

    except Exception:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token."
        )

    # Step 2: Retrieve user profile from Firestore
    try:
        user_snapshot = (
            db.collection("users")
            .document(uid)
            .get()
        )

    except Exception as error:
                    logger.exception(
                        "Firestore user profile retrieval failed for UID: %s",
                        uid
                    )
    
                    raise HTTPException(
                        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                        detail=(
                            "Authentication service is temporarily unavailable. "
                            "Please try again later."
                        )
                    ) from error

    # Step 3: Verify user profile
    if not user_snapshot.exists:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="EnergyLens user profile not found."
        )

    profile = user_snapshot.to_dict() or {}

    # Step 4: Verify account status
    if profile.get("active") is not True:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your EnergyLens account is inactive."
        )

    # Step 5: Verify assigned role
    role = profile.get("role")

    if role not in VALID_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid EnergyLens user role."
        )

    return {
        "uid": uid,
        "role": role,
        "profile": profile,
    }


def require_ocr_permission(action: str):
    """Create a dependency enforcing OCR role permissions."""

    if action not in {
        "view", "upload", "review", "correct",
        "approve", "reject", "delete"
    }:
        raise ValueError(f"Unknown OCR permission: {action}")

    async def permission_check(
        user=Depends(get_current_user)
    ):
        allowed = OCR_PERMISSIONS[user["role"]].get(action)

        if allowed is not True:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Permission denied: "
                    f"{user['role']} cannot {action} OCR documents."
                )
            )

        return user

    return permission_check
