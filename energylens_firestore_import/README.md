# EnergyLens Firestore dataset importer

This importer is **dry-run by default**. It does not write anything unless `--apply` is supplied. It uses deterministic document IDs and `merge=True`, so re-running it updates matching documents without deleting unrelated fields.

## Important safety notes

- Do not commit or share your Firebase service-account JSON file.
- Use a service account with only the permissions needed for this import.
- Start with `facilities` and `equipment`, then import the hourly and monthly datasets.
- Review dry-run counts before using `--apply`.
- Existing Firestore documents are merged. The script does not delete documents.
- `equipment_energy_data` is generated from the wide equipment columns in the hourly Parquet file.
- Operational and analytics collections are intentionally not imported yet because their outputs need confirmed definitions or model calculations.

## 1. Place files

Extract the supplied `EnergyLens_Synthetic_Master-20261129T070815Z-1-001.zip` beside `import_data.py`, or provide `--dataset-dir` pointing to the extracted `EnergyLens_Synthetic_Master` folder.

## 2. Install dependencies

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

## 3. Configure credentials

Download a Firebase Admin service-account key from Firebase Console > Project settings > Service accounts. Store it outside the source repository, then set the path in PowerShell:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS="C:\secure\energylens-service-account.json"
```

Never upload this key to GitHub or send it in chat.

## 4. Dry-run first (no writes)

```powershell
python import_data.py --collections facilities equipment energy_data
```

Then review the counts. For the first run, import master data first:

```powershell
python import_data.py --collections facilities equipment --apply
```

Then hourly energy and equipment readings:

```powershell
python import_data.py --collections energy_data --apply
```

**Note:** the `energy_data` builder also prepares the corresponding `equipment_energy_data` documents. To import both, select `energy_data` and the script currently also writes the equipment records as part of that builder. The `equipment_energy_data` collection is therefore populated during this command.

Environmental records:

```powershell
python import_data.py --collections environmental_data --apply
```

Monthly costs and tariff metadata:

```powershell
python import_data.py --collections cost_data tariff_data --apply
```

Add `--skip-existing` if you want to skip rather than merge already-existing documents.

## Current scope

Supported import collections: `facilities`, `equipment`, `energy_data` (including its equipment readings), `environmental_data`, `cost_data`, and `tariff_data`.

Not yet imported: `operational_data`, predictions, anomalies, feature importance, scenario analysis, equipment analysis, correlation results, consumption statistics, visualization configuration and processing logs. These require confirmed business rules, model outputs or application-generated records.
