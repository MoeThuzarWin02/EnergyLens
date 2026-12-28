import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import ProfilePage from "./components/ProfilePage";
import {
  loginUser,
  logoutUser,
  resetUserPassword,
  observeAuthState,
} from "./services/authService";
import "./styles/theme.css";
import ThemeToggle from "./components/ThemeToggle";
import { createManualEnergyRecord, updateEnergyRecord, getEnergyRecords } from "./services/energyService";
import { createCostRecord, updateCostRecord, getCostRecords } from "./services/costService";
import {
  createOperationalRecord,
  updateOperationalRecord,
  getOperationalRecords,
} from "./services/operationalService";
import { createEnvironmentalRecord, updateEnvironmentalRecord, getEnvironmentalRecords } from "./services/environmentalService";
import {
  createEquipment,
  updateEquipment,
  getEquipmentByFacility,
} from "./services/equipmentService";
import { getCurrentUserProfile } from "./services/userService";
// Facility management
import {
  getAllFacilities,
  getUserFacilities,
} from "./services/facilityService";
import {
  createMonthlyBillRecords,
  saveMonthlyBillDraft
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
  Search,
  Plus,
  Download,
  Pencil,

} from "lucide-react";

import "./App.css";

// ========================================

// SIDEBAR NAVIGATION

// ========================================

const navigationItems = [

  { label: "Home", icon: House },

  { label: "Document Extraction", icon: ScanLine },
  { label: "Data Records", icon: Database },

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
            type: "select",
            options: [],
            required: true,
          },

          {

            name: "record_date",
            label: "Record Date",
            type: "date",
            required: true,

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
            type: "select",
            options: [],
            required: true,

          },

          {

            name: "billing_start",

            label: "Billing Period Start",

            type: "date",

            required: true,

          },

          {

            name: "billing_end",

            label: "Billing Period End",

            type: "date",

            required: true,

          },

          {
            name: "consumption",
            label: "Electricity Consumption (kWh)",
            type: "number",
            placeholder: "Enter monthly consumption",
            required: true,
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

            label: "Total Electricity Bill Amount",

            type: "number",

            placeholder: "Enter total bill amount",

            required: true,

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
            required: true,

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
    description: "Record weather and environmental measurements.",
    barcodeField: "reference_code",
    icon: Leaf,
    sections: [
      {
        title: "General Information",
        fields: [
          {
            name: "facility",
            label: "Facility Name",
            required: true,
          },
          {
            name: "record_date",
            label: "Measurement Date and Time",
            type: "datetime-local",
            required: true,
          },
          {
            name: "weather_condition",
            label: "Weather Condition",
            type: "select",
            options: [
              "Sunny",
              "Cloudy",
              "Rainy",
              "Stormy",
              "Windy",
              "Other",
            ],
            required: true,
          },
        ],
      },
      {
        title: "Weather Measurements",
        fields: [
          {
            name: "temperature",
            label: "Temperature (°C)",
            type: "number",
            required: true,
          },
          {
            name: "humidity",
            label: "Humidity (%)",
            type: "number",
            required: true,
          },
          {
            name: "rainfall",
            label: "Rainfall (mm)",
            type: "number",
            required: true,
          },
          {
            name: "solar_radiation",
            label: "Solar Radiation (W/m²)",
            type: "number",
            required: true,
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
            required: true,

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
            required: true,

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

      { key: "department", label: "Department" },

      { key: "manufacturer", label: "Manufacturer" },

      { key: "model", label: "Model" },

      { key: "rated_capacity_display", label: "Rated Capacity" },

      { key: "installation_date", label: "Installation Date" },

      { key: "operating_status", label: "Status" },
      { key: "estimated_rated_power_kw", label: "Estimated Power (kW)" },
      { key: "allocated_annual_energy_kwh", label: "Allocated Annual Energy (kWh)" },

      { key: "savedAt", label: "Saved At" },

    ],

  },

  "Environmental Records": {
    title: "Environmental Records",
    entryTitle: "Environmental Data Entry",
    description: "View weather and environmental measurements.",
    columns: [
      { key: "facility", label: "Facility" },
      { key: "record_date", label: "Measurement Date" },
      { key: "temperature", label: "Temperature (°C)" },
      { key: "humidity", label: "Humidity (%)" },
      { key: "weather_condition", label: "Weather" },
      { key: "rainfall", label: "Rainfall (mm)" },
      { key: "solar_radiation", label: "Solar Radiation (W/m²)" },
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

function Sidebar({ activeNav, onNavigate, user, onLogout }) {
  const displayName = user?.displayName || "Staff";

  const staffNavigation = navigationItems.filter(
    (item) => item.label !== "Logout"
  );

  return (
    <aside className="staff-sidebar">

      {/* BRAND */}
      <div className="staff-brand">
        <img
          src="/energylens-logo.png"
          alt="EnergyLens"
          className="staff-brand-logo"
        />

        <div>
          <strong>EnergyLens</strong>
          <span>ANALYTICS PLATFORM</span>
        </div>
      </div>

      {/* ROLE */}
      <div className="staff-role-label">
        STAFF WORKSPACE
      </div>

      {/* NAVIGATION */}
      <nav className="staff-navigation">
        {staffNavigation.map((item) => {
          const Icon = item.icon;
          const active = activeNav === item.label;

          return (
            <button
              key={item.label}
              type="button"
              className={`staff-nav-item ${active ? "active" : ""}`}
              onClick={() => onNavigate(item.label)}
            >
              <Icon size={19} strokeWidth={2} />

              <span>{item.label}</span>

              {active && (
                <span className="staff-nav-indicator" />
              )}
            </button>
          );
        })}
      </nav>

      {/* USER PROFILE AND LOGOUT */}
      <div className="staff-sidebar-bottom">

        <div className="staff-user-card">
          <span className="staff-avatar">
            {displayName.charAt(0).toUpperCase()}
          </span>

          <div>
            <strong>{displayName}</strong>
            <span>Staff</span>
          </div>
        </div>

        <button
          type="button"
          className="staff-logout-button"
          onClick={onLogout}
        >
          <LogOut size={18} />
          Logout
        </button>

      </div>

    </aside>
  );
}

// ========================================

// REUSABLE ENTRY FORM FIELD

// ========================================



function EntryField({
  field,
  value,
  onChange,
  facilities = [],
  isLoadingFacilities = false,
  selectedFacilityId = "",
}) {
  const id = `entry-${field.name}`;

  // Facility selection is required.
  // Other fields are optional unless explicitly configured.
  const isRequired =
    field.required === true || field.name === "facility";

  return (
    <div
      className={`entry-field ${
        field.fullWidth ? "full-width" : ""
      }`}
    >
      <label htmlFor={id}>
        {field.label}
        {isRequired ? (
          <span className="field-required">
            * Required
          </span>
        ) : (
          <span className="field-optional">
            (Optional)
          </span>
        )}
      </label>

      {field.name === "facility" ? (
        <select
          id={id}
          name={field.name}
          value={value || selectedFacilityId || ""}
          required={isRequired}
          disabled={
            isLoadingFacilities ||
            facilities.length === 0
          }
          onChange={(event) =>
            onChange(field.name, event.target.value)
          }
        >
          <option value="">
            {isLoadingFacilities
              ? "Loading facilities..."
              : "Select Facility"}
          </option>

          {facilities.map((facility) => (
            <option
              key={facility.facilityId}
              value={facility.facilityId}
            >
              {facility.facilityName ||
                facility.name ||
                facility.facilityId}
            </option>
          ))}
        </select>
      ) : field.type === "select" ? (
        <select
          id={id}
          name={field.name}
          value={value ?? ""}
          required={isRequired}
          onChange={(event) =>
            onChange(field.name, event.target.value)
          }
        >
          <option value="">
            {isRequired ? "Select an option" : "N/A"}
          </option>

          {(field.options || []).map((option) => (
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
          placeholder={isRequired ? (field.placeholder || "Enter information") : "N/A"}
          required={isRequired}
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
          placeholder={isRequired ? (field.placeholder || "Enter information") : "N/A"}
          required={isRequired}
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

// FIXED BACK-TO-DASHBOARD CONTROL
// Remains visible while staff scroll through forms, records, and OCR pages.
function FloatingBackButton({ onBack }) {
  return (
    <button
      type="button"
      className="floating-dashboard-back"
      onClick={onBack}
      aria-label="Back to Dashboard"
      title="Back to Dashboard"
      style={{
        position: "fixed",
        top: "50%",
        right: "22px",
        transform: "translateY(-50%)",
        zIndex: 1200,
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        gap: "10px",
        minHeight: "50px",
        padding: "0 20px",
        border: "1px solid rgba(255,255,255,0.18)",
        borderRadius: "999px",
        background: "#2868c7",
        color: "#ffffff",
        boxShadow: "0 8px 24px rgba(20, 55, 100, 0.24)",
        fontSize: "14px",
        fontWeight: 600,
        cursor: "pointer",
        whiteSpace: "nowrap",
      }}
    >
      <ArrowLeft size={18} aria-hidden="true" />
      <span>Back to Dashboard</span>
    </button>
  );
}

// FIVE ENTRY PAGES

// ========================================

function EntryPage({
  config,
  onBack,
  onSave,
  savedCount,
  facilities = [],
  isLoadingFacilities = false,
  selectedFacilityId = "",
  initialValues = null,
  onDashboard,
}) {

  const Icon = config.icon;

  const [formData, setFormData] = useState(() => {
    if (initialValues) {
      return {
        ...initialValues,
        facility: initialValues.facility || initialValues.facility_id || selectedFacilityId || "",
      };
    }
    return selectedFacilityId ? { facility: selectedFacilityId } : {};
  });

  useEffect(() => {
    if (!selectedFacilityId) return;

    setFormData((current) =>
      current.facility
        ? current
        : { ...current, facility: selectedFacilityId }
    );
  }, [selectedFacilityId]);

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

  const [isSaving, setIsSaving] = useState(false);

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (isSaving) return;

    setIsSaving(true);

    try {
      const saved = await onSave(config.title, formData);

      if (saved !== false) {
        setFormData({});
        setScanMessage("");
      }
    } catch (error) {
      console.error("Form submission failed:", error);
    } finally {
      setIsSaving(false);
    }
  };

  return (

    <section className="entry-page">

      {/* PAGE HEADER */}

      <FloatingBackButton onBack={onDashboard || onBack} />

      <div className="entry-page-top">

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

          Facility selection is required. All other fields are optional; enter the information currently available to you.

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
                  facilities={facilities}
                  isLoadingFacilities={isLoadingFacilities}
                  selectedFacilityId={selectedFacilityId}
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
              disabled={isSaving}
            >
              <Save size={17} />
              {isSaving ? (initialValues ? "Updating..." : "Saving...") : (initialValues ? "Update Entry" : "Save Entry")}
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

// ========================================
// FORMAT FIRESTORE RECORD VALUES
// ========================================

// FORMAT FIRESTORE RECORD VALUES
// ========================================

function formatRecordValue(value) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  if (typeof value?.toDate === "function") {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "—" : value.toLocaleString();
  }

  if (Array.isArray(value)) {
    return value.map(formatRecordValue).join(", ");
  }

  if (typeof value === "number") {
    return new Intl.NumberFormat("en-MY", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(value);
  }

  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return "[Object]";
    }
  }

  return String(value);
}

// ========================================
// RECORD PAGE HELPERS
// ========================================

function getRecordDate(value) {
  if (!value) return null;

  if (typeof value?.toDate === "function") {
    const date = value.toDate();
    return Number.isNaN(date.getTime()) ? null : date;
  }

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}


function prepareRecordForEntry(record, config) {
  const values = {
    ...record,
    facility: record?.facility_id || record?.facility || "",
  };

  // Get the actual entry form configuration.
  // Record page configurations do not contain sections.
  const entryConfig = entryPages?.[config?.entryTitle];

  const fields = (entryConfig?.sections || config?.sections || [])
    .flatMap((section) => section.fields || []);

  // Convert date fields into formats accepted by HTML inputs.
  for (const field of fields) {
    if (field.type !== "date" && field.type !== "datetime-local") {
      continue;
    }

    const date = getRecordDate(values[field.name]);

    if (!date) {
      values[field.name] = "";
      continue;
    }

    const pad = (part) => String(part).padStart(2, "0");

    const datePart =
      `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

    values[field.name] = field.type === "datetime-local"
      ? `${datePart}T${pad(date.getHours())}:${pad(date.getMinutes())}`
      : datePart;
  }

  // Map Firestore fields to editable form fields.
  if (config.entryTitle === "Energy Data Entry") {
    values.consumption =
      record.electricity_consumption_kwh ?? record.consumption ?? "";

    values.demand =
      record.peak_demand_kw ?? record.demand ?? "";
  }

  if (config.entryTitle === "Cost Data Entry") {
    values.consumption =
      record.electricity_consumption_kwh ?? record.consumption ?? "";

    values.amount =
      record.amount ?? record.electricity_cost ?? "";

    values.total_amount =
      record.total_amount ?? record.electricity_cost ?? record.amount ?? "";

    const asDateInput = (value) => {
      const date = getRecordDate(value);

      if (!date) {
        return typeof value === "string" ? value.slice(0, 10) : "";
      }

      const pad = (part) => String(part).padStart(2, "0");

      return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    };

    values.billing_start = asDateInput(
      values.billing_start || record.billing_period_start
    );

    values.billing_end = asDateInput(
      values.billing_end ||
      record.billing_period_end ||
      record.record_date
    );
  }

  if (config.entryTitle === "Environmental Data Entry") {
    values.record_date = values.record_date || record.timestamp || "";
  }

  return values;
}


function getRecordField(record, keys) {
  for (const key of keys) {
    const value = record?.[key];

    if (value !== undefined && value !== null && value !== "") {
      return value;
    }
  }

  return "";
}

function getRecordFacility(record) {
  return String(
    getRecordField(record, [
      "facility",
      "facility_name",
      "facilityName",
      "facility_id",
    ]) || ""
  );
}

function getRecordConsumption(record) {
  const value = getRecordField(record, [
    "consumption",
    "electricity_consumption_kwh",
    "energy_consumption",
    "total_consumption",
    "consumption_kwh",
  ]);

  const number = Number(value);

  return Number.isFinite(number) ? number : 0;
}

function exportRecordsCSV(records, columns, title) {
  if (!records.length) {
    window.alert("There are no records to export.");
    return;
  }

  const headers = ["No.", ...columns.map((column) => column.label)];

  const escapeCSV = (value) => {
    let text = value === null || value === undefined ? "" :
      typeof value === "number" ? String(value) :
      typeof value?.toDate === "function" ? value.toDate().toISOString() :
      value instanceof Date ? value.toISOString() : String(value);
    if (typeof value === "string" && /^[\s]*[=+@-]|^[\t\r]/.test(text)) text = "'" + text;
    return `"${text.replace(/"/g, '""')}"`;
  };

  const rows = records.map((record, index) => [
    index + 1,
    ...columns.map((column) => record?.[column.key]),
  ]);

  const csv = [
    headers.map(escapeCSV).join(","),
    ...rows.map((row) => row.map(escapeCSV).join(",")),
  ].join("\r\n");

  const blob = new Blob(
    ["\uFEFF", csv],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `${title.replace(/\s+/g, "_")}.csv`;

  document.body.appendChild(link);
  link.click();
  link.remove();

  URL.revokeObjectURL(url);
}

// ========================================
// STAFF RECORDS PAGE
// ========================================

function RecordPage({
  config,
  records = [],
  onBack,
  onAdd,
  onEdit,
  onCategoryChange,
  isLoading = false,
  error = "",
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const [facilityFilter, setFacilityFilter] = useState("All");
  const [energyFilter, setEnergyFilter] = useState("All");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  const pageSize = 7;

  const safeRecords = Array.isArray(records) ? records : [];
  const allColumns = Array.isArray(config?.columns) ? config.columns : [];
  const hasValue = (value) => value !== null && value !== undefined &&
    String(value).trim() !== "" && !["—", "–", "N/A"].includes(String(value).trim());
  const columns = safeRecords.length
    ? allColumns.filter((column) => safeRecords.some((record) => hasValue(record?.[column.key])))
    : allColumns;

  // ========================================
  // FILTER OPTIONS
  // ========================================

  const facilities = [
    ...new Set(
      safeRecords
        .map(getRecordFacility)
        .filter(Boolean)
    ),
  ].sort((a, b) =>
    String(a).localeCompare(String(b), undefined, {
      sensitivity: "base",
    })
  );

  const energySources = [
    ...new Set(
      safeRecords
        .map((record) =>
          String(record?.energy_source || "").trim()
        )
        .filter(Boolean)
    ),
  ].sort((a, b) =>
    String(a).localeCompare(String(b))
  );

  // ========================================
  // SEARCH AND FILTER
  // ========================================

  const filteredRecords = safeRecords.filter((record) => {
    if (!record || typeof record !== "object") return false;

    const search = searchTerm.trim().toLowerCase();

    if (search) {
      const matchesSearch = columns.some((column) =>
        formatRecordValue(record[column.key])
          .toLowerCase()
          .includes(search)
      );

      if (!matchesSearch) return false;
    }

    if (
      facilityFilter !== "All" &&
      getRecordFacility(record) !== facilityFilter
    ) {
      return false;
    }

    if (
      energyFilter !== "All" &&
      String(record.energy_source || "") !== energyFilter
    ) {
      return false;
    }

    const recordDate = getRecordDate(
      getRecordField(record, [
        "record_date",
        "timestamp",
        "billing_start",
        "installation_date",
        "created_at",
      ])
    );

    if (dateFrom) {
      if (
        !recordDate ||
        recordDate < new Date(`${dateFrom}T00:00:00`)
      ) {
        return false;
      }
    }

    if (dateTo) {
      if (
        !recordDate ||
        recordDate > new Date(`${dateTo}T23:59:59.999`)
      ) {
        return false;
      }
    }

    return true;
  });

  // ========================================
  // SUMMARY STATISTICS
  // ========================================

  const totalRecords = safeRecords.length;

  const totalConsumption = reportSum(safeRecords, reportEnergy);

  const activeFacilities = new Set(
    safeRecords.map(getRecordFacility).filter(Boolean)
  ).size;

  const latestRecord = safeRecords.reduce((latest, record) => {
    const date = getRecordDate(
      getRecordField(record, [
        "updated_at",
        "created_at",
        "savedAt",
        "timestamp",
        "record_date",
      ])
    );

    if (!date) return latest;

    return !latest || date > latest ? date : latest;
  }, null);

  const hasConsumption = columns.some((column) =>
    [
      "consumption",
      "electricity_consumption_kwh",
      "energy_consumption",
      "total_consumption",
      "consumption_kwh",
    ].includes(column.key)
  );

  const hasEnergySource = columns.some(
    (column) => column.key === "energy_source"
  );

  const hasFacility = columns.some((column) =>
    ["facility", "facility_name", "facility_id"].includes(column.key)
  );

  // ========================================
  // PAGINATION
  // ========================================

  const totalPages = Math.max(
    1,
    Math.ceil(filteredRecords.length / pageSize)
  );

  const safePage = Math.min(currentPage, totalPages);

  const startIndex = (safePage - 1) * pageSize;

  const displayedRecords = filteredRecords.slice(
    startIndex,
    startIndex + pageSize
  );

  const firstRecord = filteredRecords.length
    ? startIndex + 1
    : 0;

  const lastRecord = Math.min(
    startIndex + pageSize,
    filteredRecords.length
  );

  // ========================================
  // RENDER
  // ========================================

  return (
    <section className="entry-page record-page">

      <FloatingBackButton onBack={onBack} />

      {/* PAGE HEADING */}

      <div className="record-dashboard-heading">

        <div className="record-breadcrumb">
          <button type="button" onClick={onBack}>
            Dashboard
          </button>

          <span>/</span>

          <strong>Data Records</strong>
        </div>

        <div className="record-heading-main">

          <div>
            <h1>Data Records</h1>
            <p>Manage and review records across your assigned facilities.</p>
          </div>

          <div className="record-heading-actions">

            <button type="button" className="page-dashboard-button record-dashboard-back-button" onClick={onBack}>
              <ArrowLeft size={16} /> Back to Dashboard
            </button>
            <span className="record-firestore-status" role="status">
              <span className={`record-status-dot ${
                error ? "error" : ""
              }`} />

              {error
                ? "Firestore connection issue"
                : isLoading
                  ? "Syncing records..."
                  : "Records loaded"}
            </span>

            <button
              type="button"
              className="record-export-button"
              disabled={isLoading || Boolean(error) || filteredRecords.length === 0}
              onClick={() =>
                exportRecordsCSV(
                  filteredRecords,
                  columns,
                  config.title
                )
              }
            >
              <Download size={15} /> Export CSV
            </button>

            <button
              type="button"
              className="record-add-button"
              onClick={onAdd}
              disabled={!onAdd}
            >
              <Plus size={16} /> Add Record
            </button>

          </div>

        </div>

      </div>

      <nav className="staff-record-tabs" aria-label="Record categories">
        {recordsItems.map(({ title, icon: Icon }) => (
          <button type="button" key={title} aria-current={config.title === title ? "page" : undefined}
            className={config.title === title ? "is-active" : ""}
            onClick={() => onCategoryChange(title)}><Icon size={18} /> {title}</button>
        ))}
      </nav>

      {/* SUMMARY CARDS */}

      <div className="record-summary-grid">

        <article className="record-summary-card">
          <span className="staff-record-metric-label">Total Records <Database size={19} /></span>

          <strong>
            {isLoading || error ? "—" : totalRecords.toLocaleString("en-MY")}
          </strong>

          <small>Available Firestore records</small>
        </article>

        <article className="record-summary-card">
          <span className="staff-record-metric-label">
            {hasConsumption ? "Total Consumption" : "Filtered Records"}
            {hasConsumption ? <Zap size={19} /> : <Search size={19} />}
          </span>

          <strong>
            {isLoading || error ? "—" : hasConsumption
              ? reportFormat(totalConsumption, "kWh")
              : filteredRecords.length.toLocaleString("en-MY")}
          </strong>

          <small>
            {hasConsumption
              ? "Sum of recorded kWh (may overlap)"
              : "Records matching your filters"}
          </small>
        </article>

        <article className="record-summary-card">
          <span className="staff-record-metric-label">Active Facilities <Building2 size={19} /></span>

          <strong>
            {isLoading || error ? "—" : `${activeFacilities} ${activeFacilities === 1 ? "Facility" : "Facilities"}`}
          </strong>

          <small>Facilities represented in records</small>
        </article>

        <article className="record-summary-card">
          <span className="staff-record-metric-label">Last Updated <CalendarDays size={19} /></span>

          <strong>
            {!isLoading && !error && latestRecord
              ? latestRecord.toLocaleTimeString([], {
                  hour: "2-digit",
                  minute: "2-digit",
                })
              : "—"}
          </strong>

          <small>
            {latestRecord
              ? latestRecord.toLocaleDateString()
              : "No update available"}
          </small>
        </article>

      </div>

      {/* RECORD TABLE PANEL */}

      <div className="record-list-card">

        <div className="staff-record-table-heading">
          <div><h2>{config.title}</h2><p>{config.description}</p></div>
          <span>{isLoading || error ? "—" : filteredRecords.length.toLocaleString("en-MY")} records</span>
        </div>
        {/* FILTER TOOLBAR */}

        <div className="record-filter-toolbar">

          <div className="record-search-wrap">
            <Search size={17} aria-hidden="true" />

            <input
              type="search"
              className="record-search-input"
              placeholder="Search records..."
              aria-label="Search records"
              value={searchTerm}
              onChange={(event) => {
                setSearchTerm(event.target.value);
                setCurrentPage(1);
              }}
            />
          </div>

          <div className="record-filter-controls">

            {hasFacility && (
              <select
                value={facilityFilter}
                onChange={(event) => {
                  setFacilityFilter(event.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by facility"
              >
                <option value="All">All Facilities</option>

                {facilities.map((facility) => (
                  <option key={facility} value={facility}>
                    {facility}
                  </option>
                ))}
              </select>
            )}

            {hasEnergySource && (
              <select
                value={energyFilter}
                onChange={(event) => {
                  setEnergyFilter(event.target.value);
                  setCurrentPage(1);
                }}
                aria-label="Filter by energy source"
              >
                <option value="All">All Energy Sources</option>

                {energySources.map((source) => (
                  <option key={source} value={source}>
                    {source}
                  </option>
                ))}
              </select>
            )}

            <label className="record-date-filter">
              <span>From</span>

              <input
                type="date"
                value={dateFrom}
                onChange={(event) => {
                  setDateFrom(event.target.value);
                  setCurrentPage(1);
                }}
              />
            </label>

            <label className="record-date-filter">
              <span>To</span>

              <input
                type="date"
                value={dateTo}
                onChange={(event) => {
                  setDateTo(event.target.value);
                  setCurrentPage(1);
                }}
              />
            </label>

            <button
              type="button"
              className="record-reset-filter"
              onClick={() => {
                setSearchTerm("");
                setFacilityFilter("All");
                setEnergyFilter("All");
                setDateFrom("");
                setDateTo("");
                setCurrentPage(1);
              }}
            >
              Reset
            </button>

          </div>

        </div>

        {/* TABLE */}

        {isLoading ? (

          <div className="record-state-message">
            Loading records from Firestore...
          </div>

        ) : error ? (

          <div className="record-state-message record-error">
            {error}
          </div>

        ) : displayedRecords.length > 0 ? (

          <div className="record-table-wrap">

            <table className="record-table">

              <thead>
                <tr>
                  <th>No.</th>

                  {columns.map((column) => (
                    <th key={column.key}>
                      {column.label}
                    </th>
                  ))}
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>

                {displayedRecords.map((record, index) => (

                  <tr
                    key={`${record.id || record.energy_id ||
                      record.cost_id || record.operation_id ||
                      record.equipment_id || record.environmental_id ||
                      config.title}-${startIndex + index}`}
                  >

                    <td>{startIndex + index + 1}</td>

                    {columns.map((column) => {

                      const value = record[column.key];

                      return (
                        <td key={column.key}>
                          {column.key === "energy_source" &&
                          value &&
                          value !== "—" ? (
                            <span className="record-value-tag">
                              {formatRecordValue(value)}
                            </span>
                          ) : (
                            formatRecordValue(value)
                          )}
                        </td>
                      );
                    })}
                    <td className="record-row-actions">
                      <button
                        type="button"
                        className="record-edit-button"
                        onClick={() => {
                          onEdit?.(record);
                        }}
                      >
                        <Pencil size={14} /> Edit
                      </button>
                    </td>

                  </tr>

                ))}

              </tbody>

            </table>

          </div>

        ) : (

          <div className="record-state-message">
            <h3>
              {safeRecords.length === 0
                ? "No records available yet"
                : "No matching records found"}
            </h3>

            <p>
              {safeRecords.length === 0
                ? `Submit a ${config.entryTitle} form to see records here.`
                : "Try changing your search or filters."}
            </p>
          </div>

        )}

        {/* PAGINATION */}

        {!isLoading && !error && (

          <div className="record-pagination">

            <span>
              Showing {firstRecord}–{lastRecord} of{" "}
              {filteredRecords.length.toLocaleString("en-MY")} records
            </span>

            <div className="record-pagination-controls">

              <button
                type="button"
                disabled={safePage <= 1}
                onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              >
                ‹ Previous
              </button>

              <span className="record-current-page">
                {safePage}
              </span>

              <span>of {totalPages}</span>

              <button
                type="button"
                disabled={safePage >= totalPages}
                onClick={() =>
                  setCurrentPage((page) => Math.min(totalPages, page + 1))
                }
              >
                Next ›
              </button>

            </div>

          </div>

        )}

      </div>

    </section>
  );
}




// PLACEHOLDER FOR OTHER PAGES

// ========================================

// Read-only Staff reporting. No Firestore writes or new collections.
function reportNumber(value) {
  if (value === null || value === undefined || typeof value === "boolean" || String(value).trim() === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

// Source interval and report interval are different: hourly readings can be
// aggregated to a day, month, quarter or year without changing Firestore.
const REPORT_INTERVALS = ["hourly", "daily", "monthly", "quarterly", "yearly"];
const REPORT_INTERVAL_RANK = Object.fromEntries(REPORT_INTERVALS.map((value, index) => [value, index]));
const REPORT_TIME_ZONE = "Asia/Kuala_Lumpur";
const reportClock = new Intl.DateTimeFormat("en-CA", {
  timeZone: REPORT_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", hourCycle: "h23",
});

function reportLocalParts(date) {
  if (!date || !Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(reportClock.formatToParts(date).map(({ type, value }) => [type, value]));
  return { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour };
}

function reportPeriod(parts, interval) {
  if (!parts) return "";
  const { year, month, day, hour } = parts;
  if (interval === "hourly") return `${year}-${month}-${day} ${hour}:00`;
  if (interval === "daily") return `${year}-${month}-${day}`;
  if (interval === "quarterly") return `${year} Q${Math.ceil(Number(month) / 3)}`;
  if (interval === "yearly") return year;
  return `${year}-${month}`;
}

function reportDate(record) {
  return getRecordDate(getRecordField(record, [
    "billing_end", "billing_period_end", "timestamp", "record_date", "date", "month",
  ]));
}

function reportFrequency(record) {
  const interpret = (value) => {
    const text = String(value || "").toLowerCase().trim();
    if (!text) return "";
    if (/quarter/.test(text)) return "quarterly";
    if (/annual|year/.test(text)) return "yearly";
    if (/month/.test(text)) return "monthly";
    if (/daily|(?:^|[^a-z])day(?:[^a-z]|$)/.test(text)) return "daily";
    if (/hour/.test(text)) return "hourly";
    return "";
  };
  const explicit = interpret(getRecordField(record, [
    "billing_frequency", "frequency", "granularity", "data_frequency", "record_frequency", "period_type",
  ]));
  if (explicit) return explicit;
  // The imported EnergyLens data identifies its granularity in sourceFile,
  // for example facility_hourly.parquet, rather than a frequency field.
  const fromFile = interpret(getRecordField(record, ["sourceFile", "source_file", "source_filename"]));
  if (fromFile) return fromFile;
  const start = getRecordDate(record.billing_start || record.billing_period_start);
  const end = getRecordDate(record.billing_end || record.billing_period_end);
  if (start && end && (end - start) / 86400000 >= 25 && (end - start) / 86400000 <= 35) return "monthly";
  return "unspecified";
}

function reportIsTest(record) {
  if (record.is_test_data === true || record.is_test === true) return true;
  if (/tariff scenario/i.test(String(record.data_type || ""))) return true;
  return [record.id, record.energy_id, record.cost_id].some((id) => /^TEST_/i.test(String(id || "")));
}

function reportIsSynthetic(record) {
  return reportIsTest(record) || record.is_synthetic === true ||
    /synthetic/i.test([record.dataOrigin, record.data_origin, record.data_type, record.data_source].filter(Boolean).join(" "));
}

function reportScenarioSample(record) {
  const sample = reportNumber(record.sample_number);
  return sample !== null && Number.isInteger(sample) && sample > 0 ? String(sample) : "";
}

function reportMonthBounds(parts) {
  const { year, month } = parts;
  const last = new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
  return { start: `${year}-${month}-01`, end: `${year}-${month}-${String(last).padStart(2, "0")}` };
}

function prepareReportRows(rows) {
  return rows.map((record) => {
    const interval = reportFrequency(record);
    let parts = reportLocalParts(reportDate(record));
    // The monthly tariff dataset has a separate YYYY-MM key. That key
    // defines the cost month even when record_date uses a different day.
    const month = String(record.month || "");
    if (interval === "monthly" && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
      const [year, monthNumber] = month.split("-");
      parts = { year, month: monthNumber, day: "01", hour: "00" };
    }
    if (!parts) return null;
    return {
      record, parts,
      day: reportPeriod(parts, "daily"),
      interval,
      synthetic: reportIsSynthetic(record),
      test: reportIsTest(record),
      sample: reportScenarioSample(record),
    };
  }).filter(Boolean);
}

function reportCanGroup(interval, grouping) {
  // With unlabelled granularity, a coarser date-grouped report is possible,
  // but never imply that those records represent individual hours or days.
  if (interval === "unspecified") return REPORT_INTERVAL_RANK[grouping] >= REPORT_INTERVAL_RANK.monthly;
  return Number.isInteger(REPORT_INTERVAL_RANK[interval]) &&
    REPORT_INTERVAL_RANK[interval] <= REPORT_INTERVAL_RANK[grouping];
}

function reportInputRows(rows, grouping) {
  // A single input interval per facility and collection avoids adding an
  // hourly series to daily/monthly versions of the same measurements.
  const rank = (interval) => REPORT_INTERVAL_RANK[interval] ?? Infinity;
  const selected = new Map();
  for (const row of rows) {
    if (!reportCanGroup(row.interval, grouping)) continue;
    const key = String(row.record.facility_id);
    if (!selected.has(key) || rank(row.interval) < rank(selected.get(key))) selected.set(key, row.interval);
  }
  return rows.filter((row) => selected.get(String(row.record.facility_id)) === row.interval);
}

function reportIntervalLabel(interval) {
  return interval ? interval[0].toUpperCase() + interval.slice(1) : "";
}

function reportScenarioMonthKey(row) {
  return `${row.record.facility_id}:${reportPeriod(row.parts, "monthly")}`;
}

function selectScenarioMonths(rows, sample) {
  // A sample is an alternative simulated bill, not an additional charge.
  // Refuse ambiguous duplicate alternatives rather than summing them.
  const groups = new Map();
  for (const row of rows) {
    if (!row.test || row.interval !== "monthly" || row.sample !== sample) continue;
    const key = reportScenarioMonthKey(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  const valid = [];
  let conflicts = 0;
  for (const group of groups.values()) {
    if (group.length === 1) valid.push(group[0]);
    else conflicts += group.length;
  }
  return { rows: valid, conflicts };
}

function reportScenarioRate(record) {
  // This is a blended monthly scenario rate, not an hourly tariff.
  // Check against the explicit monthly kWh and RM bill when available.
  const bill = reportCost(record);
  const kwh = reportNumber(record.monthly_energy_kwh);
  const provided = reportNumber(record.cost_per_kwh);
  if (bill === null || kwh === null || kwh <= 0) return null;
  const blended = bill / kwh;
  if (provided !== null && Math.abs(provided - blended) > Math.max(0.0001, blended * 0.005)) return null;
  return blended;
}

function reportCostGrouping(rows, desired) {
  // If only daily/monthly bills exist, keep their real, coarser interval;
  // don't split a recorded bill into artificial hourly values.
  const available = reportInputRows(rows, "yearly");
  const rank = available.reduce((max, row) =>
    Math.max(max, REPORT_INTERVAL_RANK[row.interval] ?? REPORT_INTERVAL_RANK.monthly),
    REPORT_INTERVAL_RANK[desired]);
  return REPORT_INTERVALS[rank];
}

function addReportBucket(map, parts, grouping, field, value) {
  if (value === null) return;
  const period = reportPeriod(parts, grouping);
  const bucket = map.get(period) || { period, consumption: null, cost: null };
  bucket[field] = (bucket[field] ?? 0) + value;
  map.set(period, bucket);
}

function sortReportBuckets(map) {
  return [...map.values()].sort((a, b) => a.period.localeCompare(b.period));
}

// Energy and cost may have different measurement intervals. Keep their
// chart series separate and explicitly label scenario-derived estimates.
function buildReportTotals(energy, cost, grouping, facilities, options = {}) {
  const selectedEnergy = reportInputRows(energy.filter((row) => !row.test), grouping);
  const energyBuckets = new Map();
  const costBuckets = new Map();
  const byId = new Map();
  let total = null, totalCost = null, measuredPeak = null, estimatedPeak = null;
  for (const row of selectedEnergy) {
    const value = reportEnergy(row.record);
    const measured = reportDemand(row.record);
    if (measured !== null) measuredPeak = measuredPeak === null ? measured : Math.max(measuredPeak, measured);
    // One-hour energy interval: kWh divided by 1 hour gives average kW.
    // Never use daily/monthly kWh as if they were hourly demand.
    const estimate = reportNumber(row.record.estimated_peak_kw) ??
      (row.interval === "hourly" ? value : null);
    if (estimate !== null) estimatedPeak = estimatedPeak === null ? estimate : Math.max(estimatedPeak, estimate);
    if (value === null) continue;
    addReportBucket(energyBuckets, row.parts, grouping, "consumption", value);
    total = (total ?? 0) + value;
    const id = String(row.record.facility_id);
    const item = byId.get(id) || { facility: row.record.facility || id, consumption: 0 };
    item.consumption += value;
    byId.set(id, item);
  }

  const scenario = options.costMode === "scenario";
  const finer = grouping === "hourly" || grouping === "daily";
  let costGrouping = grouping, costIntervals = [], costCount = 0, scenarioPeak = null;
  let scenarioConflicts = 0, partialMonths = 0, estimatedRows = 0, estimateEligibleRows = 0;
  let costKind = "recorded";
  if (scenario) {
    const selection = selectScenarioMonths(cost, options.sample);
    scenarioConflicts = selection.conflicts;
    const usable = selection.rows.filter((row) => reportCost(row.record) !== null);
    const chosen = new Map(usable.map((row) => [reportScenarioMonthKey(row), row]));
    const used = new Set();
    // Actual monthly scenario bills are whole-month values. For hourly/daily
    // charts, apply only that month's verified blended rate to baseline
    // kWh. This is an explicit simulated estimate, never a billed cost.
    costKind = finer ? "scenario-estimate" : "scenario-monthly";
    if (finer) {
      for (const row of selectedEnergy) {
        const kwh = reportEnergy(row.record);
        if (kwh === null) continue;
        estimateEligibleRows += 1;
        const match = chosen.get(reportScenarioMonthKey(row));
        const rate = match ? reportScenarioRate(match.record) : null;
        if (rate === null) continue;
        const value = kwh * rate;
        addReportBucket(costBuckets, row.parts, grouping, "cost", value);
        totalCost = (totalCost ?? 0) + value;
        estimatedRows += 1;
        used.add(reportScenarioMonthKey(match));
      }
    } else {
      for (const row of usable) {
        const bounds = reportMonthBounds(row.parts);
        if ((options.from && options.from > bounds.start) || (options.to && options.to < bounds.end)) {
          partialMonths += 1;
          continue;
        }
        const amount = reportCost(row.record);
        addReportBucket(costBuckets, row.parts, grouping, "cost", amount);
        totalCost = (totalCost ?? 0) + amount;
        used.add(reportScenarioMonthKey(row));
      }
    }
    // Scenario peak reference is reported separately from baseline demand.
    for (const key of used) {
      const peak = reportNumber(chosen.get(key)?.record.estimated_peak_kw);
      if (peak !== null) scenarioPeak = scenarioPeak === null ? peak : Math.max(scenarioPeak, peak);
    }
    costCount = used.size;
    costIntervals = costCount ? ["monthly"] : [];
  } else {
    const compatibleCost = cost.filter((row) => !row.test && reportCost(row.record) !== null);
    costGrouping = reportCostGrouping(compatibleCost, grouping);
    const selectedCost = reportInputRows(compatibleCost, costGrouping);
    for (const row of selectedCost) {
      const value = reportCost(row.record);
      if (value === null) continue;
      addReportBucket(costBuckets, row.parts, costGrouping, "cost", value);
      totalCost = (totalCost ?? 0) + value;
    }
    costCount = selectedCost.length;
    costIntervals = [...new Set(selectedCost.map((row) => row.interval))];
  }

  const areas = [...byId.keys()].map((id) => {
    const f = facilities.find((item) => String(item.facilityId) === id);
    return reportNumber(f?.floor_area_m2 ?? f?.floorAreaM2);
  });
  const area = areas.length && areas.every((value) => value !== null && value > 0)
    ? areas.reduce((sum, value) => sum + value, 0) : null;

  return {
    energyPeriods: sortReportBuckets(energyBuckets),
    costPeriods: sortReportBuckets(costBuckets),
    costGrouping, costKind, scenarioPeak, scenarioConflicts, partialMonths, estimatedRows, estimateEligibleRows,
    byFacility: [...byId.values()].sort((a, b) => b.consumption - a.consumption),
    total, totalCost, demand: measuredPeak ?? estimatedPeak,
    demandEstimated: measuredPeak === null && estimatedPeak !== null,
    eui: total !== null && area ? total / area : null,
    energyCount: selectedEnergy.length, costCount,
    omittedEnergyCount: energy.length - selectedEnergy.length,
    energyIntervals: [...new Set(selectedEnergy.map((row) => row.interval))],
    costIntervals,
  };
}

function reportCostLabel(kind) {
  if (kind === "scenario-estimate") return "Estimated cost (test blended rate)";
  if (kind === "scenario-monthly") return "Simulated tariff cost (test)";
  return "Total Cost";
}

function reportSourceLabel(item) {
  const base = item.source === "synthetic" ? "Synthetic energy" : "Non-synthetic records";
  return item.costMode === "scenario" ? `${base} · Test tariff sample ${item.sample || "unselected"}` : `${base} · Non-test costs`;
}

function reportExportRows(item) {
  const rows = new Map();
  const include = (series, interval, key) => {
    for (const entry of series) {
      const id = `${interval}:${entry.period}`;
      const row = rows.get(id) || { period: entry.period, interval: reportIntervalLabel(interval), consumption: null, cost: null, cost_basis: "" };
      row[key] = entry[key];
      if (key === "cost") row.cost_basis = reportCostLabel(item.costKind) + (item.costMode === "scenario" ? ` · Sample ${item.sample}` : "");
      rows.set(id, row);
    }
  };
  include(item.energyPeriods, item.frequency, "consumption");
  include(item.costPeriods, item.costGrouping, "cost");
  return [...rows.values()].sort((a, b) => a.period.localeCompare(b.period) || a.interval.localeCompare(b.interval));
}

function reportEnergy(record) {
  for (const value of [record.electricity_consumption_kwh, record.facility_energy_kwh, record.consumption_kwh]) {
    const explicit = reportNumber(value);
    if (explicit !== null) return explicit;
  }
  const unit = String(record.consumption_unit || record.unit || "").toLowerCase().trim();
  if (unit !== "kwh") return null;
  return reportNumber(record.consumption ?? record.energy_consumption);
}

function reportCost(record) {
  // Explicit RM fields identify their currency without needing currency:"MYR".
  // Use one total, never add the energy/network/capacity/retail components again.
  for (const value of [record.total_electricity_cost_rm, record.electricity_cost_rm, record.total_cost_rm, record.cost_rm]) {
    const amount = reportNumber(value);
    if (amount !== null) return amount;
  }
  const currency = String(record.currency || "").toUpperCase().trim();
  if (!["MYR", "RM", "MYR (RM)"].includes(currency)) return null;
  return reportNumber(record.electricity_cost ?? record.total_amount ?? record.amount);
}

function reportDemand(record) {
  if (record.peak_demand_kw != null) return reportNumber(record.peak_demand_kw);
  if (String(record.demand_unit || "").toLowerCase() !== "kw") return null;
  return reportNumber(record.demand);
}

function reportSum(rows, getter) {
  const numbers = rows.map(getter).filter((value) => value !== null);
  return numbers.length ? numbers.reduce((a, b) => a + b, 0) : null;
}

function reportFormat(value, unit = "") {
  return value === null || value === undefined
    ? "—"
    : `${value.toLocaleString("en-MY", { maximumFractionDigits: 2 })}${unit ? " " + unit : ""}`;
}

function ReportBars({ title, subtitle, rows, field, unit, color }) {
  const valid = rows.filter((row) => row[field] !== null);
  const visible = valid.slice(-168);
  const maximum = visible.reduce((max, row) => Math.max(max, row[field]), 1);
  return (
    <article className="staff-report-card staff-report-chart">
      <h2>{title}</h2>
      <p>{subtitle}</p>
      {valid.length ? (
        <div className="staff-report-bars">
          {valid.length > visible.length && <small>Showing the latest {visible.length} of {valid.length} periods. Download CSV for all periods.</small>}
          {visible.map((row) => (
            <div className="staff-report-bar-row" key={row.period}>
              <span>{row.period}</span>
              <div className="staff-report-bar-track">
                {row[field] !== null && <div style={{ width: `${row[field] / maximum * 100}%`, background: color }} />}
              </div>
              <strong>{reportFormat(row[field], unit)}</strong>
            </div>
          ))}
        </div>
      ) : <div className="staff-report-empty">No matching values available.</div>}
    </article>
  );
}

function StaffReportsPage({ facilities, isLoadingFacilities, currentUser, onBack, history, setHistory }) {
  const [facility, setFacility] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [frequency, setFrequency] = useState("monthly");
  const [source, setSource] = useState("synthetic");
  const [costMode, setCostMode] = useState("recorded");
  const [scenarioSample, setScenarioSample] = useState("1");
  const [data, setData] = useState({ energy: [], cost: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [report, setReport] = useState(null);
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setData({ energy: [], cost: [] });
    setReport(null);
    setError("");
    setLoading(true);
    if (isLoadingFacilities) return () => { cancelled = true; };
    const assigned = facilities.filter((item) =>
      item.facilityId && (currentUser.facilityIds || []).some((id) => String(id) === String(item.facilityId))
    );
    if (!assigned.length) {
      setError("No facilities are assigned to this account.");
      setLoading(false);
      return () => { cancelled = true; };
    }
    Promise.all(assigned.map(async (item) => {
      const id = item.facilityId;
      const [energy, cost] = await Promise.all([getEnergyRecords(id), getCostRecords(id)]);
      const normalize = (rows) => (Array.isArray(rows) ? rows : []).map((row) => ({
        ...row, facility_id: id, facility: item.facilityName || item.name || id,
      }));
      return { energy: normalize(energy), cost: normalize(cost) };
    })).then((groups) => {
      if (!cancelled) {
        const next = {
          energy: groups.flatMap((group) => group.energy),
          cost: groups.flatMap((group) => group.cost),
        };
        setData(next);
        const nonTest = [...next.energy, ...next.cost].filter((row) => !reportIsTest(row));
        setSource((previous) => nonTest.some((row) => reportIsSynthetic(row) === (previous === "synthetic"))
          ? previous : nonTest.some(reportIsSynthetic) ? "synthetic" : nonTest.length ? "other" : "synthetic");
        const validScenarios = next.cost.filter((row) => reportIsTest(row) &&
          reportFrequency(row) === "monthly" && reportScenarioSample(row) && reportCost(row) !== null);
        const hasSyntheticCost = next.cost.some((row) => !reportIsTest(row) && reportIsSynthetic(row) && reportCost(row) !== null);
        const loadedSamples = [...new Set(validScenarios.map(reportScenarioSample))].sort((a, b) => Number(a) - Number(b));
        setScenarioSample((previous) => loadedSamples.includes(previous) ? previous : loadedSamples[0] || previous);
        // If only test tariff costs are available, make their explicitly
        // labelled scenario mode visible. Staff can switch to non-test costs.
        setCostMode(!hasSyntheticCost && validScenarios.length ? "scenario" : "recorded");
      }
    }).catch((err) => {
      if (!cancelled) setError(err?.message || "Unable to load report data.");
    }).finally(() => {
      if (!cancelled) setLoading(false);
    });
    return () => { cancelled = true; };
  }, [facilities, isLoadingFacilities, currentUser.uid, refresh]);

  const prepared = useMemo(() => ({
    energy: prepareReportRows(data.energy),
    cost: prepareReportRows(data.cost),
  }), [data]);
  const scoped = useMemo(() => {
    const inFacility = (row) => facility === "all" || String(row.record.facility_id) === facility;
    const inDate = (row) => (!from || row.day >= from) && (!to || row.day <= to);
    const matches = (row) => inFacility(row) && inDate(row) && !row.test &&
      row.synthetic === (source === "synthetic");
    const scenarioRows = prepared.cost.filter((row) => {
      if (!inFacility(row) || !row.test || row.interval !== "monthly" || !row.sample || reportCost(row.record) === null) return false;
      const { start, end } = reportMonthBounds(row.parts);
      return (!from || end >= from) && (!to || start <= to);
    });
    return { energy: prepared.energy.filter(matches), cost: prepared.cost.filter(matches), scenarioRows };
  }, [prepared, facility, source, from, to]);
  const samples = useMemo(() => [...new Set(scoped.scenarioRows.map((row) => row.sample))].sort((a, b) => Number(a) - Number(b)), [scoped.scenarioRows]);
  const effectiveMode = source === "synthetic" && costMode === "scenario" ? "scenario" : "recorded";
  const effectiveSample = scenarioSample;
  const selectedCost = effectiveMode === "scenario" ? scoped.scenarioRows : scoped.cost;
  const calculated = useMemo(() => buildReportTotals(scoped.energy, selectedCost, frequency, facilities, {
    costMode: effectiveMode, sample: effectiveSample, from, to,
  }), [scoped.energy, selectedCost, frequency, facilities, effectiveMode, effectiveSample, from, to]);
  const available = useMemo(() => new Set([...scoped.energy, ...selectedCost].map((row) => row.interval)), [scoped.energy, selectedCost]);
  const canGroup = (interval) => [...available].some((input) => reportCanGroup(input, interval));
  const invalidRange = Boolean(from && to && from > to);
  const ready = !loading && !error && !invalidRange && (calculated.energyPeriods.length > 0 || calculated.costPeriods.length > 0);
  const filteredFacilities = facilities.filter((item) => (currentUser.facilityIds || []).some((id) => String(id) === String(item.facilityId)));
  const facilityLabel = facility === "all" ? "All assigned facilities" : filteredFacilities.find((item) => String(item.facilityId) === facility)?.facilityName || facility;
  const snapshot = () => ({
    id: String(Date.now()) + Math.random().toString(36).slice(2, 6),
    uid: currentUser.uid, created: new Date().toISOString(), facilityLabel,
    from, to, frequency, source, costMode: effectiveMode, sample: effectiveSample, ...calculated,
  });
  const generate = () => {
    if (!ready) return;
    const item = snapshot();
    setReport(item);
    setHistory((previous) => [item, ...previous.filter((entry) => entry.uid === currentUser.uid)].slice(0, 20));
  };
  const displayed = report || calculated;
  const exportReport = (item) => exportRecordsCSV(reportExportRows(item), [
    { key: "period", label: "Period (Malaysia time)" },
    { key: "interval", label: "Report interval" },
    { key: "consumption", label: "Recorded consumption (kWh)" },
    { key: "cost", label: "Cost (MYR)" },
    { key: "cost_basis", label: "Cost basis" },
  ], "EnergyLens_Report_" + item.frequency + (item.costMode === "scenario" ? "_TEST_SAMPLE_" + item.sample : ""));
  const change = (setter) => (event) => { setter(event.target.value); setReport(null); };

  return (
    <section className="entry-page staff-reports-page">
      <FloatingBackButton onBack={onBack} />
      <div className="staff-report-heading">
        <div><div className="record-breadcrumb"><button onClick={onBack}>Dashboard</button><span>/</span><strong>Reports</strong></div>
          <h1>Reports</h1><p>Review energy consumption and costs across your assigned facilities.</p>
        </div>
        <div className="staff-report-actions">
          <button className="page-dashboard-button" onClick={onBack}><ArrowLeft size={16} /> Dashboard</button>
          <button className="record-export-button" disabled={!ready} onClick={() => exportReport(report || snapshot())}>Download CSV</button>
          <button className="record-export-button" disabled={!ready && !report} onClick={() => window.print()}>Print / PDF</button>
        </div>
      </div>
      <article className="staff-report-card staff-report-filters">
        <h2>Generate Report</h2>
        <div className="staff-report-filter-grid">
          <label>Facility<select value={facility} onChange={change(setFacility)}><option value="all">All assigned facilities</option>{filteredFacilities.map((item) => <option key={item.facilityId} value={item.facilityId}>{item.facilityName || item.name || item.facilityId}</option>)}</select></label>
          <label>Start date<input type="date" value={from} onChange={change(setFrom)} /></label>
          <label>End date<input type="date" value={to} onChange={change(setTo)} /></label>
          <label>Report frequency<select value={frequency} onChange={change(setFrequency)}>{REPORT_INTERVALS.map((item) => <option key={item} value={item} disabled={!loading && !error && available.size > 0 && !canGroup(item)}>{reportIntervalLabel(item)}{!loading && !error && available.size > 0 && !canGroup(item) ? " (requires finer records)" : ""}</option>)}</select></label>
          <label>Data source<select value={source} onChange={change(setSource)}><option value="synthetic">Synthetic only (non-test energy)</option><option value="other">Not marked synthetic</option></select></label>
          <label>Cost source<select value={effectiveMode} onChange={change(setCostMode)}>
            <option value="recorded">Recorded costs (non-test)</option>
            {source === "synthetic" && <option value="scenario">Synthetic tariff scenario (TEST)</option>}
          </select></label>
          {effectiveMode === "scenario" && <label>Tariff scenario sample<select value={effectiveSample} onChange={change(setScenarioSample)} disabled={!samples.length}>
            {!samples.includes(effectiveSample) && <option value={effectiveSample}>Sample {effectiveSample} (not available for these filters)</option>}
            {samples.map((sample) => <option key={sample} value={sample}>Sample {sample}</option>)}
          </select></label>}
          <button type="button" className="record-add-button staff-generate-report" disabled={!ready} onClick={generate}><FileText size={17} /> Generate Report</button>
        </div>
        {!loading && !error && available.size > 0 && <p>Available input records: {[...available].sort((a, b) => (REPORT_INTERVAL_RANK[a] ?? 99) - (REPORT_INTERVAL_RANK[b] ?? 99)).map(reportIntervalLabel).join(", ")}. Reports group records by the selected frequency (Malaysia time).</p>}
        {effectiveMode === "scenario" && !samples.includes(effectiveSample) && !loading && <p role="status">Sample {effectiveSample} has no matching records. Choose an available sample or change the cost source.</p>}
        {effectiveMode === "scenario" && <p><strong>TEST scenario — not a billed cost.</strong> Monthly and longer reports sum complete selected scenario bills for one sample. Hourly and daily reports estimate costs from that sample's monthly blended RM/kWh rate and matching baseline energy. Test and ordinary bills are never added together.</p>}
        {invalidRange && <p role="alert">End date must be on or after the start date.</p>}
        {loading ? <p role="status">Loading assigned facility records...</p> : error ? <p role="alert">{error} <button className="record-export-button" onClick={() => setRefresh((n) => n + 1)}>Retry</button></p> : !ready && !invalidRange ? <p>No usable energy or MYR cost values match these filters. Try another report frequency, source or date range.</p> : null}
      </article>
      {!loading && !error && !invalidRange && <>
        <div className="staff-report-print-meta"><strong>{facilityLabel}</strong><span>{from || "Earliest record"} – {to || "Latest record"} · {reportIntervalLabel(frequency)} · {reportSourceLabel({ source, costMode: effectiveMode, sample: effectiveSample })} · Malaysia time</span></div>
        <div className="staff-report-metrics">
          {[
            ["Total Consumption", displayed.total, "kWh", Zap, "Recorded kWh values"],
            [reportCostLabel(displayed.costKind), displayed.totalCost, "MYR", Coins,
              displayed.costKind === "scenario-estimate" ? "Monthly blended rate × baseline kWh" :
                displayed.costKind === "scenario-monthly" ? "One test bill per facility-month · not billed" :
                `Recorded RM values · ${reportIntervalLabel(displayed.costGrouping)} chart`],
            ["Energy Use Intensity", displayed.eui, "kWh/m²", Activity, "Selected period · available floor area"],
            [displayed.demandEstimated ? "Estimated Peak Demand" : "Peak Demand", displayed.demand, "kW", ChartNoAxesCombined,
              displayed.demandEstimated ? "Highest hourly average / estimated kW · not utility maximum" : "Highest available recorded facility demand"],
          ].map(([label, value, unit, Icon, note]) => (
            <article key={label} className="staff-report-card staff-report-metric"><div><span>{label}</span><span className="staff-report-icon"><Icon size={19} /></span></div><strong>{reportFormat(value, unit)}</strong><small>{note}</small></article>
          ))}
        </div>
        <p className="staff-report-note">
          Input intervals used: energy {displayed.energyIntervals.map(reportIntervalLabel).join(", ") || "unavailable"}; cost {displayed.costIntervals.map(reportIntervalLabel).join(", ") || "unavailable"}.
          {" "}Only the finest compatible energy interval per facility is added; same-interval duplicates and incomplete coverage are not audited.
          {displayed.omittedEnergyCount > 0 && ` ${displayed.omittedEnergyCount.toLocaleString("en-MY")} energy records at other intervals were excluded.`}
          {displayed.costKind === "scenario-estimate" && ` Estimated cost coverage: ${displayed.estimatedRows.toLocaleString("en-MY")} of ${displayed.estimateEligibleRows.toLocaleString("en-MY")} selected energy records have a matching verified test monthly rate. Estimated totals may differ from whole-month scenario bills because baseline consumption differs. This is not an actual hourly tariff.`}
          {displayed.costKind === "scenario-monthly" && " Scenario costs cover complete selected months only; partial months are not prorated."}
          {displayed.partialMonths > 0 && ` ${displayed.partialMonths} partial-month scenario bills were excluded.`}
          {displayed.scenarioConflicts > 0 && ` ${displayed.scenarioConflicts} ambiguous duplicate scenario records were excluded.`}
          {displayed.scenarioPeak !== null && ` Scenario monthly peak reference: ${reportFormat(displayed.scenarioPeak, "kW")} (test estimate; not baseline or billed peak demand).`}
            {displayed.costKind === "recorded" && displayed.costGrouping !== frequency && ` Recorded costs are charted ${reportIntervalLabel(displayed.costGrouping).toLowerCase()} because finer cost readings are unavailable.`}
          {" "}Missing values and unconfirmed currency are excluded. EUI is for the selected period, not annual EPI.
        </p>
        <div className="staff-report-charts">
          <ReportBars title={`${reportIntervalLabel(frequency)} Energy Consumption`} subtitle="Recorded consumption (kWh)" rows={displayed.energyPeriods} field="consumption" unit="kWh" color="#3279cf" />
          <ReportBars title={`${reportIntervalLabel(displayed.costGrouping)} ${displayed.costKind === "scenario-estimate" ? "Estimated Cost Trend" : displayed.costKind === "scenario-monthly" ? "Test Tariff Cost Trend" : "Cost Trend"}`}
            subtitle={displayed.costKind === "scenario-estimate" ? "Simulated RM allocation using monthly blended rate · not billed hourly costs" :
              displayed.costKind === "scenario-monthly" ? "Selected test sample bills (MYR)" : "Recorded costs (MYR)"} rows={displayed.costPeriods} field="cost" unit="MYR" color="#18a477" />
        </div>
        <article className="staff-report-card">
          <h2>Consumption by Facility</h2><p>Share of available recorded consumption</p>
          {displayed.byFacility.length ? displayed.byFacility.map((item, index) => (
            <div className="staff-report-bar-row" key={index}><span>{item.facility}</span><div className="staff-report-bar-track"><div style={{ width: displayed.total > 0 ? `${item.consumption / displayed.total * 100}%` : "0%" }} /></div><strong>{reportFormat(item.consumption, "kWh")}</strong></div>
          )) : <div className="staff-report-empty">No consumption data available.</div>}
          <small>{displayed.energyCount} energy records · {displayed.costCount} cost records matched</small>
        </article>
      </>}
      <article className="staff-report-card staff-report-history">
        <h2>Report History</h2><p>Reports generated during this signed-in session. No reports are written to Firestore.</p>
        {history.filter((item) => item.uid === currentUser.uid).length ? (
          <div className="record-table-wrap"><table className="record-table"><thead><tr><th>Generated</th><th>Facility</th><th>Period</th><th>Frequency</th><th>Cost basis</th><th>Actions</th></tr></thead><tbody>
            {history.filter((item) => item.uid === currentUser.uid).map((item) => <tr key={item.id}><td>{new Date(item.created).toLocaleString()}</td><td>{item.facilityLabel}</td><td>{item.from || "Earliest record"} – {item.to || "Latest record"}</td><td>{reportIntervalLabel(item.frequency)}</td><td>{reportSourceLabel(item)}</td><td><button type="button" className="record-export-button" onClick={() => exportReport(item)}>CSV</button></td></tr>)}
          </tbody></table></div>
        ) : <div className="staff-report-empty">Generate a report to see it here.</div>}
      </article>
    </section>
  );
}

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
  onSelectFile,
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
  const [isSaving, setIsSaving] = useState(false);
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
        facility: selectedFacilityId,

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

    if (isSaving) return;

    setIsSaving(true);
    setProcessingError("");

    try {
      const saved = await onSave(config.title, {
        ...formValues,
        approved_estimates: approvedEstimates,
        estimation_metadata: estimatedFields,
        ocr_document_id: documentId,
      });

      if (saved === false) {
        setProcessingError(
          "The monthly bill could not be saved. Please review the facility and try again."
        );
      }
    } catch (error) {
      console.error("Unable to save extracted bill:", error);
      setProcessingError(error?.message || "Unable to save the extracted bill.");
    } finally {
      setIsSaving(false);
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
    <section className="document-extraction-page document-extraction-redesign">
      <FloatingBackButton onBack={onBack} />

      <div className="document-redesign-heading">
        <div className="document-redesign-title">
          <div className="document-redesign-breadcrumb">
            EnergyLens <span>/</span> Staff <span>/</span> Document Extraction
          </div>
          <div className="document-redesign-title-row">
            <h1>Document Extraction</h1>
            <span className="ocr-version-pill">v2.4 / Smart OCR Processing</span>
            <span className={`ocr-process-pill ${isExtracted ? "is-complete" : isProcessing ? "is-processing" : ""}`}>
              <span className="ocr-status-dot" />
              {isProcessing ? "Processing Document" : isExtracted ? "Document Processed" : "Ready to Process"}
            </span>
          </div>
        </div>
      </div>

      <div className="document-redesign-filebar">
        <div className="document-redesign-file-icon">
          <FileText size={22} />
        </div>
        <div className="document-redesign-file-meta">
          <strong>{selectedFile?.name || "No document selected"}</strong>
          <span>
            {selectedFile
              ? `Uploaded document${selectedFile.size ? ` • ${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB` : ""}`
              : "Upload a utility bill to begin extraction"}
          </span>
        </div>
        <div className="document-redesign-file-status">
          <span className={`ocr-file-status ${isExtracted ? "is-complete" : ""}`}>
            {isProcessing ? "Processing..." : isExtracted ? "Extraction Complete" : "Awaiting Extraction"}
          </span>
          <small>{isExtracted ? "OCR Extraction Successful" : "OCR Extraction Not Started"}</small>
        </div>
        {!selectedFile && (
          <label className="ocr-direct-upload">
            <FileUp size={16} /> Browse Files
            <input type="file" accept=".pdf,.jpg,.jpeg,.png"
              onChange={(event) => { onSelectFile?.(event.target.files?.[0]); event.target.value = ""; }}
            />
          </label>
        )}
        <button
          type="button"
          className="ocr-view-original-button"
          onClick={handlePreview}
          disabled={!documentId}
          title={!documentId ? "Available after successful extraction" : "View the original uploaded document"}
        >
          <FileText size={15} />
          View Original PDF
        </button>
      </div>

      <div className="document-redesign-setup-card">
        <div className="ocr-section-heading">
          <span className="ocr-section-number">01</span>
          <h2>Setup &amp; Facility</h2>
        </div>
        <div className="ocr-setup-grid">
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
                <option key={type} value={type}>{type}</option>
              ))}
            </select>
          </div>

          <div className="ocr-extracted-on">
            <label>Extracted on</label>
            <div>{isExtracted ? "OCR Extraction Successful" : "Not extracted yet"}</div>
          </div>

          <button
            type="button"
            className="extraction-start-button ocr-extract-action"
            onClick={handleExtractAndFill}
            disabled={isProcessing || isLoadingFacilities || !selectedFile || !selectedFacilityId}
          >
            <ScanLine size={17} />
            {isProcessing ? "Processing..." : isExtracted ? "Extract Again" : "Extract & Fill Form"}
          </button>
        </div>
      </div>

      {processingError && (
        <p className="barcode-camera-error ocr-redesign-error" role="alert">
          {processingError}
        </p>
      )}

      {isExtracted ? (
        <form className="document-extraction-form ocr-redesign-form" onSubmit={handleSave}>
          {estimatedFields.length > 0 && (
            <section className="ocr-redesign-card ocr-estimation-section">
              <div className="ocr-section-heading">
                <span className="ocr-section-number">02</span>
                <h2>Historical Estimation Review</h2>
                <span className="ocr-approval-required">Staff Approval Required</span>
              </div>
              <div className="ocr-estimation-grid">
                {estimatedFields.map((estimate) => {
                  const fieldMapping = {
                    consumption_kwh: "consumption",
                    maximum_demand_kw: "demand",
                    historical_consumption: "historical_consumption",
                    energy_use_intensity: "energy_use_intensity",
                  };
                  const targetField = fieldMapping[estimate.field];
                  const displayName = estimate.field
                    .replaceAll("_", " ")
                    .replace(/\b\w/g, (letter) => letter.toUpperCase());

                  return (
                    <div className="ocr-estimation-item" key={estimate.field}>
                      <div className="ocr-estimation-item-top">
                        <strong>{displayName}</strong>
                        <span className="ocr-confidence-pill">
                          {estimate.confidence || "Estimated"}
                        </span>
                      </div>
                      <div className="ocr-estimation-stats">
                        <div>
                          <span>Estimated Value</span>
                          <strong>{estimate.value ?? "—"}{estimate.field.includes("consumption") ? " kWh" : estimate.field === "energy_use_intensity" ? " kWh/m²" : ""}</strong>
                        </div>
                        <div>
                          <span>Estimation Method</span>
                          <strong>{estimate.method || "Historical estimation"}</strong>
                        </div>
                        <div>
                          <span>No. Samples</span>
                          <strong>{estimate.sample_count ?? "—"}</strong>
                        </div>
                      </div>
                      <label className="ocr-estimation-approval">
                        <input
                          type="checkbox"
                          checked={approvedEstimates[estimate.field] === true}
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
                        <span>I have reviewed and approve this estimated value</span>
                      </label>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <div className="ocr-data-sections-grid">
            {config.sections.map((section, index) => (
              <section
                className={`entry-section extraction-entry-section ocr-redesign-card ocr-data-section-card ${/additional|remark|note/i.test(section.title) ? "ocr-full-width-section" : ""}`}
                key={section.title}
              >
                <div className="ocr-section-heading">
                  <span className="ocr-section-number">
                    {String(index + (estimatedFields.length > 0 ? 3 : 2)).padStart(2, "0")}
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
                      facilities={facilities}
                      selectedFacilityId={selectedFacilityId}
                      isLoadingFacilities={isLoadingFacilities}
                    />
                  ))}
                </div>
              </section>
            ))}
          </div>

          <div className="document-extraction-footer ocr-redesign-footer">
            <button
              type="button"
              className="view-extracted-text-button"
              onClick={() => setShowExtractedText((current) => !current)}
              aria-expanded={showExtractedText}
            >
              <FileText size={16} />
              {showExtractedText ? "Hide Extracted Text" : "View Extracted Text"}
            </button>

            <div className="ocr-footer-actions">
              <button type="submit" className="entry-save-button" disabled={isSaving}>
                <CheckCircle2 size={16} />
                {isSaving ? "Saving..." : "Approve & Save Bill"}
              </button>
            </div>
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
                <iframe title="Original document preview" src={previewUrl} style={{ width: "100%", minHeight: "600px", border: 0 }} />
              ) : (
                <img src={previewUrl} alt="Original uploaded document" style={{ display: "block", maxWidth: "100%", maxHeight: "700px", margin: "0 auto" }} />
              )}
            </div>
          )}
        </form>
      ) : (
        <div className="ocr-redesign-empty ocr-redesign-card">
          <div className="ocr-empty-icon"><ScanLine size={26} /></div>
          <strong>{isProcessing ? "Processing your document" : "Ready to extract your document"}</strong>
          <p>
            {isProcessing
              ? "The document is being uploaded and processed by the EnergyLens OCR service."
              : "Select a facility and form type, then click Extract & Fill Form to populate the review form."}
          </p>
        </div>
      )}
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
    setEditingRecord(null);
    setReportHistory([]);
    setNotice("");
  } catch (error) {
    console.error("Logout failed:", error);
    setNotice("Unable to log out. Please try again.");
  }
};

  const fileInputRef = useRef(null);

  const [currentUser, setCurrentUser] = useState(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [editingRecord, setEditingRecord] = useState(null);
  const [reportHistory, setReportHistory] = useState([]);
  const [loadedRecordsKey, setLoadedRecordsKey] = useState("");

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
  const [firestoreRecords, setFirestoreRecords] = useState([]);
  const [isLoadingRecords, setIsLoadingRecords] = useState(false);
  const [recordsError, setRecordsError] = useState("");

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
  // LOAD RECORDS FROM FIRESTORE FOR THE SELECTED CATEGORY
  useEffect(() => {
    let isMounted = true;

    const loadRecords = async () => {
      const config = recordPageConfigs[activePage];
      const requestKey = `${currentUser?.uid || ""}:${activePage}`;
      setLoadedRecordsKey("");
      setFirestoreRecords([]);

      if (!currentUser || currentUser.role !== "staff" || !config) {
        setFirestoreRecords([]);
        setRecordsError("");
        setIsLoadingRecords(false);
        return;
      }

      if (isLoadingFacilities) return;

      if (!facilities.length) {
        setFirestoreRecords([]);
        setRecordsError("No facilities are assigned to this account.");
        setLoadedRecordsKey(requestKey);
        setIsLoadingRecords(false);
        return;
      }

      const loaders = {
        "Energy Data Entry": getEnergyRecords,
        "Cost Data Entry": getCostRecords,
        "Operational Data Entry": getOperationalRecords,
        "Equipment Registration": getEquipmentByFacility,
        "Environmental Data Entry": getEnvironmentalRecords,
      };
      const loadCategory = loaders[config.entryTitle];

      if (!loadCategory) {
        setFirestoreRecords([]);
        setRecordsError("Unsupported record category.");
        setLoadedRecordsKey(requestKey);
        setIsLoadingRecords(false);
        return;
      }

      setIsLoadingRecords(true);
      setRecordsError("");

      try {
        const groups = await Promise.all(
          facilities.filter((facility) => (currentUser.facilityIds || []).some((id) => String(id) === String(facility.facilityId))).map(async (facility) => {
            const facilityId = facility.facilityId;
            if (!facilityId) return [];

            const rows = await loadCategory(facilityId);
            const facilityName = facility.facilityName || facility.name || facilityId;

            return (Array.isArray(rows) ? rows : []).map((record) => {
              const normalized = {
                ...record,
                facility: facilityName,
                facility_id: record.facility_id || facilityId,
                savedAt: record.created_at || record.createdAt || record.updated_at || null,
              };

              if (config.entryTitle === "Energy Data Entry") {
                normalized.consumption = record.electricity_consumption_kwh ?? record.consumption ?? "";
                normalized.consumption_unit = record.consumption_unit || "kWh";
              }

              if (config.entryTitle === "Cost Data Entry") {
                normalized.amount = record.amount ?? record.electricity_cost ?? record.total_amount ?? "";
                normalized.total_amount = record.total_amount ?? record.electricity_cost ?? "";
                normalized.billing_start = record.billing_start || record.billing_period_start || "";
                normalized.billing_end = record.billing_end || record.billing_period_end || record.record_date || "";
              }

              if (config.entryTitle === "Equipment Registration") {
                normalized.equipment_id = record.equipment_id || record.equipment_code || record.id || "";
                normalized.rated_capacity_display = record.rated_capacity == null || record.rated_capacity === ""
                  ? "—"
                  : `${record.rated_capacity}${record.capacity_unit ? ` ${record.capacity_unit}` : ""}`;
                normalized.installation_date = record.installation_date || "";
              }

              if (config.entryTitle === "Environmental Data Entry") {
                normalized.record_date = record.record_date || record.timestamp || null;
              }

              return normalized;
            });
          })
        );

        if (isMounted) {
          const allRecords = groups.flat();
          allRecords.sort((a, b) => {
            const getMillis = (value) => {
              if (value?.toMillis) return value.toMillis();
              if (value?.toDate) return value.toDate().getTime();
              if (value instanceof Date) return value.getTime();
              const parsed = value ? new Date(value).getTime() : 0;
              return Number.isNaN(parsed) ? 0 : parsed;
            };
            return getMillis(b.record_date || b.billing_end || b.installation_date) -
              getMillis(a.record_date || a.billing_end || a.installation_date);
          });
          setFirestoreRecords(allRecords);
          setLoadedRecordsKey(requestKey);
        }
      } catch (error) {
        console.error("Firestore record loading failed:", error);
        if (isMounted) {
          setFirestoreRecords([]);
          setRecordsError(error?.message || "Unable to load records from Firestore. Check your Firestore permissions.");
          setLoadedRecordsKey(requestKey);
        }
      } finally {
        if (isMounted) setIsLoadingRecords(false);
      }
    };

    loadRecords();
    return () => {
      isMounted = false;
    };
  }, [currentUser, activePage, facilities, isLoadingFacilities]);

  // RESTORE FIREBASE AUTHENTICATION SESSION
useEffect(() => {
  let isMounted = true;

  const unsubscribe = observeAuthState(async (authUser) => {
    if (!authUser) {
      if (isMounted) {
        setCurrentUser(null);
        setReportHistory([]);
        setEditingRecord(null);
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

  // Legacy local records are retained for the existing Manager dashboard.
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

  const normalizeRoleForApp = (role) => String(role || "").trim().toLowerCase();

  // ========================================

  // FEATURE NAVIGATION

  // ========================================

  const handleFeatureClick = (feature) => {
    setEditingRecord(null);
    setActivePage(feature);

    setActiveNav("Home");

    setNotice("");

  };

  const handleNavigation = (page) => {

    if (page === "Logout") {

      handleLogout();

      return;

    }

    setEditingRecord(null);
    setActiveNav(page);
    setActivePage(page === "Data Records" ? "Energy Records" : page);

    setNotice("");

  };

  const handleBackHome = () => {
    setEditingRecord(null);
    setActivePage("Home");

    setActiveNav("Home");

    setNotice("");

  };

  // ========================================

  // SAVE ENTRY - TEMPORARY

  // ========================================

  const handleSaveEntry = async (title, values) => {
    try {
      const editingId = editingRecord?.id || editingRecord?.firestore_id ||
        editingRecord?.energy_id || editingRecord?.cost_id ||
        editingRecord?.operation_id || editingRecord?.equipment_doc_id ||
        editingRecord?.environmental_id;

      if (editingRecord && !editingId) {
        throw new Error("The selected record does not contain a valid Firestore document ID.");
      }

      if (editingRecord && title === "Energy Data Entry") {
        await updateEnergyRecord(editingId, {
          facility_id: values.facility,
          record_date: values.record_date,
          meter_number: values.meter_number || "",
          energy_source: values.energy_source || "",
          meter_type: values.meter_type || "",
          electricity_consumption_kwh: values.consumption,
          consumption_unit: values.consumption_unit || "kWh",
          peak_consumption: values.peak_consumption,
          off_peak_consumption: values.off_peak_consumption,
          peak_demand_kw: values.demand,
          demand_unit: values.demand_unit || "kW",
          energy_use_intensity: editingRecord.energy_use_intensity ?? values.energy_use_intensity ?? 0,
          historical_consumption: editingRecord.historical_consumption ?? values.historical_consumption ?? 0,
          remarks: values.remarks || "",
        }, currentUser);
        setNotice("Energy record updated successfully.");
        setEditingRecord(null);
        setActivePage("Energy Records");
        setActiveNav("Home");
        return true;
      }

      if (editingRecord && title === "Operational Data Entry") {
        await updateOperationalRecord(editingId, {
          facility_id: values.facility,
          record_date: values.record_date,
          department: values.department || "",
          activity: values.activity || "",
          reference_code: values.reference_code || "",
          metric_name: values.metric_name || "",
          metric_value: values.metric_value,
          unit: values.unit || "",
          reporting_period: values.reporting_period || "",
          remarks: values.remarks || "",
          operating_hours: editingRecord.operating_hours ?? 0,
          occupancy: editingRecord.occupancy ?? 0,
          utilization_rate: editingRecord.utilization_rate ?? 0,
        }, currentUser);
        setNotice("Operational record updated successfully.");
        setEditingRecord(null);
        setActivePage("Operational Records");
        setActiveNav("Home");
        return true;
      }

      if (editingRecord && title === "Cost Data Entry") {
        await updateCostRecord(editingId, {
          facility_id: values.facility,
          record_date: values.billing_end || values.billing_start || editingRecord.record_date,
          billing_start: values.billing_start || null,
          billing_end: values.billing_end || null,
          cost_category: values.cost_category || "Other",
          invoice_reference: values.invoice_reference || "",
          electricity_consumption_kwh: values.consumption,
          amount: values.amount,
          tax_amount: values.tax_amount,
          total_amount: values.total_amount || values.amount,
          electricity_cost: values.total_amount || values.amount || editingRecord.electricity_cost,
          currency: values.currency || "MYR",
          remarks: values.remarks || "",
          energy_id: editingRecord.energy_id || null,
        }, currentUser);
        setNotice("Cost record updated successfully.");
        setEditingRecord(null);
        setActivePage("Cost Records");
        setActiveNav("Home");
        return true;
      }

      if (editingRecord && title === "Equipment Registration") {
        const equipmentData = { ...values, facility_id: values.facility || values.facility_id };
        delete equipmentData.facility;
        await updateEquipment(editingId, equipmentData, currentUser);
        setNotice(`Equipment updated successfully: ${values.equipment_name || "record"}.`);
        setEditingRecord(null);
        setActivePage("Equipment Records");
        setActiveNav("Home");
        return true;
      }

      if (editingRecord && title === "Environmental Data Entry") {
        await updateEnvironmentalRecord(editingId, {
          facility_id: values.facility,
          record_date: values.record_date,
          weather_condition: values.weather_condition || "",
          temperature: values.temperature,
          humidity: values.humidity,
          rainfall: values.rainfall,
          solar_radiation: values.solar_radiation,
          indicator: values.indicator || editingRecord.indicator || "",
          emission_scope: values.emission_scope || editingRecord.emission_scope || "",
          reference_code: values.reference_code || editingRecord.reference_code || "",
          measured_value: values.measured_value ?? editingRecord.measured_value,
          unit: values.unit || editingRecord.unit || "",
          emission_factor: values.emission_factor ?? editingRecord.emission_factor,
          reporting_period: values.reporting_period || editingRecord.reporting_period || "",
          remarks: values.remarks || "",
        }, currentUser);
        setNotice("Environmental record updated successfully.");
        setEditingRecord(null);
        setActivePage("Environmental Records");
        setActiveNav("Home");
        return true;
      }

      // Manual Energy Data Entry: save directly to Firestore.
      if (title === "Energy Data Entry") {
        const result = await createManualEnergyRecord(
          {
            facility_id: values.facility,
            record_date: values.record_date,
            meter_number: values.meter_number,
            energy_source: values.energy_source,
            meter_type: values.meter_type,
            consumption: values.consumption,
            consumption_unit: values.consumption_unit,
            peak_consumption: values.peak_consumption,
            off_peak_consumption: values.off_peak_consumption,
            demand: values.demand,
            demand_unit: values.demand_unit,
            remarks: values.remarks,
          },
          currentUser
        );

        setNotice(
          `Energy record saved successfully! Energy ID: ${result.energy_id}`
        );

        setActivePage("Home");
        setActiveNav("Home");

        return true;
      }

      // ========================================
      // OPERATIONAL DATA ENTRY - FIRESTORE
      // ========================================

      if (title === "Operational Data Entry") {

        const operationId = await createOperationalRecord(
          {
            facility_id: values.facility,
            record_date: values.record_date || null,
            department: values.department || "",
            activity: values.activity || "",
            reference_code: values.reference_code || "",
            metric_name: values.metric_name || "",
            metric_value: values.metric_value,
            unit: values.unit || "",
            reporting_period: values.reporting_period || "",
            remarks: values.remarks || "",
          },
          currentUser
        );

        setNotice(
          `Operational record saved successfully! Record ID: ${operationId}`
        );

        setActivePage("Home");
        setActiveNav("Home");

        return true;
      }


      // ========================================
      // MONTHLY ELECTRICITY BILL WORKFLOW
      // ========================================

      if (
        title === "Cost Data Entry" &&
        values.cost_category === "Electricity"
      ) {
        const requestedFacilityId = values.facility || selectedFacilityId;

        const selectedFacility =
          facilities.find(
            (facility) =>
              String(facility.facilityId) === String(requestedFacilityId)
          ) ||
          facilities.find(
            (facility) =>
              String(facility.facilityName || facility.name || "")
                .trim()
                .toLowerCase() ===
              String(values.facility || "").trim().toLowerCase()
          );

        if (!selectedFacility?.facilityId) {
          throw new Error(
            "Select a valid facility before saving the monthly electricity bill."
          );
        }

        const electricityCost =
          values.total_amount !== "" &&
          values.total_amount !== undefined &&
          values.total_amount !== null
            ? values.total_amount
            : values.amount !== "" &&
              values.amount !== undefined &&
              values.amount !== null
              ? values.amount
              : values.electricity_cost;

        const consumption = Number(values.consumption);
        const cost = Number(electricityCost);

        const validDate = (value) =>
          value && !Number.isNaN(new Date(value).getTime());

        // Check essential information.
        const hasCompleteInformation =
          validDate(values.billing_start) &&
          validDate(values.billing_end) &&
          new Date(values.billing_start) <=
            new Date(values.billing_end) &&

          values.consumption !== "" &&
          values.consumption !== null &&
          values.consumption !== undefined &&
          Number.isFinite(consumption) &&
          consumption > 0 &&

          electricityCost !== "" &&
          electricityCost !== null &&
          electricityCost !== undefined &&
          Number.isFinite(cost) &&
          cost > 0;

        const monthlyBillData = {
          facility_id: selectedFacility.facilityId,
          billing_frequency: "monthly",

          billing_start: values.billing_start || null,
          billing_end: values.billing_end || null,

          electricity_consumption_kwh:
            values.consumption,

          peak_demand_kw:
            values.demand,

          energy_use_intensity:
            values.energy_use_intensity,

          historical_consumption:
            values.historical_consumption,

          electricity_cost: electricityCost,

          amount: values.amount,
          tax_amount: values.tax_amount,
          total_amount: values.total_amount,

          currency: values.currency || "MYR",

          invoice_reference:
            values.invoice_reference,

          remarks: values.remarks,

          approved_estimates:
            values.approved_estimates || {},

          estimation_metadata:
            values.estimation_metadata || [],

          ocr_document_id:
            values.ocr_document_id || "",
        };

        // ========================================
        // CASE 1: INCOMPLETE BILL -> SAVE DRAFT
        // ========================================

        if (!hasCompleteInformation) {
          const result = await saveMonthlyBillDraft(
            monthlyBillData,
            currentUser
          );

          setNotice(
            "Monthly electricity bill saved as a draft. Staff can complete the missing information later."
          );

          setActivePage("Home");
          setActiveNav("Home");

          return true;
        }

        // ========================================
        // CASE 2: COMPLETE BILL -> SAVE RECORDS
        // ========================================

        const result = await createMonthlyBillRecords(
          monthlyBillData,
          currentUser
        );

        setNotice(
          `Monthly electricity bill saved successfully! Energy ID: ${result.energy_id}; Cost ID: ${result.cost_id}.`
        );

        setActivePage("Home");
        setActiveNav("Home");

        return true;
      }


      // Save non-electricity cost records to the existing cost_data collection.
      if (title === "Cost Data Entry") {
        const costId = await createCostRecord({
          facility_id: values.facility,
          record_date: values.billing_end || values.billing_start,
          billing_start: values.billing_start || null,
          billing_end: values.billing_end || null,
          cost_category: values.cost_category || "Other",
          invoice_reference: values.invoice_reference || "",
          electricity_consumption_kwh: values.consumption,
          amount: values.amount,
          tax_amount: values.tax_amount,
          total_amount: values.total_amount || values.amount,
          currency: values.currency || "MYR",
          remarks: values.remarks || "",
        }, currentUser);
        setNotice(`Cost record saved successfully! Record ID: ${costId}`);
        setActivePage("Home");
        setActiveNav("Home");
        return true;
      }

      // Save equipment registrations to the existing equipment collection.
      if (title === "Equipment Registration") {
        const equipmentData = {
          ...values,
          facility_id: values.facility || values.facility_id,
        };
        delete equipmentData.facility;

        const equipmentId = await createEquipment(equipmentData, currentUser);
        setNotice(`Equipment registered successfully! Record ID: ${equipmentId}`);
        setActivePage("Home");
        setActiveNav("Home");
        return true;
      }

      // Save environmental measurements to the existing environmental_data collection.
      if (title === "Environmental Data Entry") {
        const environmentalId = await createEnvironmentalRecord({
          facility_id: values.facility,
          record_date: values.record_date,
          weather_condition: values.weather_condition || "",
          temperature: values.temperature,
          humidity: values.humidity,
          rainfall: values.rainfall,
          solar_radiation: values.solar_radiation,
          remarks: values.remarks || "",
        }, currentUser);
        setNotice(`Environmental record saved successfully! Record ID: ${environmentalId}`);
        setActivePage("Home");
        setActiveNav("Home");
        return true;
      }

      // Preserve the existing demo behaviour only for categories not connected to a service.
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

      const errorMessage = error?.message || "";
      const errorCode = error?.code || "";

      let friendlyMessage;

      // Firebase permission errors
      if (
        errorCode === "permission-denied" ||
        /missing or insufficient permissions/i.test(errorMessage)
      ) {
        friendlyMessage =
          "Unable to save your entry. Your account does not currently have permission to perform this action. Please contact your system administrator. Your information has not been saved.";
      }

      // Electricity consumption validation
      else if (
        /consumption must be greater than zero/i.test(errorMessage)
      ) {
        friendlyMessage =
          "Electricity consumption is missing or invalid. Please enter a value greater than zero kWh. If this information is unavailable on the bill, save it as a draft instead.";
      }

      // Other required-field validation
      else if (
        /is required|must be a valid|is invalid/i.test(errorMessage)
      ) {
        friendlyMessage =
          `Please check your information: ${errorMessage}`;
      }

      // Other errors
      else {
        friendlyMessage =
          "We couldn't save your entry. Please check your information and try again. If the problem continues, contact your system administrator.";
      }

      setNotice(friendlyMessage);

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
    setActiveNav("Document Extraction");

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
        activeNav={currentRecordConfig ? "Data Records" : activePage === "Document Extraction" || activePage === "Reports" ? activePage : activeNav}
        onNavigate={handleNavigation}
        user={currentUser}
        onLogout={handleLogout}
      />

      <main className="main-content">

        {/* HEADER */}

        <header className="top-header">

          <div className="staff-topbar-left"><div>
            <span>EnergyLens / Staff</span>
            <strong>{activePage}</strong>
          </div>
        </div>
          <div className="header-actions">
            <ThemeToggle user={currentUser} />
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
                      setEditingRecord(null);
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
                {/* STAFF WELCOME SECTION */}

        {activePage === "Home" && (
          <section className="staff-welcome">
            <span className="staff-workspace-label">
              STAFF WORKSPACE
            </span>

            <h1>
              Welcome, {(currentUser?.displayName || "Staff").toUpperCase()}
            </h1>

            <p>
              Manage facility data and maintain energy records.
            </p>
          </section>
        )}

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

                    PDF, JPG, JPEG and PNG · Maximum 20 MB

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
            onSelectFile={selectFile}
            selectedFile={selectedFile}
            currentUser={currentUser}
            facilities={facilities}
            selectedFacilityId={selectedFacilityId}
            setSelectedFacilityId={setSelectedFacilityId}
            isLoadingFacilities={isLoadingFacilities}
            onBack={handleBackHome}
            onSave={handleSaveEntry}
          />

        ) : activePage === "Reports" ? (
          <StaffReportsPage key={currentUser.uid}
            facilities={facilities}
            isLoadingFacilities={isLoadingFacilities}
            currentUser={currentUser}
            onBack={handleBackHome}
            history={reportHistory}
            setHistory={setReportHistory}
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
            onDashboard={handleBackHome}
            onBack={() => {
              if (editingRecord) {
                const returnPage = Object.values(recordPageConfigs).find((item) => item.entryTitle === activePage)?.title;
                setEditingRecord(null);
                setActivePage(returnPage || "Home");
                setActiveNav("Home");
                setNotice("");
              } else {
                handleBackHome();
              }
            }}
            onSave={handleSaveEntry}
            initialValues={editingRecord || null}
            savedCount={(savedRecords[activePage] || []).length}
            facilities={facilities}
            isLoadingFacilities={isLoadingFacilities}
            selectedFacilityId={selectedFacilityId}
          />

        ) : currentRecordConfig ? (

          <RecordPage
            key={activePage}
            config={currentRecordConfig}
            records={loadedRecordsKey === `${currentUser.uid}:${activePage}` ? firestoreRecords : []}
            isLoading={isLoadingFacilities || isLoadingRecords || loadedRecordsKey !== `${currentUser.uid}:${activePage}`}
            error={loadedRecordsKey === `${currentUser.uid}:${activePage}` ? recordsError : ""}
            onBack={handleBackHome}
            onCategoryChange={(title) => {
              setEditingRecord(null);
              setActivePage(title);
              setActiveNav("Data Records");
              setNotice("");
            }}
            onAdd={() => {
              setEditingRecord(null);
              setActivePage(currentRecordConfig.entryTitle);
              setActiveNav("Data Records");
              setNotice("");
            }}
            onEdit={(record) => {

              setEditingRecord(
                prepareRecordForEntry(record, currentRecordConfig)
              );

              setActivePage(currentRecordConfig.entryTitle);
              setActiveNav("Data Records");
              setNotice("");
            }}
          />

        ) : (

          <PlaceholderPage

            title={activePage}

            onBack={handleBackHome}

          />

        )}

        
        {/* USER-FRIENDLY NOTIFICATION */}

        {notice && (
          <div
            className={`notice-message ${
              /unable|couldn't|missing|invalid|please check|not saved|permission/i.test(notice)
                ? "notice-error"
                : "notice-success"
            }`}
            role="status"
            aria-live="polite"
          >
            <span className="notice-message-icon">
              {/unable|couldn't|missing|invalid|please check|not saved|permission/i.test(notice)
                ? "!"
                : "✓"}
            </span>

            <span className="notice-message-text">
              {notice}
            </span>

            <button
              type="button"
              onClick={() => setNotice("")}
              aria-label="Dismiss notification"
            >
              <X size={17} />
            </button>
          </div>
        )}
      </main>
    </div>
  );
}

export default App;
