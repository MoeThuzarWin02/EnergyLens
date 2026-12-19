
from services.pca_service import perform_pca


rows = []

for i in range(20):
    rows.append({
        "facility_id": "F001" if i < 10 else "F002",
        "electricity_consumption_kwh": 100 + i * 5,
        "peak_demand_kw": 20 + i * 2,
        "energy_use_intensity": 5 + i * 0.3,
        "electricity_cost": 50 + i * 3,
        "cost_per_kwh": 0.5 + i * 0.01,
        "temperature": 25 + i * 0.2,
        "humidity": 60 + i,
        "rainfall": 2 + i * 0.1,
        "solar_radiation": 300 + i * 10,
    })


result = perform_pca(rows)

print("PCA mathematical test successful!")
print("Observations:", result["observationCount"])
print("Variables:", result["variableCount"])
print("Components:", len(result["components"]))
print("Explained variance:", result["varianceExplained"])

print("\nComponents:")

for component in result["components"]:
    print(component)

print("\nFacility scores:")

for facility in result["facilityScores"]:
    print(facility)
