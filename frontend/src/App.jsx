import { useCallback, useEffect, useRef, useState } from "react";
import ProfilePage from "./components/ProfilePage";
import {
  loginUser,
  logoutUser,
  resetUserPassword,
  observeAuthState,
} from "./services/authService";

import { getCurrentUserProfile } from "./services/userService";

// Facility management
import {
  getAllFacilities,
  getUserFacilities,
} from "./services/facilityService";
import {
  createMonthlyBillRecords
} from "./services/monthlyBillService";
// FastAPI OCR connection
import {
  uploadOCRDocument,
  getOCRDocumentPreview,
} from "./services/ocrApiService";

import { BrowserMultiFormatReader } from "@zxing/browser";

import ManagerDashboard from "./ManagerDashboard";

import LoginPage from "./LoginPage";

import AnalystDashboard from "./AnalystDashboard";

import StakeholderDashboard from "./StakeholderDashboard";
import {

  ChartNoAxesCombined,

  House,

  Settings,

  FileText,

  LogOut,

  Bell,

  UserRound,

  ScanLine,

  CloudUpload,

  FileUp,

  Zap,

  Coins,

  Leaf,

  CalendarDays,

  Layers,

  Database,

  Activity,

  ChevronDown,

  CheckCircle2,

  ArrowLeft,

  Save,

  ClipboardList,

  X,

  Building2,

} from "lucide-react";

import "./App.css";

// ========================================

// SIDEBAR NAVIGATION

// ========================================

const navigationItems = [

  { label: "Home", icon: House },

  { label: "Settings", icon: Settings },

  { label: "Reports", icon: FileText },

  { label: "Logout", icon: LogOut },

];

// ========================================

// DASHBOARD FEATURE ITEMS

// ========================================

const manualEntryItems = [

  { title: "Energy Data Entry", icon: Zap, color: "blue" },

  { title: "Cost Data Entry", icon: Coins, color: "green" },

  { title: "Operational Data Entry", icon: Leaf, color: "purple" },

  { title: "Environmental Data Entry", icon: CalendarDays, color: "orange" },

  { title: "Equipment Registration", icon: Layers, color: "blue" },

];

const recordsItems = [

  { title: "Energy Records", icon: Zap, color: "blue" },

  { title: "Cost Records", icon: Database, color: "green" },

  { title: "Operational Records", icon: Settings, color: "purple" },

  { title: "Equipment Records", icon: FileText, color: "purple" },

  { title: "Environmental Records", icon: Leaf, color: "blue" },

];

// ========================================

// ENTRY FORM CONFIGURATIONS

// All fields are optional.

// Preliminary structure only.

// ========================================

// Convert OCR billing periods such as 01/10/2026 - 31/10/2026
// into date-input values. Unrecognised dates remain blank for Staff entry.
function parseBillingPeriod(period) {
  if (!period) return { start: "", end: "" };

  const matches = [...String(period).matchAll(
    /(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})/g
  )];

  const toISO = (match) => {
    if (!match) return "";
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    const date = new Date(year, month - 1, day);

    if (
      date.getFullYear() !== year ||
      date.getMonth() !== month - 1 ||
      date.getDate() !== day
    ) return "";

    return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  };

  return {
    start: toISO(matches[0]),
    end: toISO(matches[1]),
  };
}

const entryPages = {

  "Energy Data Entry": {

    title: "Energy Data Entry",

    description: "Record energy consumption and meter information.",

    barcodeField: "meter_number",

    icon: Zap,

    sections: [

      {

        title: "General Information",

        fields: [

          {

            name: "facility",

            label: "Facility Name",

            placeholder: "Enter facility name",

          },

          {

            name: "record_date",

            label: "Record Date",

            type: "date",

          },

          {

            name: "meter_number",

            label: "Meter Number",

            placeholder: "Enter meter number",

          },

          {

            name: "energy_source",

            label: "Energy Source",

            type: "select",

            options: [

              "Electricity",

              "Diesel",

              "Natural Gas",

              "LPG",

              "Solar",

              "Other",

            ],

          },

          {

            name: "meter_type",

            label: "Meter Type",

            type: "select",

            options: [

              "Main Meter",

              "Sub Meter",

              "Other",

            ],

          },

        ],

      },

      {

        title: "Energy Consumption",

        fields: [

          {

            name: "consumption",

            label: "Total Consumption",

            type: "number",

            placeholder: "Enter consumption",

          },

          {

            name: "consumption_unit",

            label: "Consumption Unit",

            type: "select",

            options: ["kWh", "MWh", "Litre", "mÂ³", "Other"],

          },

          {

            name: "peak_consumption",

            label: "Peak Consumption",

            type: "number",

            placeholder: "Enter peak consumption",

          },

          {

            name: "off_peak_consumption",

            label: "Off-Peak Consumption",

            type: "number",

            placeholder: "Enter off-peak consumption",

          },

          {

            name: "demand",

            label: "Maximum Demand",

            type: "number",

            placeholder: "Enter maximum demand",

          },

          {

            name: "demand_unit",

            label: "Demand Unit",

            type: "select",

            options: ["kW", "kVA", "Other"],

          },

        ],

      },

      {

        title: "Additional Information",

        fields: [

          {

            name: "remarks",

            label: "Remarks",

            type: "textarea",

            placeholder: "Enter additional information...",

            fullWidth: true,

          },

        ],

      },

    ],

  },

  "Cost Data Entry": {

    title: "Cost Data Entry",

    description: "Record utility expenses, billing and cost information.",

    barcodeField: "invoice_reference",

    icon: Coins,

    sections: [

      {

        title: "Billing Information",

        fields: [

          {

            name: "facility",

            label: "Facility Name",

            placeholder: "Enter facility name",

          },

          {

            name: "billing_start",

            label: "Billing Period Start",

            type: "date",

          },

          {

            name: "billing_end",

            label: "Billing Period End",

            type: "date",

          },

          {
            name: "consumption",
            label: "Electricity Consumption (kWh)",
            type: "number",
            placeholder: "Enter monthly consumption",
          },
          {
            name: "demand",
            label: "Peak Demand (kW)",
            type: "number",
            placeholder: "Enter maximum demand",
          },
          {
            name: "historical_consumption",
            label: "Historical Average Consumption (kWh)",
            type: "number",
            placeholder: "Approve historical estimate or enter value",
          },
          {
            name: "energy_use_intensity",
            label: "Energy Use Intensity (kWh/m²)",
            type: "number",
            placeholder: "Approve calculated estimate or enter value",
          },

          {

            name: "cost_category",

            label: "Cost Category",

            type: "select",

            options: [

              "Electricity",

              "Fuel",

              "Water",

              "Maintenance",

              "Other",

            ],

          },

          {

            name: "invoice_reference",

            label: "Invoice / Reference Number",

            placeholder: "Enter reference number",

          },

        ],

      },

      {

        title: "Financial Information",

        fields: [

          {

            name: "amount",

            label: "Amount",

            type: "number",

            placeholder: "Enter amount",

          },

          {

            name: "currency",

            label: "Currency",

            type: "select",

            options: ["MYR (RM)", "USD", "Other"],

          },

          {

            name: "tax_amount",

            label: "Tax Amount",

            type: "number",

            placeholder: "Enter tax amount",

          },

          {

            name: "total_amount",

            label: "Total Amount",

            type: "number",

            placeholder: "Enter total amount",

          },

        ],

      },

      {

        title: "Additional Information",

        fields: [

          {

            name: "remarks",

            label: "Remarks",

            type: "textarea",

            placeholder: "Enter additional information...",

            fullWidth: true,

          },

        ],

      },

    ],

  },

  "Operational Data Entry": {

    title: "Operational Data Entry",

    description: "Record operational activities and performance measurements.",

    barcodeField: "reference_code",

    icon: Activity,

    sections: [

      {

        title: "General Information",

        fields: [

          {

            name: "facility",

            label: "Facility Name",

            placeholder: "Enter facility name",

          },

          {

            name: "record_date",

            label: "Reporting Date",

            type: "date",

          },

          {

            name: "department",

            label: "Department / Area",

            placeholder: "Enter department or area",

          },

          {

            name: "activity",

            label: "Process / Activity",

            placeholder: "Enter process or activity",

          },

          {

            name: "reference_code",

            label: "Asset / Reference ID",

            placeholder: "Optional barcode or reference ID",

          },

        ],

      },

      {

        title: "Operational Measurements",

        fields: [

          {

            name: "metric_name",

            label: "Measurement / Metric Name",

            placeholder: "Enter metric name",

          },

          {

            name: "metric_value",

            label: "Measured Value",

            type: "number",

            placeholder: "Enter measured value",

          },

          {

            name: "unit",

            label: "Unit",

            placeholder: "Enter measurement unit",

          },

          {

            name: "reporting_period",

            label: "Reporting Period",

            placeholder: "e.g. Monthly, Quarterly",

          },

        ],

      },

      {

        title: "Additional Information",

        fields: [

          {

            name: "remarks",

            label: "Remarks",

            type: "textarea",

            placeholder: "Enter operational notes...",

            fullWidth: true,

          },

        ],

      },

    ],

  },

  "Environmental Data Entry": {

    title: "Environmental Data Entry",

    description: "Record environmental indicators and measurements.",

    barcodeField: "reference_code",

    icon: Leaf,

    sections: [

      {

        title: "General Information",

        fields: [

          {

            name: "facility",

            label: "Facility Name",

            placeholder: "Enter facility name",

          },

          {

            name: "record_date",

            label: "Reporting Date",

            type: "date",

          },

          {

            name: "indicator",

            label: "Environmental Indicator",

            type: "select",

            options: [

              "Greenhouse Gas Emissions",

              "Water Consumption",

              "Waste Generated",

              "Waste Recycled",

              "Air Emissions",

              "Other",

            ],

          },

          {

            name: "emission_scope",

            label: "Emission Scope (If Applicable)",

            type: "select",

            options: [

              "Not Applicable",

              "Scope 1",

              "Scope 2",

              "Scope 3",

            ],

          },

          {

            name: "reference_code",

            label: "Sample / Reference ID",

            placeholder: "Optional barcode or sample reference",

          },

        ],

      },

      {

        title: "Environmental Measurements",

        fields: [

          {

            name: "measured_value",

            label: "Measured Value",

            type: "number",

            placeholder: "Enter measured value",

          },

          {

            name: "unit",

            label: "Measurement Unit",

            placeholder: "e.g. kgCO2e, mÂ³, tonnes",

          },

          {

            name: "emission_factor",

            label: "Emission Factor (If Applicable)",

            type: "number",

            placeholder: "Enter emission factor",

          },

          {

            name: "reporting_period",

            label: "Reporting Period",

            placeholder: "e.g. Monthly, Annually",

          },

        ],

      },

      {

        title: "Additional Information",

        fields: [

          {

            name: "remarks",

            label: "Remarks",

            type: "textarea",

            placeholder: "Enter environmental notes...",

            fullWidth: true,

          },

        ],

      },

    ],

  },

  "Equipment Registration": {

    title: "Equipment Registration",

    description: "Register equipment and record basic asset information.",

    barcodeField: "equipment_id",

    icon: Layers,

    sections: [

      {

        title: "Equipment Information",

        fields: [

          {

            name: "equipment_name",

            label: "Equipment Name",

            placeholder: "Enter equipment name",

          },

          {

            name: "equipment_id",

            label: "Equipment ID",

            placeholder: "Enter equipment ID",

          },

          {

            name: "equipment_type",

            label: "Equipment Type",

            type: "select",

            options: [

              "HVAC",

              "Boiler",

              "Chiller",

              "Pump",

              "Motor",

              "Lighting",

              "Other",

            ],

          },

          {

            name: "facility",

            label: "Facility Name",

            placeholder: "Enter facility name",

          },

          {

            name: "location",

            label: "Installation Location",

            placeholder: "Enter location",

          },

          {

            name: "department",

            label: "Department",

            placeholder: "Enter department",

          },

        ],

      },

      {

        title: "Technical Information",

        fields: [

          {

            name: "manufacturer",

            label: "Manufacturer",

            placeholder: "Enter manufacturer",

          },

          {

            name: "model",

            label: "Model Number",

            placeholder: "Enter model number",

          },

          {

            name: "rated_capacity",

            label: "Rated Capacity",

            type: "number",

            placeholder: "Enter rated capacity",

          },

          {

            name: "capacity_unit",

            label: "Capacity Unit",

            type: "select",

            options: ["kW", "kVA", "HP", "RT", "Other"],

          },

          {

            name: "installation_date",

            label: "Installation Date",

            type: "date",

          },

          {

            name: "operating_status",

            label: "Operating Status",

            type: "select",

            options: [

              "Operational",

              "Under Maintenance",

              "Decommissioned",

              "Other",

            ],

          },

        ],

      },

      {

        title: "Additional Information",

        fields: [

          {

            name: "remarks",

            label: "Remarks",

            type: "textarea",

            placeholder: "Enter equipment notes...",

            fullWidth: true,

          },

        ],

      },

    ],

  },

};

// ========================================

const recordPageConfigs = {

  "Energy Records": {

    title: "Energy Records",

    entryTitle: "Energy Data Entry",

    description: "View energy consumption records.",

    columns: [

      { key: "facility", label: "Facility" },

      { key: "record_date", label: "Record Date" },

      { key: "meter_number", label: "Meter Number" },

      { key: "energy_source", label: "Energy Source" },

      { key: "consumption", label: "Consumption" },

      { key: "consumption_unit", label: "Unit" },

      { key: "savedAt", label: "Saved At" },

    ],

  },

  "Cost Records": {

    title: "Cost Records",

    entryTitle: "Cost Data Entry",

    description: "View utility expenses and billing records.",

    columns: [

      { key: "facility", label: "Facility" },

      { key: "billing_start", label: "Billing Start" },

      { key: "billing_end", label: "Billing End" },

      { key: "cost_category", label: "Category" },

      { key: "invoice_reference", label: "Invoice Reference" },

      { key: "amount", label: "Amount" },

      { key: "total_amount", label: "Total Amount" },

      { key: "savedAt", label: "Saved At" },

    ],

  },

  "Operational Records": {

    title: "Operational Records",

    entryTitle: "Operational Data Entry",

    description: "View operational measurements and activities.",

    columns: [

      { key: "facility", label: "Facility" },

      { key: "record_date", label: "Date" },

      { key: "department", label: "Department" },

      { key: "activity", label: "Activity" },

      { key: "reference_code", label: "Reference ID" },

      { key: "metric_name", label: "Metric" },

      { key: "metric_value", label: "Value" },

      { key: "unit", label: "Unit" },

      { key: "savedAt", label: "Saved At" },

    ],

  },

  "Equipment Records": {

    title: "Equipment Records",

    entryTitle: "Equipment Registration",

    description: "View registered equipment and asset information.",

    columns: [

      { key: "equipment_name", label: "Equipment Name" },

      { key: "equipment_id", label: "Equipment ID" },

      { key: "equipment_type", label: "Type" },

      { key: "facility", label: "Facility" },

      { key: "location", label: "Location" },

      { key: "manufacturer", label: "Manufacturer" },

      { key: "operating_status", label: "Status" },

      { key: "savedAt", label: "Saved At" },

    ],

  },

  "Environmental Records": {

    title: "Environmental Records",

    entryTitle: "Environmental Data Entry",

    description: "View environmental measurements and indicators.",

    columns: [

      { key: "facility", label: "Facility" },

      { key: "record_date", label: "Date" },

      { key: "indicator", label: "Indicator" },

      { key: "emission_scope", label: "Emission Scope" },

      { key: "reference_code", label: "Sample / Reference ID" },

      { key: "measured_value", label: "Measured Value" },

      { key: "unit", label: "Unit" },

      { key: "emission_factor", label: "Emission Factor" },

      { key: "savedAt", label: "Saved At" },

    ],

  },

};

// REUSABLE FEATURE CARD

// ========================================

function FeatureCard({ item, onClick }) {

  const Icon = item.icon;

  return (

    <button

      type="button"

      className="feature-card"

      onClick={() => onClick(item.title)}

    >

      <span className={`feature-icon ${item.color}`}>

        <Icon size={23} strokeWidth={2} />

      </span>

      <span className="feature-title">

        {item.title}

      </span>

      <span className="available-badge">

        <span className="available-dot" />

        Available

      </span>

    </button>

  );

}

// ========================================

// PANEL HEADER

// ========================================

function PanelHeader({ icon: Icon, title }) {

  return (

    <div className="panel-header">

      <span className="panel-heading-icon">

        <Icon size={25} strokeWidth={2.2} />

      </span>

      <h2>{title}</h2>

    </div>

  );

}

// ========================================

// SIDEBAR

// ========================================

function Sidebar({ activeNav, onNavigate }) {

  return (

    <aside className="sidebar">

      <div className="brand">

        <ChartNoAxesCombined size={31} strokeWidth={2.2} />

        <span>EnergyLens</span>

      </div>

      <nav className="sidebar-nav">

        {navigationItems.map((item) => {

          const Icon = item.icon;

          return (

            <button

              type="button"

              key={item.label}

              className={`nav-item ${

                activeNav === item.label ? "active" : ""

              }`}

              onClick={() => onNavigate(item.label)}

            >

              <Icon size={21} strokeWidth={2} />

              <span>{item.label}</span>

            </button>

          );

        })}

      </nav>

      <div className="sidebar-decoration" aria-hidden="true">

        <span />

        <span />

        <span />

        <span />

      </div>

    </aside>

  );

}

// ========================================

// REUSABLE ENTRY FORM FIELD

// ========================================


function EntryField({ field, value, onChange }) {
  const id = `entry-${field.name}`;

  return (
    <div
      className={`entry-field ${
        field.fullWidth ? "full-width" : ""
      }`}
    >
      <label htmlFor={id}>
        {field.label}
        <span className="field-required">
          * Required
        </span>
      </label>

      {field.type === "select" ? (
        <select
          id={id}
          name={field.name}
          value={value ?? ""}
          required
          onChange={(event) =>
            onChange(field.name, event.target.value)
          }
        >
          <option value="" disabled>
            Select {field.label}
          </option>

          {field.options.map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      ) : field.type === "textarea" ? (
        <textarea
          id={id}
          name={field.name}
          rows={4}
          value={value ?? ""}
          placeholder={field.placeholder || "Enter information"}
          required
          onChange={(event) =>
            onChange(field.name, event.target.value)
          }
        />
      ) : (
        <input
          id={id}
          name={field.name}
          type={field.type || "text"}
          step={
            field.type === "number" ? "any" : undefined
          }
          min={
            field.type === "number" ? "0" : undefined
          }
          value={value ?? ""}
          placeholder={field.placeholder || "Enter information"}
          required
          onChange={(event) =>
            onChange(field.name, event.target.value)
          }
        />
      )}
    </div>
  );
}

// ========================================

// ========================================

// BARCODE / QR CODE SCANNER

// ========================================

function BarcodeScanner({ onDetected, onClose }) {

  const videoRef = useRef(null);

  const [cameraError, setCameraError] = useState("");

  useEffect(() => {

    let active = true;

    let controls = null;

    const reader = new BrowserMultiFormatReader();

    reader

      .decodeFromVideoDevice(

        undefined,

        videoRef.current,

        (result, _error, callbackControls) => {

          if (callbackControls) {

            controls = callbackControls;

          }

          if (result && active) {

            active = false;

            controls?.stop();

            onDetected(result.getText());

          }

        }

      )

      .then((startedControls) => {

        controls = startedControls;

        if (!active) {

          startedControls.stop();

        }

      })

      .catch((error) => {

        if (!active) return;

        if (error?.name === "NotAllowedError") {

          setCameraError(

            "Camera permission was denied. Allow camera access in your browser settings and try again."

          );

        } else {

          setCameraError(

            "Unable to start the camera. Check that a camera is connected and that this page is using localhost or HTTPS."

          );

        }

      });

    return () => {

      active = false;

      controls?.stop();

    };

  }, [onDetected]);

  return (

    <div

      className="barcode-modal-backdrop"

      role="presentation"

      onMouseDown={(event) => {

        if (event.target === event.currentTarget) {

          onClose();

        }

      }}

    >

      <section

        className="barcode-modal"

        role="dialog"

        aria-modal="true"

        aria-labelledby="barcode-modal-title"

      >

        <div className="barcode-modal-header">

          <div>

            <span className="entry-eyebrow">ENERGYLENS SCANNER</span>

            <h2 id="barcode-modal-title">Scan barcode or QR code</h2>

            <p>Position the code inside the camera frame.</p>

          </div>

          <button

            type="button"

            className="barcode-modal-close"

            onClick={onClose}

            aria-label="Close scanner"

          >

            <X size={20} />

          </button>

        </div>

        <div className="barcode-video-frame">

          <video

            ref={videoRef}

            className="barcode-video"

            autoPlay

            muted

            playsInline

          />

          <span className="barcode-scan-guide" aria-hidden="true" />

        </div>

        {cameraError ? (

          <p className="barcode-camera-error" role="alert">

            {cameraError}

          </p>

        ) : (

          <p className="barcode-camera-hint">

            Keep the barcode or QR code steady and clearly visible.

          </p>

        )}

        <div className="barcode-modal-actions">

          <button

            type="button"

            className="entry-cancel-button"

            onClick={onClose}

          >

            Cancel

          </button>

        </div>

      </section>

    </div>

  );

}

// FIVE ENTRY PAGES

// ========================================

function EntryPage({

  config,

  onBack,

  onSave,

  savedCount,

}) {

  const Icon = config.icon;

  const [formData, setFormData] = useState({});

  const [scannerOpen, setScannerOpen] = useState(false);

  const [scanMessage, setScanMessage] = useState("");

  const barcodeTargetLabel =

    config.sections

      .flatMap((section) => section.fields)

      .find((field) => field.name === config.barcodeField)?.label ||

    "reference field";

  const handleBarcodeDetected = useCallback(

    (scannedValue) => {

      setFormData((current) => ({

        ...current,

        [config.barcodeField]: scannedValue,

      }));

      setScanMessage(`Scanned value added to ${barcodeTargetLabel}.`);

      setScannerOpen(false);

    },

    [config.barcodeField, barcodeTargetLabel]

  );

  const handleChange = (name, value) => {

    setFormData((current) => ({

      ...current,

      [name]: value,

    }));

  };

  const handleSubmit = (event) => {

    event.preventDefault();

    onSave(config.title, formData);

    setFormData({});

  };

  return (

    <section className="entry-page">

      {/* PAGE HEADER */}

      <div className="entry-page-top">

        <button

          type="button"

          className="back-home-button"

          onClick={onBack}

        >

          <ArrowLeft size={17} />

          Back to Dashboard

        </button>

        <div className="entry-count">

          <ClipboardList size={17} />

          <span>{savedCount} saved this session</span>

        </div>

      </div>

      {/* TITLE */}

      <div className="entry-page-heading">

        <div className="entry-title-icon">

          <Icon size={27} />

        </div>

        <div>

          <span className="entry-eyebrow">

            STAFF WORKSPACE / MANUAL DATA ENTRY

          </span>

          <h1>{config.title}</h1>

          <p>{config.description}</p>

        </div>

      </div>

      {/* OPTIONAL FIELD NOTICE */}

      <div className="entry-info-note">

        <CheckCircle2 size={18} />

        <span>

          All fields are optional. Enter the information

          currently available to you.

        </span>

      </div>

      {/* ENTRY FORM */}

      <form

        className="entry-form-card"

        onSubmit={handleSubmit}

      >

        <div className="entry-barcode-toolbar">

          <div className="entry-barcode-copy">

            <span className="entry-barcode-kicker">OPTIONAL QUICK INPUT</span>

            <strong>Barcode / QR code scanning</strong>

            <p>

              Scan to fill <b>{barcodeTargetLabel}</b>. You can also enter

              this information manually.

            </p>

          </div>

          <button

            type="button"

            className="entry-barcode-button"

            onClick={() => {

              setScanMessage("");

              setScannerOpen(true);

            }}

          >

            <ScanLine size={18} />

            Scan Barcode

          </button>

        </div>

        {scanMessage && (

          <p className="barcode-success-message" role="status">

            <CheckCircle2 size={16} />

            {scanMessage}

          </p>

        )}

        {config.sections.map((section, index) => (

          <section

            className="entry-section"

            key={section.title}

          >

            <div className="entry-section-heading">

              <span className="section-number">

                {String(index + 1).padStart(2, "0")}

              </span>

              <h2>{section.title}</h2>

            </div>

            <div className="entry-fields-grid">

              {section.fields.map((field) => (

                <EntryField

                  key={field.name}

                  field={field}

                  value={formData[field.name] ?? ""}

                  onChange={handleChange}

                />

              ))}

            </div>

          </section>

        ))}

        {/* FORM FOOTER */}

        <div className="entry-form-footer">

          <span>

            <Building2 size={16} />

            EnergyLens Staff Entry

          </span>

          <div className="entry-form-actions">

            <button

              type="button"

              className="entry-cancel-button"

              onClick={() => {

                setFormData({});

                onBack();

              }}

            >

              Cancel

            </button>

            <button

              type="submit"

              className="entry-save-button"

            >

              <Save size={17} />

              Save Entry

            </button>

          </div>

        </div>

      </form>

      {scannerOpen && (

        <BarcodeScanner

          onDetected={handleBarcodeDetected}

          onClose={() => setScannerOpen(false)}

        />

      )}

      <p className="entry-disclaimer">

        Preliminary form structure. Field names and requirements

        will be reviewed after supervisor confirmation.

      </p>

    </section>

  );

}

// ========================================

// ========================================

// DATA RECORDS PAGE

// ========================================

function RecordPage({ config, records, onBack }) {

  const [searchTerm, setSearchTerm] = useState("");

  const normalizedSearch = searchTerm.trim().toLowerCase();

  const filteredRecords = records.filter((record) => {

    if (!normalizedSearch) return true;

    return config.columns.some((column) =>

      String(record[column.key] ?? "")

        .toLowerCase()

        .includes(normalizedSearch)

    );

  });

  return (

    <section className="entry-page record-page">

      <div className="entry-page-top">

        <button

          type="button"

          className="back-home-button"

          onClick={onBack}

        >

          <ArrowLeft size={17} />

          Back to Dashboard

        </button>

        <div className="entry-count">

          <ClipboardList size={17} />

          <span>{records.length} saved records</span>

        </div>

      </div>

      <div className="entry-page-heading">

        <div className="entry-title-icon">

          <Database size={27} />

        </div>

        <div>

          <span className="entry-eyebrow">

            STAFF WORKSPACE / DATA RECORDS

          </span>

          <h1>{config.title}</h1>

          <p>{config.description}</p>

        </div>

      </div>

      <div className="entry-info-note">

        <CheckCircle2 size={18} />

        <span>

          These records are temporary and will remain available only during

          this browser session until Firebase is connected.

        </span>

      </div>

      <div className="record-list-card">

        <div className="record-list-toolbar">

          <div>

            <h2>{config.title}</h2>

            <p>Review the information submitted through the data entry form.</p>

          </div>

          <input

            className="record-search-input"

            type="search"

            value={searchTerm}

            onChange={(event) => setSearchTerm(event.target.value)}

            placeholder="Search records..."

            aria-label={`Search ${config.title}`}

          />

        </div>

        {filteredRecords.length > 0 ? (

          <div className="record-table-wrap">

            <table className="record-table">

              <thead>

                <tr>

                  <th>No.</th>

                  {config.columns.map((column) => (

                    <th key={column.key}>{column.label}</th>

                  ))}

                </tr>

              </thead>

              <tbody>

                {filteredRecords.map((record, index) => (

                  <tr key={record.id ?? `${config.title}-${index}`}>

                    <td>{index + 1}</td>

                    {config.columns.map((column) => (

                      <td key={column.key}>

                        {record[column.key] === null ||

                        record[column.key] === undefined ||

                        record[column.key] === ""

                          ? "â€”"

                          : String(record[column.key])}

                      </td>

                    ))}

                  </tr>

                ))}

              </tbody>

            </table>

          </div>

        ) : (

          <div className="record-empty-state">

            <Database size={34} />

            <h3>

              {records.length === 0

                ? "No records available yet"

                : "No matching records found"}

            </h3>

            <p>

              {records.length === 0

                ? `Submit a ${config.entryTitle} form to see its saved records here.`

                : "Try another search term."}

            </p>

          </div>

        )}

      </div>

      <p className="entry-disclaimer">

        Demo mode: records are stored in React state only. They are not yet

        saved to Firebase and will be cleared when the page is refreshed.

      </p>

    </section>

  );

}

// PLACEHOLDER FOR OTHER PAGES

// ========================================

function PlaceholderPage({ title, onBack }) {

  return (

    <section className="placeholder-page">

      <button

        type="button"

        className="back-home-button"

        onClick={onBack}

      >

        <ArrowLeft size={17} />

        Back to Dashboard

      </button>

      <div className="placeholder-heading">

        <span>STAFF WORKSPACE</span>

        <h1>{title}</h1>

        <p>

          Manage your {title.toLowerCase()} information

          in EnergyLens.

        </p>

      </div>

      <div className="placeholder-card">

        <div className="placeholder-icon">

          <Database size={34} />

        </div>

        <h2>{title}</h2>

        <p>

          This page is being developed. The interface

          and functionality will be added in the next

          development stage.

        </p>

        <span className="development-status">

          <span />

          Under Development

        </span>

      </div>

    </section>

  );

}

function DocumentExtractionPage({
  selectedFile,
  currentUser,
  facilities,
  selectedFacilityId,
  setSelectedFacilityId,
  isLoadingFacilities,
  onBack,
  onSave,
}) {
  const [formType, setFormType] = useState("Cost Data Entry");
  const [formValues, setFormValues] = useState({});
  const [historicalEstimation, setHistoricalEstimation] = useState(null);

  const [estimatedFields, setEstimatedFields] = useState([]);

  const [approvedEstimates, setApprovedEstimates] = useState({});
  const [isExtracted, setIsExtracted] = useState(false);
  const [showExtractedText, setShowExtractedText] = useState(false);
  const [extractedText, setExtractedText] = useState("");
  const [isProcessing, setIsProcessing] = useState(false);
  const [processingError, setProcessingError] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [previewUrl, setPreviewUrl] = useState("");
  const [showPreview, setShowPreview] = useState(false);

  const config = entryPages[formType];
  const Icon = config.icon;
  const selectedFacility = facilities.find(
    (facility) => facility.facilityId === selectedFacilityId
  );

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const handleExtractAndFill = async () => {
    if (!selectedFile) {
      setProcessingError("Please select a document before extracting.");
      return;
    }

    if (!selectedFacilityId) {
      setProcessingError("Please select a facility before extracting.");
      return;
    }

    setIsProcessing(true);
    setProcessingError("");
    setIsExtracted(false);
    setShowExtractedText(false);
    setFormValues({});

    try {
      // The backend exposes POST /api/ocr/upload.
      // uploadOCRDocument returns { ..., documentId, ocr: { ... } }.
      const result = await uploadOCRDocument(
        selectedFile,
        selectedFacilityId,
        selectedFacility?.facilityName || selectedFacility?.name || ""
      );

      // Read the actual FastAPI response structure.
      const ocrResult = result?.ocr || {};

      const extractedFields =
        ocrResult?.extracted_fields || {};
      
      console.log(
        "ENERGYLENS OCR EXTRACTED FIELDS:",
        extractedFields
      );

      console.log("PEAK:", extractedFields.peak_consumption_kwh);
      console.log("OFF-PEAK:", extractedFields.off_peak_consumption_kwh);
      console.log("TOTAL:", extractedFields.consumption_kwh);

      // Historical estimation returned by backend
      const estimation =
        ocrResult?.historical_estimation || {};

      // DEBUG: Inspect OCR results
      console.log("OCR EXTRACTED FIELDS:", extractedFields);

      console.log("OCR HISTORICAL ESTIMATION:", estimation);

      console.log("OCR ORIGINAL TEXT:", ocrResult?.original_text);

      // Continue existing functionality
      setHistoricalEstimation(estimation);

      setEstimatedFields(
        estimation?.estimated_fields || []
      );

      setApprovedEstimates({});


      const originalText =
        ocrResult?.original_text || "";

      const translatedText =
        ocrResult?.translated_text || originalText;

      // Use the actual backend document ID
      setDocumentId(result?.documentId || "");

      const emptyValues = {};
      config.sections.forEach((section) => {
        section.fields.forEach((field) => {
          emptyValues[field.name] = "";
        });
      });

      const facilityName =
        selectedFacility?.facilityName ||
        selectedFacility?.name ||
        "";

      const billingDates = parseBillingPeriod(
        extractedFields.billing_period
      );

      const peakConsumption =
        extractedFields.peak_consumption_kwh;

      const offPeakConsumption =
        extractedFields.off_peak_consumption_kwh;

      const totalConsumption =
        extractedFields.consumption_kwh ??
        (
          peakConsumption != null && offPeakConsumption != null
            ? Number(peakConsumption) + Number(offPeakConsumption)
            : peakConsumption ?? offPeakConsumption
        );

      const currentCharge =
        extractedFields.current_charge_myr;

      const extractedValues = {
        facility: facilityName,

        meter_number: extractedFields.meter_number ?? "",

        billing_start: billingDates.start,
        billing_end: billingDates.end,

        // Total peak + off-peak consumption
        consumption:
          totalConsumption != null
            ? String(totalConsumption)
            : "",

        consumption_unit:
          totalConsumption != null ? "kWh" : "",

        peak_consumption:
          peakConsumption != null
            ? String(peakConsumption)
            : "",

        off_peak_consumption:
          offPeakConsumption != null
            ? String(offPeakConsumption)
            : "",

        demand:
          extractedFields.maximum_demand_kw != null
            ? String(extractedFields.maximum_demand_kw)
            : "",

        demand_unit:
          extractedFields.maximum_demand_kw != null
            ? "kW"
            : "",

        historical_consumption: "",
        energy_use_intensity: "",

        energy_source: "Electricity",
        cost_category: "Electricity",
        currency: "MYR (RM)",

        // Current charge, not subtotal
        amount:
          currentCharge != null
            ? String(currentCharge)
            : "",

        total_amount:
          currentCharge != null
            ? String(currentCharge)
            : "",

        // Only populate when explicitly extracted
        tax_amount:
          extractedFields.tax_amount_myr != null
            ? String(extractedFields.tax_amount_myr)
            : "",

        invoice_reference:
          extractedFields.invoice_reference ?? "",

        remarks: extractedFields.billing_period
          ? `Billing period: ${extractedFields.billing_period}`
          : "",
      };
      console.log("FINAL PEAK VALUE:", extractedValues.peak_consumption);
      console.log("FINAL OFF-PEAK VALUE:", extractedValues.off_peak_consumption);

      console.log(
        "CONFIG FIELD NAMES:",
        config.sections.flatMap(section =>
          section.fields.map(field => field.name)
        )
      );


      setFormValues({
        ...emptyValues,
        ...Object.fromEntries(
          Object.entries(extractedValues).filter(
            ([key]) => Object.prototype.hasOwnProperty.call(emptyValues, key)
          )
        ),
      });

      setExtractedText(
        [
          "ORIGINAL OCR TEXT",
          originalText || "No original text was returned by the OCR service.",
          "",
          "ENGLISH TRANSLATION",
          translatedText || "No translated text was returned by the OCR service.",
          "",
          "EXTRACTED FIELDS",
          JSON.stringify(extractedFields, null, 2),
        ].join("\n")
      );


      setIsExtracted(true);
      setShowExtractedText(false);
    } catch (error) {
      console.error("OCR document processing failed:", error);
      setProcessingError(
        error?.message || "Unable to process this document. Please try again."
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFieldChange = (name, value) => {
    const fieldToEstimate = {
      consumption: "consumption_kwh",
      demand: "maximum_demand_kw",
      historical_consumption: "historical_consumption",
      energy_use_intensity: "energy_use_intensity",
    };
    const estimateKey = fieldToEstimate[name];

    if (
      estimateKey &&
      estimatedFields.some((item) => item.field === estimateKey)
    ) {
      // A manual edit after approval requires the Staff member to approve again.
      setApprovedEstimates((current) => ({
        ...current,
        [estimateKey]: false,
      }));
    }

    setFormValues((current) => ({
      ...current,
      [name]: value,
    }));
  };

  const handleSave = async (event) => {
    event.preventDefault();

    const unapprovedEstimates = estimatedFields.filter(
      (estimate) =>
        estimate.requires_approval !== false &&
        approvedEstimates[estimate.field] !== true
    );

    if (unapprovedEstimates.length > 0) {
      setProcessingError(
        "Please approve all estimated values before saving."
      );
      return;
    }

    setProcessingError("");

    const saved = await onSave(config.title, {
      ...formValues,
      approved_estimates: approvedEstimates,
      estimation_metadata: estimatedFields,
      ocr_document_id: documentId,
    });

    if (saved === false) {
      setProcessingError(
        "The monthly bill could not be saved. Review the message on the dashboard and correct the required fields."
      );
    }
  };
  const handlePreview = async () => {
    if (!documentId) {
      setProcessingError(
        "The OCR service did not return a document ID, so preview is unavailable."
      );
      return;
    }

    try {
      const url = await getOCRDocumentPreview(documentId);
      setPreviewUrl((current) => {
        if (current) URL.revokeObjectURL(current);
        return url;
      });
      setShowPreview(true);
      setProcessingError("");
    } catch (error) {
      setProcessingError(error?.message || "Unable to load document preview.");
    }
  };

  return (
    <section className="document-extraction-page">
      <div className="document-extraction-toolbar">
        <button
          type="button"
          className="back-home-button"
          onClick={onBack}
        >
          <ArrowLeft size={17} />
          Back to Dashboard
        </button>
        <span>DOCUMENT PROCESSING WORKSPACE</span>
      </div>

      <div className="document-extraction-heading">
        <div className="document-extraction-icon">
          <ScanLine size={27} />
        </div>
        <div>
          <span>SMART DOCUMENT IMPORT</span>
          <h1>Document Extraction</h1>
          <p>
            Extract information from Malaysian utility bills
            and transfer it into the appropriate data entry form.
          </p>
        </div>
      </div>

      <div className="document-source-strip">
        <FileText size={22} />
        <div>
          <strong>{selectedFile?.name || "No document selected"}</strong>
          <span>Uploaded document</span>
        </div>
        <span className="document-source-status">
          {isProcessing ? "Processing document..." : isExtracted ? "Extraction complete" : "Ready for processing"}
        </span>
      </div>

      <div className="document-extraction-workspace">
        <div className="document-extraction-controls">
          <div>
            <span className="extraction-step">STEP 01</span>
            <h2>Select Facility and Data Entry Form</h2>
            <p>
              Choose the facility and destination form for the extracted information.
            </p>
          </div>

          <div className="extraction-form-selector">
            <label htmlFor="ocr-facility">Facility</label>
            <select
              id="ocr-facility"
              value={selectedFacilityId}
              onChange={(event) => {
                setSelectedFacilityId(event.target.value);
                setIsExtracted(false);
                setFormValues({});
              }}
              disabled={isLoadingFacilities || isProcessing}
            >
              <option value="">
                {isLoadingFacilities ? "Loading facilities..." : "Select facility"}
              </option>
              {facilities.map((facility) => (
                <option key={facility.facilityId} value={facility.facilityId}>
                  {facility.facilityName || facility.name || facility.facilityId}
                </option>
              ))}
            </select>
          </div>

          <div className="extraction-form-selector">
            <label htmlFor="extraction-form-type">Form Type</label>
            <select
              id="extraction-form-type"
              value={formType}
              disabled={isProcessing}
              onChange={(event) => {
                setFormType(event.target.value);
                setIsExtracted(false);
                setFormValues({});
                setShowExtractedText(false);
              }}
            >
              {Object.keys(entryPages).map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            className="extraction-start-button"
            onClick={handleExtractAndFill}
            disabled={isProcessing || isLoadingFacilities || !selectedFile || !selectedFacilityId}
          >
            <ScanLine size={18} />
            {isProcessing ? "Processing..." : "Extract & Fill Form"}
          </button>
        </div>

        {processingError && (
          <p className="barcode-camera-error" role="alert">
            {processingError}
          </p>
        )}

        {isExtracted ? (
          <form
            className="document-extraction-form"
            onSubmit={handleSave}
          >
            <div className="extraction-results-heading">
              <div className="document-extraction-icon">
                <Icon size={23} />
              </div>
              <div>
                <span className="extraction-step">STEP 02</span>
                <h2>{config.title}</h2>
                <p>Review and edit the OCR results before saving.</p>
              </div>
              <span className="extraction-demo-status">
                OCR Results
              </span>
            </div>
            {estimatedFields.length > 0 && (
              <div
                className="entry-section"
                style={{
                  border: "1px solid #d6a84f",
                  borderRadius: "10px",
                  padding: "20px",
                  marginBottom: "20px",
                }}
              >
                <div className="entry-section-heading">
                  <h2>Historical Estimation Review</h2>
                  <span className="extraction-demo-status">
                    Staff Approval Required
                  </span>
                </div>

                <p>
                  The following values were estimated using previous
                  monthly electricity bills for this facility.
                  Review each value before approving it.
                </p>

                {estimatedFields.map((estimate) => {
                  const fieldMapping = {
                    consumption_kwh: "consumption",
                    maximum_demand_kw: "demand",
                    historical_consumption: "historical_consumption",
                    energy_use_intensity: "energy_use_intensity",
                  };

                  const targetField = fieldMapping[estimate.field];

                  return (
                    <div
                      key={estimate.field}
                      style={{
                        padding: "15px",
                        marginTop: "12px",
                        border: "1px solid #ddd",
                        borderRadius: "8px",
                      }}
                    >
                      <strong>
                        {estimate.field.replaceAll("_", " ").toUpperCase()}
                      </strong>

                      <p>
                        Estimated value:{" "}
                        <strong>{estimate.value}</strong>
                      </p>

                      <p>
                        Estimation method: {estimate.method}
                      </p>

                      <p>
                        Historical samples: {estimate.sample_count}
                      </p>

                      <p>
                        Confidence: {estimate.confidence}
                      </p>

                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={
                            approvedEstimates[estimate.field] === true
                          }
                          onChange={(event) => {
                            const approved = event.target.checked;

                            setApprovedEstimates((current) => ({
                              ...current,
                              [estimate.field]: approved,
                            }));

                            if (approved && targetField) {
                              setFormValues((current) => ({
                                ...current,
                                [targetField]: String(estimate.value),
                                [estimate.field]: estimate.value,
                              }));
                            }
                          }}
                        />

                        I have reviewed and approve this estimated value.
                      </label>
                    </div>
                  );
                })}
              </div>
            )}

            {config.sections.map((section, index) => (
              <section
                className="entry-section extraction-entry-section"
                key={section.title}
              >
                <div className="entry-section-heading">
                  <span className="section-number">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <h2>{section.title}</h2>
                </div>
                <div className="entry-fields-grid">
                  {section.fields.map((field) => (
                    <EntryField
                      key={field.name}
                      field={field}
                      value={formValues[field.name] ?? ""}
                      onChange={handleFieldChange}
                    />
                  ))}
                </div>
              </section>
            ))}

            <div className="document-extraction-footer">
              <button
                type="button"
                className="view-extracted-text-button"
                onClick={() => setShowExtractedText((current) => !current)}
                aria-expanded={showExtractedText}
              >
                <FileText size={17} />
                {showExtractedText ? "Hide Extracted Text" : "View Extracted Text"}
              </button>

              {documentId && (
                <button
                  type="button"
                  className="view-extracted-text-button"
                  onClick={handlePreview}
                >
                  <FileText size={17} />
                  Preview Original
                </button>
              )}

              <button type="submit" className="entry-save-button">
                <Save size={17} />
                Save Entry
              </button>
            </div>

            {showExtractedText && (
              <div className="extracted-text-panel">
                <div className="extracted-text-heading">
                  <strong>OCR and Translation Results</strong>
                  <span>Original text / English translation</span>
                </div>
                <pre>{extractedText}</pre>
              </div>
            )}

            {showPreview && previewUrl && (
              <div className="extracted-text-panel">
                <div className="extracted-text-heading">
                  <strong>Original Uploaded Document</strong>
                  <button
                    type="button"
                    className="view-extracted-text-button"
                    onClick={() => setShowPreview(false)}
                  >
                    Close Preview
                  </button>
                </div>
                {selectedFile?.type === "application/pdf" ? (
                  <iframe
                    title="Original document preview"
                    src={previewUrl}
                    style={{ width: "100%", minHeight: "600px", border: 0 }}
                  />
                ) : (
                  <img
                    src={previewUrl}
                    alt="Original uploaded document"
                    style={{ display: "block", maxWidth: "100%", maxHeight: "700px", margin: "0 auto" }}
                  />
                )}
              </div>
            )}
          </form>
        ) : (
          <div className="extraction-empty-state">
            <ScanLine size={35} />
            <strong>{isProcessing ? "Processing your document" : "Ready to extract your document"}</strong>
            <p>
              {isProcessing
                ? "The document is being uploaded and processed by the EnergyLens OCR service."
                : "Select a facility and form type, then click Extract & Fill Form to process your document."}
            </p>
          </div>
        )}
      </div>
    </section>
  );
}

// ========================================

// MAIN APPLICATION

// ========================================

function App() {


const handleLogin = async ({ email, password }) => {
  const { authUser, profile } = await loginUser(email, password);

  setCurrentUser({
    uid: authUser.uid,
    email: authUser.email,
    ...profile,
  });

  setActivePage("Home");
  setActiveNav("Home");
  setNotice("");
};

const handleSaveProfilePhoto = (photoURL) => {
  if (!currentUser?.uid) return false;

  try {
    const storageKey = `energylens_profile_photo_${currentUser.uid}`;

    if (photoURL) {
      localStorage.setItem(storageKey, photoURL);
    } else {
      localStorage.removeItem(storageKey);
    }

    setCurrentUser((current) =>
      current ? { ...current, photoURL: photoURL || "" } : current
    );

    return true;
  } catch (error) {
    console.error("Unable to save profile photo:", error);
    return false;
  }
};

const handleLogout = async () => {
  try {
    await logoutUser();

    setCurrentUser(null);
    setActivePage("Home");
    setActiveNav("Home");
    setSelectedFile(null);
    setNotice("");
  } catch (error) {
    console.error("Logout failed:", error);
    setNotice("Unable to log out. Please try again.");
  }
};

  const fileInputRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);

  const [activePage, setActivePage] = useState("Home");
  const [activeNav, setActiveNav] = useState("Home");
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);

  const [selectedFile, setSelectedFile] = useState(null);
  // OCR facility selection
  const [facilities, setFacilities] = useState([]);
  const [selectedFacilityId, setSelectedFacilityId] = useState("");
  const [isLoadingFacilities, setIsLoadingFacilities] = useState(false);
  const [isDragging, setIsDragging] = useState(false);

  const [notice, setNotice] = useState("");

  // LOAD FACILITIES AVAILABLE TO THE SIGNED-IN USER
  useEffect(() => {
    let isMounted = true;

    const loadFacilities = async () => {
      if (!currentUser) {
        setFacilities([]);
        setSelectedFacilityId("");
        return;
      }

      setIsLoadingFacilities(true);

      try {
        let result = [];

        if (["manager", "analyst"].includes(currentUser.role)) {
          result = await getAllFacilities();
        } else if (currentUser.role === "staff") {
          result = await getUserFacilities(currentUser.facilityIds || []);
        }

        if (isMounted) {
          setFacilities(result);
          setSelectedFacilityId(
            result.length === 1 ? result[0].facilityId : ""
          );
        }
      } catch (error) {
        console.error("Facility loading failed:", error);
        if (isMounted) {
          setNotice("Unable to load available facilities.");
        }
      } finally {
        if (isMounted) {
          setIsLoadingFacilities(false);
        }
      }
    };

    loadFacilities();

    return () => {
      isMounted = false;
    };
  }, [currentUser]);

  // RESTORE FIREBASE AUTHENTICATION SESSION
useEffect(() => {
  let isMounted = true;

  const unsubscribe = observeAuthState(async (authUser) => {
    if (!authUser) {
      if (isMounted) {
        setCurrentUser(null);
        setIsAuthLoading(false);
      }
      return;
    }

    try {
      const profile = await getCurrentUserProfile(authUser.uid);

      if (!profile || profile.active !== true) {
        await logoutUser();

        if (isMounted) {
          setCurrentUser(null);
          setNotice(
            "Your account is inactive. Contact your Manager."
          );
          setIsAuthLoading(false);
        }

        return;
      }

      if (isMounted) {
        let savedPhoto = "";
        try {
          savedPhoto =
            localStorage.getItem(`energylens_profile_photo_${authUser.uid}`) || "";
        } catch (storageError) {
          console.error("Unable to load profile photo:", storageError);
        }

        setCurrentUser({
          uid: authUser.uid,
          email: authUser.email,
          ...profile,
          photoURL: profile.photoURL || savedPhoto,
        });

        setIsAuthLoading(false);
      }
    } catch (error) {
      console.error("Authentication session error:", error);

      if (isMounted) {
        setCurrentUser(null);
        setNotice("Unable to restore your session.");
        setIsAuthLoading(false);
      }
    }
  });

  return () => {
    isMounted = false;
    unsubscribe();
  };
}, []);

  // Temporary frontend records.

  // These are NOT saved to Firebase yet.

  const [savedRecords, setSavedRecords] = useState(() => {

  try {

    const storedRecords = localStorage.getItem("energylens_saved_records");

    return storedRecords ? JSON.parse(storedRecords) : {};

  } catch (error) {

    console.error("Unable to load records:", error);

    return {};

  }

});

// Save records to localStorage whenever records change

useEffect(() => {

  try {

    localStorage.setItem(

      "energylens_saved_records",

      JSON.stringify(savedRecords)

    );

  } catch (error) {

    console.error("Unable to save records:", error);

  }

}, [savedRecords]);

// Synchronise records between browser tabs

useEffect(() => {

  const syncRecords = (event) => {

    if (event.key === "energylens_saved_records") {

      try {

        setSavedRecords(

          event.newValue ? JSON.parse(event.newValue) : {}

        );

      } catch (error) {

        console.error("Unable to synchronise records:", error);

      }

    }

  };

  window.addEventListener("storage", syncRecords);

  return () => {

    window.removeEventListener("storage", syncRecords);

  };

}, []);

  // ========================================

  // FILE UPLOAD

  // ========================================

  const selectFile = (file) => {

    if (!file) return;

    const allowedFile = /\.(pdf|jpg|jpeg|png)$/i.test(file.name);

    if (!allowedFile) {

      setNotice("Please select a PDF, JPG, JPEG or PNG file.");

      return;

    }

    if (file.size > 20 * 1024 * 1024) {

      setNotice("File size must not exceed 20 MB.");

      return;

    }

    setSelectedFile(file);
    setNotice("");

  };
  const handleFileChange = (event) => {


    const file = event.target.files?.[0];

    if (file) {

      selectFile(file);

    }

    event.target.value = "";

  };

  const handleDrop = (event) => {

    event.preventDefault();

    setIsDragging(false);

    const file = event.dataTransfer.files?.[0];

    if (file) {

      selectFile(file);

    }

  };

  // ========================================

  // FEATURE NAVIGATION

  // ========================================

  const handleFeatureClick = (feature) => {

    setActivePage(feature);

    setActiveNav("Home");

    setNotice("");

  };

  const handleNavigation = (page) => {

    if (page === "Logout") {

      handleLogout();

      return;

    }

    setActiveNav(page);

    setActivePage(page);

    setNotice("");

  };

  const handleBackHome = () => {

    setActivePage("Home");

    setActiveNav("Home");

    setNotice("");

  };

  // ========================================

  // SAVE ENTRY - TEMPORARY

  // ========================================

  const handleSaveEntry = async (title, values) => {
    try {
      // Monthly electricity bills use the real Firestore workflow.
      if (
        title === "Cost Data Entry" &&
        values.cost_category === "Electricity"
      ) {
        const selectedFacility =
          facilities.find((facility) =>
            facility.facilityId === selectedFacilityId
          ) ||
          facilities.find((facility) =>
            String(facility.facilityName || facility.name || "")
              .trim()
              .toLowerCase() === String(values.facility || "").trim().toLowerCase()
          );

        if (!selectedFacility?.facilityId) {
          throw new Error(
            "Select a valid facility before saving the monthly electricity bill."
          );
        }

        const result = await createMonthlyBillRecords(
          {
            facility_id: selectedFacility.facilityId,
            billing_frequency: "monthly",
            billing_start: values.billing_start,
            billing_end: values.billing_end,
            electricity_consumption_kwh: values.consumption,
            peak_demand_kw: values.demand,
            energy_use_intensity: values.energy_use_intensity,
            historical_consumption: values.historical_consumption,
            electricity_cost:
              values.total_amount !== "" &&
              values.total_amount !== undefined
                ? values.total_amount
                : values.amount,
            amount: values.amount,
            tax_amount: values.tax_amount,
            total_amount: values.total_amount,
            currency: values.currency,
            invoice_reference: values.invoice_reference,
            remarks: values.remarks,
            approved_estimates: values.approved_estimates || {},
            estimation_metadata: values.estimation_metadata || [],
            ocr_document_id: values.ocr_document_id || "",
          },
          currentUser
        );

        setNotice(
          `Monthly electricity bill saved to Firestore. Energy ID: ${result.energy_id}; Cost ID: ${result.cost_id}.`
        );
        setActivePage("Home");
        setActiveNav("Home");
        return true;
      }

      // Preserve the existing demo behaviour for other entry categories.
      const newRecord = {
        id: Date.now(),
        ...values,
        savedAt: new Date().toLocaleString(),
      };

      setSavedRecords((current) => ({
        ...current,
        [title]: [
          ...(current[title] || []),
          newRecord,
        ],
      }));

      setNotice(
        `${title} saved in this demo session. This category is not yet connected to Firestore.`
      );
      return true;
    } catch (error) {
      console.error("Unable to save EnergyLens entry:", error);
      setNotice(error?.message || "Unable to save the record.");
      return false;
    }
  };

  // ========================================

  // DOCUMENT EXTRACTION PLACEHOLDER

  // ========================================

  const handleExtract = () => {
    if (!selectedFile) {
      setNotice("Please upload a document before extracting.");
      return;
    }
    setNotice("");
    setActiveNav("Home");
    setActivePage("Document Extraction");
  };


  // ========================================

  // RENDER

  // ========================================

  const currentEntryConfig = entryPages[activePage];

  const currentRecordConfig = recordPageConfigs[activePage];

  // TEMPORARY MANAGER DASHBOARD PREVIEW

  // ========================================

// LOGIN AND ROLE-BASED DASHBOARD ROUTING

// ========================================

// WAIT FOR FIREBASE AUTHENTICATION
if (isAuthLoading) {
  return (
    <div
      style={{
        minHeight: "100vh",
        display: "flex",
        justifyContent: "center",
        alignItems: "center",
        flexDirection: "column",
        gap: "12px",
      }}
    >
      <div className="loading-spinner" />
      <p>Checking your EnergyLens account...</p>
    </div>
  );
}

if (!currentUser) {

  return (

    <LoginPage
      onLogin={handleLogin}
      onForgotPassword={resetUserPassword}
    />

  );

}

// MANAGER DASHBOARD

if (currentUser.role === "manager") {

  return (

    <ManagerDashboard

      currentUser={currentUser}
      onSavePhoto={handleSaveProfilePhoto}
      records={savedRecords}

      onUpdateRecord={(category, id, updatedFields) => {

        setSavedRecords((current) => ({

          ...current,

          [category]: (current[category] || []).map((record) =>

            String(record.id) === String(id)

              ? {

                  ...record,

                  ...updatedFields,

                  updatedAt: new Date().toLocaleString(),

                }

              : record

          ),

        }));

      }}

      onDeleteRecord={(category, id) => {

        setSavedRecords((current) => ({

          ...current,

          [category]: (current[category] || []).filter(

            (record) => String(record.id) !== String(id)

          ),

        }));

      }}

      onLogout={handleLogout}

    />

  );

}


// ANALYST DASHBOARD

if (currentUser.role === "analyst") {
  return (
    <AnalystDashboard
      user={currentUser}
      onLogout={handleLogout}
      onSavePhoto={handleSaveProfilePhoto}

    />
  );
}



// STAKEHOLDER DASHBOARD

if (currentUser.role === "stakeholder") {
  return (
    <StakeholderDashboard
      user={currentUser}
      onLogout={handleLogout}
      onSavePhoto={handleSaveProfilePhoto}

    />
  );
}


// STAFF DASHBOARD CONTINUES BELOW

  return (

    <div className="app-shell">

      {/* SIDEBAR */}

      <Sidebar

        activeNav={activeNav}

        onNavigate={handleNavigation}

      />

      <main className="main-content">

        {/* HEADER */}

        <header className="top-header">

          <div className="welcome-section">

            <h1>
  Welcome, {currentUser?.displayName || "Staff"}!
</h1>

            <p>Your workspace is ready.</p>

          </div>

          <div className="header-actions">

            <button

              type="button"

              className="notification-button"

              aria-label="Notifications"

              onClick={() => setNotice("No new notifications.")}

            >

              <Bell size={22} />

              <span className="notification-dot" />

            </button>

            <div className="profile-menu-wrap">

              <button
                type="button"
                className="profile-button"
                aria-haspopup="menu"
                aria-expanded={isProfileMenuOpen}
                onClick={() => setIsProfileMenuOpen((open) => !open)}
              >
                <span className="profile-avatar">
                  {currentUser?.photoURL ? (
                    <img
                      src={currentUser.photoURL}
                      alt="Profile"
                    />
                  ) : (
                    <UserRound size={19} />
                  )}
                </span>

                <span>{currentUser?.displayName || "Staff"}</span>

                <ChevronDown
                  size={16}
                  className={isProfileMenuOpen ? "chevron-rotated" : ""}
                />
              </button>

              {isProfileMenuOpen && (
                <div className="profile-dropdown" role="menu">

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActivePage("My Profile");
                      setActiveNav("Home");
                      setNotice("");
                      setIsProfileMenuOpen(false);
                    }}
                  >
                    <UserRound size={17} />
                    My Profile
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      handleLogout();
                    }}
                  >
                    <LogOut size={17} />
                    Logout
                  </button>

                </div>
              )}

            </div>

          </div>

        </header>

        {/* HOME DASHBOARD */}

        {activePage === "Home" ? (

          <section className="dashboard-grid">

            {/* SMART DOCUMENT IMPORT */}

            <article className="dashboard-panel">

              <PanelHeader

                icon={ScanLine}

                title="Smart Document Import"

              />

              <div className="panel-body">

                <div

                  className={`upload-zone ${

                    isDragging ? "dragging" : ""

                  }`}

                  onDragOver={(event) => {

                    event.preventDefault();

                    setIsDragging(true);

                  }}

                  onDragLeave={() => setIsDragging(false)}

                  onDrop={handleDrop}

                >

                  <CloudUpload

                    className="upload-main-icon"

                    size={51}

                    strokeWidth={1.8}

                  />

                  <h3>Drag & Drop Files</h3>

                  <div className="upload-or">

                    <span />

                    or

                    <span />

                  </div>

                  <input

                    ref={fileInputRef}

                    type="file"

                    accept=".pdf,.jpg,.jpeg,.png"

                    hidden

                    onChange={handleFileChange}

                  />

                  <button

                    type="button"

                    className="browse-button"

                    onClick={() => fileInputRef.current?.click()}

                  >

                    <FileUp size={19} />

                    Browse Files

                  </button>

                  <p className="upload-hint">

                    PDF, JPG, JPEG and PNG · Maximum 8 MB

                  </p>

                  {selectedFile && (

                    <div className="selected-file">

                      <FileText size={17} />

                      <span title={selectedFile.name}>

                        {selectedFile.name}

                      </span>

                      <button

                        type="button"

                        onClick={() => setSelectedFile(null)}

                        aria-label="Remove selected file"

                      >

                        <X size={16} />

                      </button>

                    </div>

                  )}

                </div>

                {selectedFile && (

                  <button

                    type="button"

                    className="extract-button"

                    onClick={handleExtract}

                  >

                    Extract Document

                  </button>

                )}

              </div>

            </article>

            {/* MANUAL DATA ENTRY */}

            <article className="dashboard-panel">

              <PanelHeader

                icon={Activity}

                title="Manual Data Entry"

              />

              <div className="panel-body">

                <div className="feature-grid">

                  {manualEntryItems.map((item) => (

                    <FeatureCard

                      key={item.title}

                      item={item}

                      onClick={handleFeatureClick}

                    />

                  ))}

                </div>

              </div>

            </article>

            {/* DATA RECORDS */}

            <article className="dashboard-panel">

              <PanelHeader

                icon={Database}

                title="Data Records"

              />

              <div className="panel-body">

                <div className="feature-grid">

                  {recordsItems.map((item) => (

                    <FeatureCard

                      key={item.title}

                      item={item}

                      onClick={handleFeatureClick}

                    />

                  ))}

                </div>

              </div>

            </article>

          </section>

        ) : activePage === "Document Extraction" ? (

          <DocumentExtractionPage
            selectedFile={selectedFile}
            currentUser={currentUser}
            facilities={facilities}
            selectedFacilityId={selectedFacilityId}
            setSelectedFacilityId={setSelectedFacilityId}
            isLoadingFacilities={isLoadingFacilities}
            onBack={handleBackHome}
            onSave={handleSaveEntry}
          />

        ) : activePage === "My Profile" ? (

          <ProfilePage
            user={currentUser}
            onBack={handleBackHome}
            onSavePhoto={handleSaveProfilePhoto}
          />

        ) : currentEntryConfig ? (

          <EntryPage

            key={activePage}

            config={currentEntryConfig}

            onBack={handleBackHome}

            onSave={handleSaveEntry}

            savedCount={(savedRecords[activePage] || []).length}

          />

        ) : currentRecordConfig ? (

          <RecordPage

            key={activePage}

            config={currentRecordConfig}

            records={savedRecords[currentRecordConfig.entryTitle] || []}

            onBack={handleBackHome}

          />

        ) : (

          <PlaceholderPage

            title={activePage}

            onBack={handleBackHome}

          />

        )}

        {/* NOTIFICATION */}

        {notice && (

          <div className="notice-message" role="status">

            <CheckCircle2 size={17} />

            <span>{notice}</span>

            <button

              type="button"

              onClick={() => setNotice("")}

              aria-label="Dismiss message"

            >

              <X size={16} />

            </button>

          </div>

        )}

      </main>

    </div>

  );

}

export default App;
