
from unittest.mock import MagicMock, patch

from services import pca_service


def make_document(document_id, data):
    document = MagicMock()
    document.id = document_id
    document.to_dict.return_value = data
    return document


def test_complete_pca_retrieval_pipeline():

    facility_ids = [
        f"F{i:03d}" for i in range(1, 11)
    ]

    facilities = [
        make_document(
            facility_id,
            {"active": True}
        )
        for facility_id in facility_ids
    ]

    energy_documents = []
    cost_documents = []
    environmental_documents = []

    for index, facility_id in enumerate(facility_ids):

        energy_documents.append(
            make_document(
                f"energy_{facility_id}",
                {
                    "facility_id": facility_id,
                    "record_date": "2026-10-01T02:15:00Z",
                    "electricity_consumption_kwh": 100 + index,
                    "peak_demand_kw": 20 + index,
                    "energy_use_intensity": 5 + index,
                }
            )
        )

        cost_documents.append(
            make_document(
                f"cost_{facility_id}",
                {
                    "facility_id": facility_id,
                    "energy_id": f"energy_{facility_id}",
                    "electricity_cost": 50 + index,
                    "cost_per_kwh": 0.5,
                }
            )
        )

        environmental_documents.append(
            make_document(
                f"environment_{facility_id}",
                {
                    "facility_id": facility_id,
                    # Same UTC hour as the energy record
                    "timestamp": "2026-10-01T10:30:00+08:00",
                    "temperature": 25 + index,
                    "humidity": 60,
                    "rainfall": 2,
                    "solar_radiation": 300,
                }
            )
        )

    collection_data = {
        "facilities": facilities,
        "energy_data": energy_documents,
        "cost_data": cost_documents,
        "environmental_data": environmental_documents,
    }

    mock_db = MagicMock()

    def collection_side_effect(collection_name):

        mock_collection = MagicMock()

        if collection_name == "facilities":
            mock_collection.stream.return_value = facilities

        else:
            mock_query = MagicMock()

            mock_query.stream.return_value = (
                collection_data[collection_name]
            )

            mock_collection.where.return_value = mock_query

        return mock_collection

    mock_db.collection.side_effect = collection_side_effect

    expected_result = {
        "observationCount": 10,
        "components": [],
        "facilityScores": [],
    }

    with (
        patch.object(
            pca_service,
            "db",
            mock_db
        ),
        patch.object(
            pca_service,
            "perform_pca",
            return_value=expected_result
        ) as mock_pca
    ):

        result = pca_service._build_pca_results()

    # Verify all facilities contributed observations
    assert result["facilityCount"] == 10

    rows = mock_pca.call_args.args[0]

    assert len(rows) == 10

    # Verify energy-cost matching
    assert rows[0]["electricity_cost"] == 50
    assert rows[0]["cost_per_kwh"] == 0.5

    # Verify UTC environmental matching
    assert rows[0]["temperature"] == 25
    assert rows[0]["humidity"] == 60

    # Verify energy values
    assert rows[0]["electricity_consumption_kwh"] == 100
    assert rows[0]["peak_demand_kw"] == 20

    # Verify the last facility
    assert rows[9]["facility_id"] == "F010"
    assert rows[9]["electricity_cost"] == 59

    print("Complete PCA retrieval pipeline test passed!")


def test_hourly_timestamp_normalization():

    energy_time = "2026-10-01T02:15:00Z"

    environmental_time = (
        "2026-10-01T10:30:00+08:00"
    )

    assert (
        pca_service.get_hourly_key(energy_time)
        ==
        pca_service.get_hourly_key(environmental_time)
    )
