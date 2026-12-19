
import asyncio
from unittest.mock import MagicMock, patch

import pytest
from fastapi import HTTPException

from services.auth_service import (
    get_current_user,
    require_ocr_permission,
    OCR_PERMISSIONS,
)


def make_credentials(token="test-token"):
    credentials = MagicMock()
    credentials.credentials = token
    return credentials


def mock_user_profile(role="manager", active=True):
    snapshot = MagicMock()
    snapshot.exists = True
    snapshot.to_dict.return_value = {
        "role": role,
        "active": active,
        "displayName": "Test User",
    }
    return snapshot


def setup_firestore(snapshot):
    mock_db = MagicMock()
    mock_db.collection.return_value.document.return_value.get.return_value = snapshot
    return mock_db


def test_missing_token_returns_401():

    with pytest.raises(HTTPException) as error:
        asyncio.run(get_current_user(credentials=None))

    assert error.value.status_code == 401


def test_invalid_token_returns_401():

    with patch(
        "services.auth_service.auth.verify_id_token",
        side_effect=Exception("Invalid token")
    ):

        with pytest.raises(HTTPException) as error:
            asyncio.run(
                get_current_user(
                    credentials=make_credentials()
                )
            )

    assert error.value.status_code == 401


def test_nonexistent_user_returns_403():

    snapshot = MagicMock()
    snapshot.exists = False

    with (
        patch(
            "services.auth_service.auth.verify_id_token",
            return_value={"uid": "test-uid"}
        ),
        patch(
            "services.auth_service.db",
            setup_firestore(snapshot)
        )
    ):

        with pytest.raises(HTTPException) as error:
            asyncio.run(
                get_current_user(
                    credentials=make_credentials()
                )
            )

    assert error.value.status_code == 403


def test_inactive_user_returns_403():

    snapshot = mock_user_profile(
        role="manager",
        active=False
    )

    with (
        patch(
            "services.auth_service.auth.verify_id_token",
            return_value={"uid": "test-uid"}
        ),
        patch(
            "services.auth_service.db",
            setup_firestore(snapshot)
        )
    ):

        with pytest.raises(HTTPException) as error:
            asyncio.run(
                get_current_user(
                    credentials=make_credentials()
                )
            )

    assert error.value.status_code == 403


def test_invalid_role_returns_403():

    snapshot = mock_user_profile(
        role="superadmin",
        active=True
    )

    with (
        patch(
            "services.auth_service.auth.verify_id_token",
            return_value={"uid": "test-uid"}
        ),
        patch(
            "services.auth_service.db",
            setup_firestore(snapshot)
        )
    ):

        with pytest.raises(HTTPException) as error:
            asyncio.run(
                get_current_user(
                    credentials=make_credentials()
                )
            )

    assert error.value.status_code == 403


@pytest.mark.parametrize(
    "role",
    ["manager", "analyst", "staff", "stakeholder"]
)
def test_valid_user_roles_are_accepted(role):

    snapshot = mock_user_profile(role=role)

    with (
        patch(
            "services.auth_service.auth.verify_id_token",
            return_value={"uid": "test-uid"}
        ) as mock_verify,
        patch(
            "services.auth_service.db",
            setup_firestore(snapshot)
        )
    ):

        result = asyncio.run(
            get_current_user(
                credentials=make_credentials()
            )
        )

    assert result["uid"] == "test-uid"
    assert result["role"] == role
    assert result["profile"]["active"] is True

    mock_verify.assert_called_once_with(
        "test-token",
        check_revoked=True
    )


def test_ocr_permission_matrix():

    for role, permissions in OCR_PERMISSIONS.items():

        user = {
            "uid": "test-uid",
            "role": role,
            "profile": {}
        }

        for action, allowed in permissions.items():

            dependency = require_ocr_permission(action)

            if allowed:
                result = asyncio.run(
                    dependency(user=user)
                )

                assert result == user

            else:
                with pytest.raises(HTTPException) as error:
                    asyncio.run(
                        dependency(user=user)
                    )

                assert error.value.status_code == 403


def test_unknown_ocr_permission_raises_error():

    with pytest.raises(ValueError):
        require_ocr_permission("unknown")
