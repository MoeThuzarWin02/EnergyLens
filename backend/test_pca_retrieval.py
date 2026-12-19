
from unittest.mock import MagicMock, patch

from services.pca_service import get_collection_records


def test_batch_retrieval_groups_records_by_facility():

    fake_documents = [
        MagicMock(
            id="energy_001",
            to_dict=lambda: {
                "facility_id": "F001",
                "electricity_consumption_kwh": 120
            }
        ),
        MagicMock(
            id="energy_002",
            to_dict=lambda: {
                "facility_id": "F002",
                "electricity_consumption_kwh": 150
            }
        ),
        MagicMock(
            id="energy_003",
            to_dict=lambda: {
                "facility_id": "F001",
                "electricity_consumption_kwh": 180
            }
        )
    ]

    mock_query = MagicMock()
    mock_query.stream.return_value = fake_documents

    mock_collection = MagicMock()
    mock_collection.where.return_value = mock_query

    mock_db = MagicMock()
    mock_db.collection.return_value = mock_collection

    with patch(
        "services.pca_service.db",
        mock_db
    ):

        result = get_collection_records(
            "energy_data",
            ["F001", "F002"]
        )

    assert len(result["F001"]) == 2
    assert len(result["F002"]) == 1

    assert result["F001"][0]["_document_id"] == "energy_001"
    assert result["F002"][0]["_document_id"] == "energy_002"

    assert mock_collection.where.call_args.args == (
        "facility_id",
        "in",
        ["F001", "F002"]
    )


def test_empty_facility_list_returns_empty_result():

    with patch("services.pca_service.db") as mock_db:

        result = get_collection_records(
            "energy_data",
            []
        )

        assert result == {}
        mock_db.collection.assert_not_called()
