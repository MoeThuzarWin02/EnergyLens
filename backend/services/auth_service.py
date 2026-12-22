from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPBearer, HTTPAuthorizationCredentials

from firebase_admin import auth

from services.firebase_service import db

import logging


logger = logging.getLogger(__name__)

security = HTTPBearer(auto_error=False)


# ==========================================
# VALID USER ROLES
# ==========================================

VALID_ROLES = {
    "manager",
    "analyst",
    "staff",
    "stakeholder",
}


# ==========================================
# OCR ROLE PERMISSIONS
# ==========================================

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


# ==========================================
# FIREBASE USER AUTHENTICATION
# ==========================================

async def get_current_user(
    credentials: HTTPAuthorizationCredentials = Depends(security)
):
    """
    Verify Firebase ID token and retrieve
    the authenticated EnergyLens user profile.
    """

    # ------------------------------------------
    # STEP 1: CHECK AUTHENTICATION HEADER
    # ------------------------------------------

    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication token is required."
        )

    # ------------------------------------------
    # STEP 2: VERIFY FIREBASE ID TOKEN
    # ------------------------------------------

    try:
        decoded_token = auth.verify_id_token(
            credentials.credentials,
            check_revoked=True
        )

        uid = decoded_token["uid"]

    except Exception as error:

        reason = str(error).lower()
        error_type = type(error).__name__

        if (
            "too early" in reason
            or "issued at" in reason
            or "clock skew" in reason
        ):
            category = "Clock synchronization issue"

        elif (
            "audience" in reason
            or "issuer" in reason
            or "aud claim" in reason
            or "iss claim" in reason
            or '"aud"' in reason
            or '"iss"' in reason
        ):
            category = "Firebase project mismatch"

        elif error_type == "ExpiredIdTokenError":
            category = "Authentication token expired"

        elif error_type == "RevokedIdTokenError":
            category = "Authentication token revoked"

        elif error_type == "UserDisabledError":
            category = "Firebase user account disabled"

        elif error_type == "CertificateFetchError":
            category = "Unable to retrieve Firebase certificates"

        elif "signature" in reason:
            category = "Invalid token signature"

        else:
            category = "Other token verification failure"

        logger.warning(
            "Firebase verification failed: %s - %s",
            error_type,
            category
        )

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token."
        ) from error

    # ------------------------------------------
    # STEP 3: RETRIEVE FIRESTORE USER PROFILE
    # ------------------------------------------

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

    # ------------------------------------------
    # STEP 4: CHECK USER PROFILE
    # ------------------------------------------

    if not user_snapshot.exists:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="EnergyLens user profile not found."
        )

    profile = user_snapshot.to_dict() or {}

    # ------------------------------------------
    # STEP 5: CHECK ACCOUNT STATUS
    # ------------------------------------------

    if profile.get("active") is not True:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your EnergyLens account is inactive."
        )

    # ------------------------------------------
    # STEP 6: CHECK USER ROLE
    # ------------------------------------------

    role = profile.get("role")

    if role not in VALID_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid EnergyLens user role."
        )

    # ------------------------------------------
    # STEP 7: RETURN AUTHENTICATED USER
    # ------------------------------------------

    return {
        "uid": uid,
        "role": role,
        "profile": profile,
    }


# ==========================================
# OCR PERMISSION CHECK
# ==========================================

def require_ocr_permission(action: str):
    """
    Enforce OCR permissions based on the
    authenticated EnergyLens user's role.
    """

    valid_actions = {
        "view",
        "upload",
        "review",
        "correct",
        "approve",
        "reject",
        "delete",
    }

    if action not in valid_actions:
        raise ValueError(
            f"Unknown OCR permission: {action}"
        )

    async def permission_check(
        user=Depends(get_current_user)
    ):

        allowed = OCR_PERMISSIONS.get(
            user["role"], {}
        ).get(action, False)

        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=(
                    f"Permission denied: "
                    f"{user['role']} cannot {action} OCR documents."
                )
            )

        return user

    return permission_check
