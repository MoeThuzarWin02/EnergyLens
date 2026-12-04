
import pandas as pd
from pathlib import Path

data_dir = Path("EnergyLens_Synthetic_Master")

df = pd.read_csv(
    data_dir / "facility_monthly_tariff_costs.csv"
)

print("\nSOURCE COLUMNS:")
print(df.columns.tolist())

print("\nTOTAL SOURCE ROWS:", len(df))

print("\nROWS PER FACILITY:")
print(df.groupby("facility_id").size())

print("\nMONTH VALUES:")
if "month" in df.columns:
    print(sorted(df["month"].astype(str).unique()))

print("\nFACILITY AND MONTH COMBINATIONS:")
print(
    df[["facility_id", "month"]]
    .drop_duplicates()
    .sort_values(["facility_id", "month"])
    .to_string(index=False)
)

print("\nDUPLICATE FACILITY-MONTH COMBINATIONS:")
print(
    df[df.duplicated(["facility_id", "month"], keep=False)]
    [["facility_id", "month"]]
    .to_string(index=False)
)
