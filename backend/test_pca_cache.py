
from unittest.mock import patch

from services import pca_service


def reset_cache():
    with pca_service._pca_cache_lock:
        pca_service._pca_cache["result"] = None
        pca_service._pca_cache["expires_at"] = 0


def test_pca_cache_reuses_results():
    reset_cache()

    mock_result = {
        "components": [{"component": "PC1"}],
        "facilityScores": []
    }

    with patch.object(
        pca_service,
        "_build_pca_results",
        return_value=mock_result
    ) as mock_build:

        first = pca_service.get_pca_results()
        second = pca_service.get_pca_results()

        assert first == second
        assert mock_build.call_count == 1

    reset_cache()


def test_pca_cache_returns_independent_copies():
    reset_cache()

    mock_result = {
        "components": [{"component": "PC1"}]
    }

    with patch.object(
        pca_service,
        "_build_pca_results",
        return_value=mock_result
    ):

        first = pca_service.get_pca_results()

        first["components"][0]["component"] = "CHANGED"

        second = pca_service.get_pca_results()

        assert second["components"][0]["component"] == "PC1"

    reset_cache()


def test_expired_cache_recalculates():
    reset_cache()

    mock_result = {
        "components": [{"component": "PC1"}]
    }

    with patch.object(
        pca_service,
        "_build_pca_results",
        return_value=mock_result
    ) as mock_build:

        pca_service.get_pca_results()

        with pca_service._pca_cache_lock:
            pca_service._pca_cache["expires_at"] = 0

        pca_service.get_pca_results()

        assert mock_build.call_count == 2

    reset_cache()
