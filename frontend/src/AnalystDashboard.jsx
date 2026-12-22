
import { useEffect, useMemo, useState } from "react";
import moruxLogo from "./assets/mr.logo.png";
import { getPCAResults } from "./services/pcaService";
import ProfilePage from "./components/ProfilePage";
import ThemeToggle from "./components/ThemeToggle";
import {
  Activity,
  BarChart3,
  Building2,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ChevronDown,
  Clock3,
  FileSearch,
  FileText,
  Gauge,
  LayoutDashboard,
  LogOut,
  Menu,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  X,
  UserRound,
  Zap,
} from "lucide-react";

import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  PieChart,
  Pie,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  ScatterChart,
  Scatter,
  ZAxis,
  ComposedChart,
  LabelList,
} from "recharts";

import "./AnalystDashboard.css";
import { getAllFacilities } from "./services/facilityService";
import { getEnergyRecords } from "./services/energyService";
import { getCostRecords } from "./services/costService";
import {
  getConsumptionStatistics,
} from "./services/consumptionStatisticsService";
import {
  getAllPredictionPages,
} from "./services/predictionApiService";
import {
  calculateTOPSIS,
  getGeneralTariffRecords,
} from "./services/topsisService";
import { calculateEPI } from "./services/epiService";
import {
  calculateEnergySimulation,
} from "./services/simulationService";
import RatingBadge from "./components/RatingBadge";


// -------------------------------------
// Replace with Firebase/backend results
// -------------------------------------


const INITIAL_OCR_ITEMS = [
  {
    id: 1,
    document: "Electricity_Bill_January.pdf",
    facility: "Main Administration Building",
    date: "2026-01-31",
    status: "Pending",
    energy: "4,250 kWh",
    cost: "RM 2,125.00",
  },
  {
    id: 2,
    document: "Electricity_Bill_February.pdf",
    facility: "Engineering Block",
    date: "2026-02-28",
    status: "Pending",
    energy: "3,800 kWh",
    cost: "RM 1,900.00",
  },
];

// -------------------------------------
// NAVIGATION
// -------------------------------------

const NAV_ITEMS = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "PCA Analysis", icon: BarChart3 },
  { label: "TOPSIS Analysis", icon: Activity },
  { label: "EPI Results", icon: Gauge },
  { label: "Energy Predictions", icon: TrendingUp },
  { label: "Simulation", icon: SlidersHorizontal },
  
];
const PREDICTION_PAGE_SIZE = 10;
const PCA_FACILITY_COLORS = [
  "#3286c5",
  "#159b83",
  "#9566c5",
  "#e69a38",
  "#df6680",
  "#438f91",
  "#6479c8",
  "#b47a49",
  "#6b9d55",
  "#ad659d",
];


const PCAExplorer = ({ pcaData }) => {
  const maxComponents = Math.max(1, pcaData.components.length);

  const [retainedComponents, setRetainedComponents] = useState(
    Math.min(2, maxComponents)
  );

  const [plotMode, setPlotMode] = useState("facility");
  // Interactive X and Y principal component selectors
const availableComponents = Math.min(5, maxComponents);

const [xComponent, setXComponent] = useState(1);
const [yComponent, setYComponent] = useState(2);

// Keep facility colours consistent across both viewing modes.
const facilityIds = [
  ...new Set([
    ...(pcaData.facilityScores || []).map(
      (item) => item.facilityId
    ),
    ...(pcaData.scatterPoints || []).map(
      (item) => item.facilityId
    ),
  ]),
].sort();

const facilityColors = Object.fromEntries(
  facilityIds.map((id, index) => [
    id,
    PCA_FACILITY_COLORS[
      index % PCA_FACILITY_COLORS.length
    ],
  ])
);

  const retainedVariance = pcaData.components
    .slice(0, retainedComponents)
    .reduce((sum, item) => sum + Number(item.variance || 0), 0);

  const informationLost = Math.max(0, 100 - retainedVariance);

  const sourceChartData =
  plotMode === "facility"
    ? (pcaData.facilityScores || [])
    : (pcaData.scatterPoints || []);

// Read the existing PCA scores without recalculating PCA.
const chartData = sourceChartData
  .map((point) => {
    const rawX =
      point.componentScores?.[xComponent - 1] ??
      point[`pc${xComponent}`];

    const rawY =
      point.componentScores?.[yComponent - 1] ??
      point[`pc${yComponent}`];

    const plotX = Number(rawX);
    const plotY = Number(rawY);

    return {
      ...point,
      plotX,
      plotY,
    };
  })
  .filter(
    (point) =>
      Number.isFinite(point.plotX) &&
      Number.isFinite(point.plotY)
  );

  // DEBUG: Find extreme PCA scatter observations
if (plotMode === "hourly") {
  const extremePoints = chartData.filter(
    (point) => Math.abs(point.plotX) > 10
  );

  console.log(
    "========== PCA EXTREME SCATTER POINTS =========="
  );

  console.table(
    extremePoints.map((point) => ({
      facilityId: point.facilityId,
      PC1: point.plotX,
      PC2: point.plotY,

      consumption:
        point.electricityConsumption ??
        point.electricity_consumption_kwh,

      electricityCost:
        point.electricityCost ??
        point.electricity_cost,

      costPerKwh:
        point.costPerKwh ??
        point.cost_per_kwh,
    }))
  );

  console.log("Complete extreme records:", extremePoints);
}

  // ========== PCA EXPLORER DEBUG ==========

const xValues = chartData.map(p => p.plotX);
const yValues = chartData.map(p => p.plotY);

console.log("PCA EXPLORER DEBUG:", {
  mode: plotMode,
  totalPoints: chartData.length,
  xComponent,
  yComponent,

  minX: Math.min(...xValues),
  maxX: Math.max(...xValues),

  minY: Math.min(...yValues),
  maxY: Math.max(...yValues),
});

console.table(
  chartData.slice(0, 10).map(p => ({
    facility: p.facilityId,
    PC1: p.plotX,
    PC2: p.plotY,
  }))
);

  const progressValue = Math.min(
    100,
    Math.max(0, retainedVariance)
  );

  return (
    <AnalystPanel
      title="Interactive PCA Explorer"
      subtitle="Explore facility patterns and principal component relationships."
    >
      <div className="pca-explorer-layout">

        {/* SCATTER PLOT */}
        <div className="pca-plot-section">

          <div className="pca-explorer-toolbar">

            <div className="pca-mode-switch" role="group">
              <button
                type="button"
                className={`pca-mode-button ${
                  plotMode === "facility" ? "active" : ""
                }`}
                aria-pressed={plotMode === "facility"}
                onClick={() => setPlotMode("facility")}
              >
                <Building2 size={15} />
                Facility Averages
              </button>

              <button
                type="button"
                className={`pca-mode-button ${
                  plotMode === "hourly" ? "active" : ""
                }`}
                aria-pressed={plotMode === "hourly"}
                onClick={() => setPlotMode("hourly")}
              >
                <Activity size={15} />
                Hourly Observations
              </button>
            </div>

            <div className="pca-component-selectors">

  <label>
    X Axis
    <select
      value={xComponent}
      onChange={(e) =>
        setXComponent(Number(e.target.value))
      }
    >
      {Array.from(
        { length: availableComponents },
        (_, index) => index + 1
      ).map((pc) => (
        <option key={pc} value={pc}>
          PC{pc}
        </option>
      ))}
    </select>
  </label>

  <label>
    Y Axis
    <select
      value={yComponent}
      onChange={(e) =>
        setYComponent(Number(e.target.value))
      }
    >
      {Array.from(
        { length: availableComponents },
        (_, index) => index + 1
      ).map((pc) => (
        <option key={pc} value={pc}>
          PC{pc}
        </option>
      ))}
    </select>
  </label>

</div>

            <div className="pca-chart-meta">
              <span className="pca-chart-dot" />
              {chartData.length.toLocaleString()} observations
            </div>

          </div>

          <div className="pca-scatter-chart">
            <ResponsiveContainer width="100%" height="100%">
              <ScatterChart
                margin={{
                  top: 15,
                  right: 25,
                  bottom: 25,
                  left: 15,
                }}
              >
                <CartesianGrid
                  stroke="#e8eef5"
                  strokeDasharray="4 4"
                />

                <XAxis
  type="number"
  dataKey="plotX"
  name={`PC${xComponent}`}
  tick={{ fill: "#8190a3", fontSize: 11 }}
  tickLine={false}
  axisLine={{ stroke: "#dce5ee" }}
  label={{
    value: `Principal Component ${xComponent}`,
    position: "insideBottom",
    offset: -14,
    fill: "#60758d",
    fontSize: 12,
  }}
/>

<YAxis
  type="number"
  dataKey="plotY"
  name={`PC${yComponent}`}
  tick={{ fill: "#8190a3", fontSize: 11 }}
  tickLine={false}
  axisLine={{ stroke: "#dce5ee" }}
  label={{
    value: `Principal Component ${yComponent}`,
    angle: -90,
    position: "insideLeft",
    fill: "#60758d",
    fontSize: 12,
  }}
/>

                <ZAxis range={[60, 60]} />

                <Tooltip
                  cursor={{
                    stroke: "#94a9bd",
                    strokeDasharray: "4 4",
                  }}
                  formatter={(value) =>
                    Number(value).toFixed(4)
                  }
                  contentStyle={{
                    borderRadius: 10,
                    border: "1px solid #e3ebf3",
                    boxShadow: "0 5px 18px rgba(20,45,75,0.10)",
                    fontSize: 12,
                  }}
                  labelFormatter={() => "PCA Observation"}
                />

                {facilityIds.map((facilityId) => {
                  const facilityPoints = chartData.filter(
                    (point) => point.facilityId === facilityId
                  );

                  if (!facilityPoints.length) return null;

                  return (
                    <Scatter
                      key={facilityId}
                      name={facilityId}
                      data={facilityPoints}
                      fill={facilityColors[facilityId]}
                      fillOpacity={
                        plotMode === "facility" ? 0.9 : 0.55
                      }
                    />
                  );
                })}

              </ScatterChart>
            </ResponsiveContainer>
          </div>

          <div className="pca-chart-caption">
  Each point represents an observation projected
  onto PC{xComponent} and PC{yComponent}.
  Colours distinguish individual facilities.
</div>

        </div>


        {/* DIMENSIONALITY REDUCTION SIMULATOR */}
        <aside className="pca-simulator-card">

          <span className="pca-simulator-kicker">
            DIMENSIONALITY REDUCTION
          </span>

          <h4>Retain useful information</h4>

          <p>
            Adjust the number of principal components to
            explore how much information is preserved.
          </p>

          <div className="pca-slider-row">
            <label>Retained Components</label>

            <strong>
              {retainedComponents} / {maxComponents}
            </strong>
          </div>

          <input
            className="pca-range-input"
            type="range"
            min="1"
            max={maxComponents}
            step="1"
            value={retainedComponents}
            onChange={(e) =>
              setRetainedComponents(Number(e.target.value))
            }
          />

          <div className="pca-range-labels">
            <span>1 component</span>
            <span>{maxComponents} components</span>
          </div>


          <div className="pca-simulator-results">

            <div className="pca-result-card retained">
              <span>Variance Retained</span>

              <strong>
                {retainedVariance.toFixed(2)}%
              </strong>
            </div>

            <div className="pca-result-card lost">
              <span>Information Lost</span>

              <strong>
                {informationLost.toFixed(2)}%
              </strong>
            </div>

          </div>


          <div className="pca-progress-track"
            role="progressbar"
            aria-valuenow={progressValue}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              className="pca-progress-fill"
              style={{ width: `${progressValue}%` }}
            />
          </div>

          <div className="pca-simulator-footnote">
            {retainedComponents} of {maxComponents} components
            currently retained.
          </div>

        </aside>

      </div>
    </AnalystPanel>
  );
};


// -------------------------------------
// REUSABLE COMPONENTS
// -------------------------------------

function getPredictionFacilityId(record) {
  const value =
    record?.facility_id ??
    record?.facilityId ??
    record?.facilityID ??
    record?.facility_code ??
    record?.facilityCode ??
    record?.facility?.facilityId ??
    record?.facility?.id;

  return value === null || value === undefined
    ? ""
    : String(value).trim();
}

function getRecordFacilityId(record) {
  const value =
    record?.facility_id ??
    record?.facilityId ??
    record?.facilityID ??
    record?.facility_code ??
    record?.facilityCode ??
    record?.facility?.facilityId ??
    record?.facility?.id;

  return value === null || value === undefined ? "" : String(value).trim();
}

function getRecordMonth(record) {
  const rawMonth =
    record?.month ??
    record?.reporting_month ??
    record?.reportingMonth ??
    record?.billing_month ??
    record?.billingMonth;

  if (typeof rawMonth === "string") {
    const match = rawMonth.trim().match(/^(\d{4})[-/](\d{1,2})$/);
    if (match) {
      return `${match[1]}-${String(Number(match[2])).padStart(2, "0")}`;
    }
  }

  const date = getDateValue(
    record?.record_date ??
    record?.recordDate ??
    record?.timestamp ??
    record?.created_at ??
    record?.createdAt
  );

  return date
    ? `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`
    : "";
}

function getDateValue(value) {
  if (!value) return null;

  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value;
  }

  if (typeof value.toDate === "function") {
    return value.toDate();
  }

  const date = new Date(value);

  return Number.isNaN(date.getTime()) ? null : date;
}

function formatDashboardNumber(value, digits = 2) {
  return Number(value || 0).toLocaleString("en-MY", {
    maximumFractionDigits: digits,
  });
}

function buildMonthlyEnergyData(records) {
  const monthlyTotals = {};

  records.forEach((record) => {
    const date = getDateValue(
      record.record_date || record.timestamp
    );

    if (!date) return;

    const monthKey = `${date.getFullYear()}-${String(
      date.getMonth() + 1
    ).padStart(2, "0")}`;

    monthlyTotals[monthKey] =
      (monthlyTotals[monthKey] || 0) +
      Number(record.electricity_consumption_kwh || 0);
  });

  return Object.entries(monthlyTotals)
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-8)
    .map(([key, energy]) => {
      const [year, month] = key.split("-");

      const date = new Date(
        Number(year),
        Number(month) - 1
      );

      return {
        month: date.toLocaleDateString("en-MY", {
          month: "short",
          year: "2-digit",
        }),
        energy,
      };
    });
}

// Exclude the identified abnormal reading
// from Analyst Dashboard overview calculations only.
function isExcludedAnalystDashboardRecord(record) {
  const facilityId = getRecordFacilityId(record);

  const consumption = Number(
    record.electricity_consumption_kwh
  );

  return (
    facilityId === "F001" &&
    consumption === 912446
  );
}

function AnalystStatCard({ icon: Icon, label, value, description }) {
  return (
    <article className="analyst-stat-card">
      <div className="analyst-stat-icon">
        <Icon size={21} />
      </div>

      <div className="analyst-stat-value">{value}</div>

      <div className="analyst-stat-label">{label}</div>

      <div className="analyst-stat-description">
        {description}
      </div>
    </article>
  );
}

function AnalystPageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="analyst-page-heading">
      <div>
        <span className="analyst-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>

      {action && (
        <div className="analyst-heading-action">
          {action}
        </div>
      )}
    </div>
  );
}


function AnalystPanel({ title, subtitle, children }) {
  return (
    <section className="analyst-panel">
      <div className="analyst-panel-heading">
        <div>
          <h3>{title}</h3>
          {subtitle && <p>{subtitle}</p>}
        </div>
      </div>

      {children}
    </section>
  );
}

// -------------------------------------
// MAIN DASHBOARD
// -------------------------------------

export default function AnalystDashboard({ user, onLogout, onSavePhoto }) {
  const [activePage, setActivePage] = useState("Overview");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [simulationReduction, setSimulationReduction] = useState(10);
  const [showSimulationSummary, setShowSimulationSummary] = useState(false);
  const [simulationFacilityId, setSimulationFacilityId] =
    useState("");
  const [simulationMonth, setSimulationMonth] =
    useState("");

  const [ocrItems, setOcrItems] = useState(INITIAL_OCR_ITEMS);
  const [searchTerm, setSearchTerm] = useState("");
  const [notice, setNotice] = useState("");

  // Energy Predictions state
  const [predictions, setPredictions] = useState([]);
  const [predictionsLoading, setPredictionsLoading] = useState(true);
  const [predictionsError, setPredictionsError] = useState("");
  const [predictionFacilityFilter, setPredictionFacilityFilter] =
  useState("all");
  const [predictionPage, setPredictionPage] = useState(1);

// Energy Predictions - Facility Filter States
  // PCA Analysis state
const [pcaData, setPcaData] = useState(null);
const [pcaLoading, setPcaLoading] = useState(false);
const [pcaError, setPcaError] = useState("");
const [pcaLoaded, setPcaLoaded] = useState(false);

  const [overviewData, setOverviewData] = useState({
    facilities: [],
    energyRecords: [],
    costRecords: [],
    statistics: [],
  });
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState("");
  const [topsisData, setTopsisData] = useState(null);
  const [topsisLoading, setTopsisLoading] = useState(true);
  const [topsisError, setTopsisError] = useState("");
  const [topsisVoltageScenario, setTopsisVoltageScenario] =
  useState("Low Voltage");
  const [epiData, setEpiData] = useState(null);
  const [epiLoading, setEpiLoading] = useState(true);
  const [epiError, setEpiError] = useState("");


  useEffect(() => {
    let isMounted = true;

    async function loadOverviewData() {
      try {
        setOverviewLoading(true);
        setOverviewError("");

        // Analysts can view every active facility.
        const facilities = await getAllFacilities();

        // Load records for all active facilities concurrently.
        const results = await Promise.all(
          facilities.map(async (facility) => {
            const [energy, costs, statistics] = await Promise.all([
              getEnergyRecords(facility.facilityId),
              getCostRecords(facility.facilityId),
              getConsumptionStatistics(facility.facilityId),
            ]);

            // Preserve the facility ID from the query itself. Some Firestore
            // energy/cost documents do not store facility_id in each document.
            // This lets the Simulation month filter reliably scope records.
            return {
              energy: energy.map((record) => ({
                ...record,
                facility_id:
                  record.facility_id ??
                  record.facilityId ??
                  facility.facilityId,
              })),
              costs: costs.map((record) => ({
                ...record,
                facility_id:
                  record.facility_id ??
                  record.facilityId ??
                  facility.facilityId,
              })),
              statistics,
            };
          })
        );

        if (!isMounted) return;

        setOverviewData({
          facilities,
          energyRecords: results.flatMap((result) => result.energy),
          costRecords: results.flatMap((result) => result.costs),
          statistics: results.flatMap((result) => result.statistics),
        });
      } catch (error) {
        console.error("Analyst Overview loading error:", error);

        if (isMounted) {
          setOverviewError(
            error?.message || "Unable to load dashboard data."
          );
        }
      } finally {
        if (isMounted) setOverviewLoading(false);
      }
    }

    loadOverviewData();

    return () => {
      isMounted = false;
    };
  }, [user?.uid, user?.role]);

useEffect(() => {
  let isMounted = true;

  async function loadTOPSISData() {
    if (overviewLoading) {
      setTopsisLoading(true);
      return;
    }

    if (overviewError) {
      setTopsisError(overviewError);
      setTopsisLoading(false);
      return;
    }

    if (!overviewData.facilities.length) {
      setTopsisData(null);
      setTopsisError("");
      setTopsisLoading(false);
      return;
    }


try {
  setTopsisLoading(true);
  setTopsisError("");

  // Load General tariff records
  const generalTariffRecords =
    await getGeneralTariffRecords(
      overviewData.facilities
    );

  // Calculate TOPSIS results
  const result = calculateTOPSIS({
    facilities: overviewData.facilities,
    energyRecords: overviewData.energyRecords,
    tariffRecords: generalTariffRecords,
    voltageScenario: topsisVoltageScenario,
  });


// Inspect F006 original Firebase energy records
const f006EnergyRecords = overviewData.energyRecords.filter(
  (record) => getRecordFacilityId(record) === "F006"
);

console.log("========== F006 DATA INSPECTION ==========");

console.log(
  "F006 ENERGY RECORD COUNT:",
  f006EnergyRecords.length
);

// Display actual Firebase field names
console.log(
  "F006 FIELD NAMES:",
  f006EnergyRecords[0]
    ? Object.keys(f006EnergyRecords[0])
    : "No records found"
);

// Display the complete original document
console.log("F006 SAMPLE RAW DOCUMENT:");

console.dir(
  f006EnergyRecords[0] ?? null,
  { depth: null }
);

// Display the first 10 energy records
console.log("F006 ENERGY RECORDS:");

console.table(
  f006EnergyRecords.slice(0, 10).map((record, index) => ({
    Index: index,
    RecordDate:
      record.record_date ??
      record.recordDate ??
      record.timestamp ??
      "",
    EnergyKWh: record.electricity_consumption_kwh ?? null,
    EstimatedPeakKW: record.estimated_peak_kw ?? null,
    PeakDemandKW: record.peak_demand_kw ?? null,
  }))
);

console.log("==========================================");


  // Display all facility rankings

  // Display all facility rankings
  console.log("TOPSIS FACILITY RANKINGS:");

  console.table(
    result.rankings.map((item) => ({
      Facility: item.facilityId,
      Rank: item.rank,
      RCI: item.rci,
      PositiveDistance: item.positiveDistance,
      NegativeDistance: item.negativeDistance,
    }))
  );

  // Compare all eligible facilities
  console.log("ALL FACILITY DECISION MATRIX:");

  console.table(
    result.decisionMatrix.map((item) => ({
      Facility: item.facilityId,
      EUI: item.eui_kwh_m2_year,
      TariffCost: item.general_tariff_cost_rm_m2_year,
      PeakDemand: item.peak_demand_kw_m2,
    }))
  );

  // Display F006 TOPSIS details
  const f006 = result.rankings.find(
    (item) => item.facilityId === "F006"
  );

  console.log("F006 TOPSIS DETAILS:", f006);


// Inspect one complete original record to identify its fields
console.log("F006 SAMPLE RAW DOCUMENT:", f006EnergyRecords[0]);


  if (isMounted) {
    setTopsisData(result);
  }

} catch (error) {
  console.error("TOPSIS calculation error:", error);

  if (isMounted) {
    setTopsisError(
      error?.message || "Unable to calculate TOPSIS rankings."
    );
  }

} finally {
  if (isMounted) {
    setTopsisLoading(false);
  }
}
  }

  loadTOPSISData();

  return () => {
    isMounted = false;
  };
}, [
  overviewLoading,
  overviewError,
  overviewData.facilities,
  overviewData.energyRecords,
  topsisVoltageScenario,
]);


// LOAD EPI RESULTS FROM FIRESTORE
useEffect(() => {
  let isMounted = true;

  async function loadEPIData() {
    if (!user?.uid) {
      setEpiData(null);
      setEpiLoading(false);
      return;
    }

    try {
      setEpiLoading(true);
      setEpiError("");
    

      const result = await calculateEPI();

      console.log("EPI CALCULATION RESULTS:", result);

      if (isMounted) {
        setEpiData(result);
      }
    } catch (error) {
      console.error("EPI calculation error:", error);

      if (isMounted) {
        setEpiError(
          error?.message || "Unable to calculate EPI results."
        );
      }
    } finally {
      if (isMounted) {
        setEpiLoading(false);
      }
    }
  }

  loadEPIData();

  return () => {
    isMounted = false;
  };
}, [user?.uid]);

  // LOAD PREDICTIONS FROM FIRESTORE
  useEffect(() => {
    let isMounted = true;

    async function loadPredictions() {
      if (!user?.uid) {
        setPredictions([]);
        setPredictionsLoading(false);
        return;
      }

      try {
        setPredictionsLoading(true);
        setPredictionsError("");

       const data = await getAllPredictionPages({
  limit: 10,
});

console.log("========== PREDICTION DEBUG ==========");

console.log("Total prediction records:", data.length);

const facilityBreakdown = data.reduce((result, item) => {
  const facilityId = item.facility_id || "MISSING FACILITY ID";
  result[facilityId] = (result[facilityId] || 0) + 1;
  return result;
}, {});

console.table(
  Object.entries(facilityBreakdown).map(
    ([facilityId, count]) => ({
      facilityId,
      predictionRecords: count,
    })
  )
);

console.log("Sample prediction documents:", data.slice(0, 5));

console.log("======================================");


        // Normalise common facility ID field names so filtering is consistent.
        const normalisedPredictions = (Array.isArray(data) ? data : []).map(
          (record) => ({
            ...record,
            facility_id: getPredictionFacilityId(record),
          })
        );

        // Sort newest prediction dates first without mutating React state.
        const sortedPredictions = [...normalisedPredictions].sort((a, b) => {
          const dateA = getDateValue(a.prediction_date)?.getTime() ?? 0;
          const dateB = getDateValue(b.prediction_date)?.getTime() ?? 0;
          return dateB - dateA;
        });

        const returnedFacilityIds = [
          ...new Set(
            sortedPredictions
              .map((record) => record.facility_id)
              .filter(Boolean)
          ),
        ].sort();

        console.log("Prediction records loaded from Firestore:", {
          totalRecords: sortedPredictions.length,
          facilityIds: returnedFacilityIds,
          recordsByFacility: sortedPredictions.reduce((counts, record) => {
            const facilityId = record.facility_id || "MISSING FACILITY ID";
            counts[facilityId] = (counts[facilityId] || 0) + 1;
            return counts;
          }, {}),
        });

        if (isMounted) {
          setPredictions(sortedPredictions);
        }
      } catch (error) {
        console.error("Prediction loading error:", error);

        if (isMounted) {
          setPredictionsError(
            error?.message ||
              "Unable to load prediction records from Firestore."
          );
        }
      } finally {
        if (isMounted) {
          setPredictionsLoading(false);
        }
      }
    }

    loadPredictions();

    return () => {
      isMounted = false;
    };
  }, [user?.uid]);

// -------------------------------------
// LOAD PCA ONLY WHEN PAGE IS OPENED
// -------------------------------------

useEffect(() => {
  let isMounted = true;

  async function loadPCAData() {

    // Load PCA only when the analyst opens this page.
    if (activePage !== "PCA Analysis") {
      return;
    }

    if (!user?.uid) {
      setPcaLoading(false);
      return;
    }

    // Avoid retrieving PCA repeatedly.
    if (pcaLoaded) {
      return;
    }

    try {
      setPcaLoading(true);
      setPcaError("");

      console.log("PCA: Starting data retrieval...");

      const result = await getPCAResults();

      if (isMounted) {
        setPcaData(result);
        setPcaLoaded(true);

        console.log("PCA: Results loaded successfully.");
      }

    } catch (error) {
      console.error("PCA loading error:", error);

      if (isMounted) {
        setPcaError(
          error?.message ||
          "Unable to calculate PCA results."
        );
      }

    } finally {
      if (isMounted) {
        setPcaLoading(false);
      }
    }
  }

  loadPCAData();

  return () => {
    isMounted = false;
  };

}, [activePage, user?.uid, pcaLoaded]);

  const dashboardEnergyRecords = useMemo(
  () =>
    overviewData.energyRecords.filter(
      (record) =>
        !isExcludedAnalystDashboardRecord(record)
    ),
  [overviewData.energyRecords]
);

const totalEnergy = useMemo(
  () =>
    dashboardEnergyRecords.reduce(
      (total, record) =>
        total +
        Number(record.electricity_consumption_kwh || 0),
      0
    ),
  [dashboardEnergyRecords]
);

  const totalCost = useMemo(
    () =>
      overviewData.costRecords.reduce(
        (total, record) => total + Number(record.electricity_cost || 0),
        0
      ),
    [overviewData.costRecords]
  );

  const euiSummary = useMemo(() => {
  const values = overviewData.facilities
    .map((facility) =>
      Number(facility.eui_kwh_m2_year)
    )
    .filter(
      (value) =>
        Number.isFinite(value) && value > 0
    );

  return {
    average: values.length
      ? values.reduce((sum, value) => sum + value, 0) /
        values.length
      : null,
    count: values.length,
  };
}, [overviewData.facilities]);

  const monthlyEnergyData = useMemo(
  () => buildMonthlyEnergyData(dashboardEnergyRecords),
  [dashboardEnergyRecords]
);


// -------------------------------------
// SIMULATION DATA
// -------------------------------------

const simulationMonths = useMemo(() => {
  if (!simulationFacilityId) return [];

  const selectedFacilityId = String(simulationFacilityId).trim();
  const months = new Set();

  // The available reporting months come from monthly report documents
  // in cost_data (which contain `month` / monthly report fields), not
  // from the hourly energy_data timestamps.
  overviewData.costRecords.forEach((record) => {
    if (getRecordFacilityId(record) !== selectedFacilityId) return;

    const month = getRecordMonth(record);
    if (!month) return;

    // Accept only records that represent a monthly report.
    const hasMonthlyReportData =
      record.month !== undefined ||
      record.reporting_month !== undefined ||
      record.reportingMonth !== undefined ||
      record.monthly_energy_kwh !== undefined ||
      record.monthlyEnergyKwh !== undefined ||
      record.total_electricity_cost_rm !== undefined ||
      record.totalElectricityCostRm !== undefined ||
      record.sourceFile?.toLowerCase?.().includes("monthly");

    if (hasMonthlyReportData) {
      months.add(month);
    }
  });

  return [...months].sort().reverse();
}, [overviewData.costRecords, simulationFacilityId]);

// Choose defaults when Firebase data becomes available.
useEffect(() => {
  if (!simulationFacilityId && overviewData.facilities.length) {
    setSimulationFacilityId(
      String(overviewData.facilities[0].facilityId)
    );
  }
}, [overviewData.facilities, simulationFacilityId]);

useEffect(() => {
  if (!simulationMonths.length) {
    if (simulationMonth) setSimulationMonth("");
    return;
  }

  if (!simulationMonths.includes(simulationMonth)) {
    setSimulationMonth(simulationMonths[0]);
  }
}, [simulationMonths, simulationMonth]);

const simulationResult = useMemo(() => {
  if (!simulationFacilityId || !simulationMonth) {
    return null;
  }

  return calculateEnergySimulation({
    energyRecords: overviewData.energyRecords,
    costRecords: overviewData.costRecords,
    facilityId: simulationFacilityId,
    selectedMonth: simulationMonth,
    reductionPercent: simulationReduction,
  });
}, [
  overviewData.energyRecords,
  overviewData.costRecords,
  simulationFacilityId,
  simulationMonth,
  simulationReduction,
]);

const simulationChartData = useMemo(() => {
  if (!simulationResult?.available) return [];

  return [
    {
      category: "Energy (kWh)",
      baseline: simulationResult.baselineKwh,
      projected: simulationResult.projectedKwh,
    },
    {
      category: "Cost (RM)",
      baseline: simulationResult.baselineCost,
      projected: simulationResult.projectedCost,
    },
  ];
}, [simulationResult]);


  const displayName =
    user?.displayName ||
    user?.name ||
    user?.email?.split("@")[0] ||
    "Analyst";

  const pendingOCR = ocrItems.filter(
    (item) => item.status === "Pending"
  ).length;

  const filteredOCR = useMemo(() => {
    return ocrItems.filter((item) => {
      const search = searchTerm.toLowerCase();

      return (
        item.document.toLowerCase().includes(search) ||
        item.facility.toLowerCase().includes(search)
      );
    });
  }, [ocrItems, searchTerm]);

  const estimatedSavings = (
    45000 * simulationReduction / 100
  ).toLocaleString("en-MY", {
    maximumFractionDigits: 2,
  });

  const handleNavigation = (page) => {
    setActivePage(page);
    setMobileMenuOpen(false);
    setIsProfileMenuOpen(false);
    setNotice("");
    setSearchTerm("");
  };

  const handleOCRStatus = (id, status) => {
    setOcrItems((current) =>
      current.map((item) =>
        item.id === id ? { ...item, status } : item
      )
    );

    setNotice(
      status === "Reviewed"
        ? "Document marked as reviewed."
        : "Document flagged for correction."
    );
  };

  // -------------------------------------
  // OVERVIEW
  // -------------------------------------

  const renderOverview = () => (
    <>
      <AnalystPageHeading
        eyebrow="ANALYST WORKSPACE"
        title={`Welcome, ${displayName}`}
        description="Monitor analytical performance and review facility energy insights."
        action={
          <span className="analyst-preview-badge">
            Live Firebase Data
          </span>
        }
      />

      {overviewLoading ? (
        <div className="analyst-info-banner">
          <Activity size={20} />
          <span>Loading dashboard data from Firebase...</span>
        </div>
      ) : overviewError ? (
        <div className="analyst-info-banner" role="alert">
          <Activity size={20} />
          <span>{overviewError}</span>
        </div>
      ) : (
        <div className="analyst-stats-grid">
          <AnalystStatCard
            icon={Building2}
            value={formatDashboardNumber(overviewData.facilities.length, 0)}
            label="Active Facilities"
            description="All active facilities"
          />

          <AnalystStatCard
            icon={Gauge}
            value={
              euiSummary.average === null
                ? "—"
                : formatDashboardNumber(euiSummary.average, 3)
            }
            label="Average EUI"
            description={`kWh/m²/year · ${euiSummary.count} facilities with EUI data`}
          />

          <AnalystStatCard
            icon={Zap}
            value={`${formatDashboardNumber(totalEnergy)} kWh`}
            label="Total Consumption"
            description="Combined electricity consumption"
          />

          <AnalystStatCard
            icon={TrendingUp}
            value={`RM ${formatDashboardNumber(totalCost)}`}
            label="Total Electricity Cost"
            description="Combined cost records"
          />
        </div>
      )}

      <div className="analyst-content-grid">
        <AnalystPanel
          title="Energy Consumption Trend"
          subtitle="Monthly electricity consumption from Firebase (kWh)"
        >
          {overviewLoading ? (
            <div className="analyst-empty">
              Loading energy consumption...
            </div>
          ) : overviewError ? (
  <div className="analyst-empty" role="alert">
    {overviewError.message || String(overviewError)}
  </div>
          ) : monthlyEnergyData.length === 0 ? (
            <div className="analyst-empty">
              No energy consumption records are available yet.
            </div>
          ) : (
            <div className="analyst-chart">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={monthlyEnergyData}>
                  <defs>
                    <linearGradient
                      id="energyGradient"
                      x1="0"
                      y1="0"
                      x2="0"
                      y2="1"
                    >
                      <stop
                        offset="0%"
                        stopColor="#3182ce"
                        stopOpacity={0.25}
                      />
                      <stop
                        offset="95%"
                        stopColor="#3182ce"
                        stopOpacity={0}
                      />
                    </linearGradient>
                  </defs>

                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip
                    formatter={(value) =>
                      `${formatDashboardNumber(value)} kWh`
                    }
                  />
                  <Area
                    type="monotone"
                    dataKey="energy"
                    name="Energy Consumption"
                    stroke="#3182ce"
                    fill="url(#energyGradient)"
                    strokeWidth={2}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          )}
        </AnalystPanel>

        <AnalystPanel
          title="Analytical Modules"
          subtitle="Access your analysis tools"
        >
          <div className="analyst-quick-links">
            {NAV_ITEMS.slice(1, 7).map((item) => {
              const Icon = item.icon;

              return (
                <button
                  type="button"
                  className="analyst-quick-link"
                  key={item.label}
                  onClick={() => handleNavigation(item.label)}
                >
                  <span className="analyst-quick-icon">
                    <Icon size={18} />
                  </span>

                  <span>{item.label}</span>

                  <ChevronRight size={17} />
                </button>
              );
            })}
          </div>
        </AnalystPanel>
      </div>


    </>
  );

  // -------------------------------------
  // PCA ANALYSIS
  // -------------------------------------


const renderPCA = () => (
  <div className="analyst-pca-page">

    <AnalystPageHeading
      eyebrow="DATA ANALYSIS"
      title="Principal Component Analysis"
      description="Discover hidden patterns, identify relationships and understand energy performance across facilities."
      action={
        <span className="pca-source-badge">
          <span className="pca-source-dot" />
          Firestore Data
        </span>
      }
    />

    {pcaLoading ? (
      <div className="analyst-info-banner">
        <Activity size={20} />
        <span>
          Loading actual Firestore data and calculating PCA...
        </span>
      </div>
    ) : pcaError ? (
      <div className="analyst-info-banner" role="alert">
        <Activity size={20} />
        <span>{pcaError}</span>
      </div>
    ) : pcaData ? (
      <>

        {/* KPI OVERVIEW */}
        <div className="analyst-stats-grid pca-stats-grid">

          <AnalystStatCard
            icon={BarChart3}
            value={String(pcaData.components.length).padStart(2, "0")}
            label="Components"
            description="Calculated principal components"
          />

          <AnalystStatCard
            icon={TrendingUp}
            value={`${pcaData.varianceExplained.toFixed(1)}%`}
            label="Variance Explained"
            description="Cumulative variance of first 3 components"
          />

          <AnalystStatCard
            icon={Building2}
            value={String(pcaData.facilityCount).padStart(2, "0")}
            label="Facilities"
            description="Facilities with energy records"
          />

          <AnalystStatCard
            icon={Activity}
            value={String(pcaData.variableCount).padStart(2, "0")}
            label="Variables"
            description="Numerical variables used"
          />

        </div>


        {/* INTERACTIVE PCA EXPLORER */}
        <PCAExplorer pcaData={pcaData} />


        {/* PCA ANALYTICAL DETAILS */}
        <div className="pca-details-grid">

          {/* EXPLAINED VARIANCE */}

<AnalystPanel
  title="Explained Variance by Component"
  subtitle="Individual and cumulative variance explained by each principal component"
>
  <div className="analyst-chart large pca-variance-chart">
    <ResponsiveContainer width="100%" height="100%">
      <ComposedChart
        data={pcaData.components}
        margin={{
          top: 35,
          right: 20,
          left: -10,
          bottom: 10,
        }}
      >
        <defs>
          <linearGradient
            id="pcaVarianceGradient"
            x1="0"
            y1="0"
            x2="0"
            y2="1"
          >
            <stop offset="0%" stopColor="#2563EB" />
            <stop offset="100%" stopColor="#60A5FA" />
          </linearGradient>
        </defs>

        <CartesianGrid
          stroke="#E8EEF5"
          strokeDasharray="4 4"
          vertical={false}
        />

        <XAxis
          dataKey="component"
          tick={{ fill: "#71849A", fontSize: 12 }}
          axisLine={false}
          tickLine={false}
        />

        <YAxis
          domain={[0, 110]}
          ticks={[0, 20, 40, 60, 80, 100]}
          tickFormatter={(value) => `${value}%`}
          tick={{ fill: "#8190A3", fontSize: 11 }}
          axisLine={false}
          tickLine={false}
        />

        <Tooltip
          formatter={(value, name) => [
            `${Number(value).toFixed(2)}%`,
            name,
          ]}
          labelFormatter={(label) => `Component ${label}`}
          contentStyle={{
            borderRadius: "10px",
            border: "1px solid #E3EBF3",
            boxShadow: "0 5px 18px rgba(20,45,75,0.10)",
            fontSize: "12px",
          }}
        />

        <Legend
          verticalAlign="bottom"
          height={35}
          iconType="circle"
          wrapperStyle={{
            fontSize: "11px",
            color: "#60758D",
          }}
        />

        {/* INDIVIDUAL VARIANCE */}
        <Bar
          dataKey="variance"
          name="Explained Variance"
          fill="url(#pcaVarianceGradient)"
          radius={[7, 7, 0, 0]}
          maxBarSize={58}
        >
          <LabelList
            dataKey="variance"
            position="top"
            formatter={(value) =>
              Number(value) < 10
                ? `${Number(value).toFixed(2)}%`
                : ""
            }
            style={{
              fill: "#52677D",
              fontSize: 10,
              fontWeight: 700,
            }}
          />
        </Bar>

        {/* CUMULATIVE VARIANCE */}
        <Line
          type="monotone"
          dataKey="cumulativeVariance"
          name="Cumulative Variance"
          stroke="#13A88A"
          strokeWidth={3}
          dot={{
            r: 5,
            fill: "#FFFFFF",
            stroke: "#13A88A",
            strokeWidth: 3,
          }}
          activeDot={{
            r: 7,
            fill: "#13A88A",
            stroke: "#FFFFFF",
            strokeWidth: 2,
          }}
        >
          <LabelList
            dataKey="cumulativeVariance"
            position="top"
            offset={12}
            formatter={(value) =>
              `${Number(value).toFixed(2)}%`
            }
            style={{
              fill: "#0E927A",
              fontSize: 10,
              fontWeight: 700,
            }}
          />
        </Line>

      </ComposedChart>
    </ResponsiveContainer>
  </div>
</AnalystPanel>

          {/* COMPONENT SUMMARY */}
          <AnalystPanel
            title="Component Summary"
            subtitle="Actual PCA calculation results"
          >
            <div className="analyst-table-wrap">
              <table className="analyst-table pca-detail-table">
                <thead>
                  <tr>
                    <th>Component</th>
                    <th>Eigenvalue</th>
                    <th>Explained Variance</th>
                    <th>Cumulative Variance</th>
                  </tr>
                </thead>

                <tbody>
                  {pcaData.components.map((item) => (
                    <tr key={item.component}>
                      <td>
                        <span className="pca-component-tag">
                          {item.component}
                        </span>
                      </td>

                      <td>{item.eigenvalue.toFixed(4)}</td>

                      <td>{item.variance.toFixed(2)}%</td>

                      <td>
                        <strong>
                          {item.cumulativeVariance.toFixed(2)}%
                        </strong>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AnalystPanel>


          {/* VARIABLE CONTRIBUTIONS */}
          <AnalystPanel
            title="Variable Contributions"
            subtitle="Contribution of each numerical variable to the principal components"
          >
            <div className="analyst-table-wrap">
              <table className="analyst-table pca-detail-table">
                <thead>
                  <tr>
                    <th>Variable</th>
                    <th>PC1 Loading</th>
                    <th>PC2 Loading</th>
                  </tr>
                </thead>

                <tbody>
                  {pcaData.loadings.map((item) => (
                    <tr key={item.key}>
                      <td>
                        <strong>{item.label}</strong>
                      </td>

                      <td>{item.pc1.toFixed(4)}</td>

                      <td>{item.pc2.toFixed(4)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AnalystPanel>


          {/* VARIABLES USED */}
          <AnalystPanel
            title="Variables Used in PCA"
            subtitle="Numerical features retrieved from Firestore"
          >
            <div className="analyst-table-wrap">
              <table className="analyst-table pca-detail-table">
                <thead>
                  <tr>
                    <th>No.</th>
                    <th>Variable</th>
                    <th>Firestore Field</th>
                  </tr>
                </thead>

                <tbody>
                  {pcaData.features.map((feature, index) => (
                    <tr key={feature.key}>
                      <td>
                        <span className="pca-index-tag">
                          {String(index + 1).padStart(2, "0")}
                        </span>
                      </td>

                      <td>
                        <strong>{feature.label}</strong>
                      </td>

                      <td>{feature.key}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AnalystPanel>

        </div>

      </>
    ) : (
      <div className="analyst-empty">
        No PCA data is currently available.
      </div>
    )}

  </div>
);

  // -------------------------------------
  // TOPSIS ANALYSIS
  // -------------------------------------

const getFacilityLabel = (facilityId) => {
  const rankings = topsisData?.rankings ?? [];

  const facility = rankings.find(
    (item) =>
      String(item.facilityId) === String(facilityId)
  );

  const name =
    facility?.facilityName ||
    facility?.name;

  return name
    ? `${name} (${facilityId})`
    : facilityId;
};

console.table(
  (topsisData?.rankings ?? []).map((item) => ({
    facilityId: item.facilityId,
    facilityName: item.facilityName,
    rci: item.rci,
    isZero: Number(item.rci) === 0,
    isMissing:
      item.rci === null ||
      item.rci === undefined ||
      item.rci === ""
  }))
);

  const renderTOPSIS = () => (
  <>
    <AnalystPageHeading
      eyebrow="MULTI-CRITERIA DECISION ANALYSIS"
      title="TOPSIS Analysis"
      description="Compare and rank facilities based on their energy performance."
    />

    {/* VOLTAGE SCENARIO SELECTION */}
    <section className="analyst-voltage-panel" aria-labelledby="topsis-voltage-heading">
      <div className="analyst-voltage-heading">
        <div>

          <h2 id="topsis-voltage-heading">Choose a voltage level</h2>
          <p>Select a scenario to recalculate the facility rankings.</p>
        </div>
        <span className="analyst-voltage-context">Scenario comparison</span>
      </div>

      <div className="analyst-voltage-options" role="group" aria-label="General tariff voltage scenario">
        {[
          {
            value: "Low Voltage",
            shortLabel: "Low Voltage",
            description: "Compare facilities using the low-voltage tariff scenario.",
            icon: Zap,
          },
          {
            value: "Medium Voltage",
            shortLabel: "Medium Voltage",
            description: "Compare facilities using the medium-voltage tariff scenario.",
            icon: Activity,
          },
          {
            value: "High Voltage",
            shortLabel: "High Voltage",
            description: "Compare facilities using the high-voltage tariff scenario.",
            icon: Gauge,
          },
        ].map((scenario) => {
          const Icon = scenario.icon;
          const isSelected = topsisVoltageScenario === scenario.value;

          return (
            <button
              key={scenario.value}
              type="button"
              className={`analyst-voltage-option ${isSelected ? "selected" : ""}`}
              onClick={() => setTopsisVoltageScenario(scenario.value)}
              aria-pressed={isSelected}
            >
              <span className="analyst-voltage-option-icon">
                <Icon size={22} />
              </span>
              <span className="analyst-voltage-option-copy">
                <strong>{scenario.shortLabel}</strong>
                <small>{scenario.description}</small>
              </span>
              <span className="analyst-voltage-option-check" aria-hidden="true">
                {isSelected && <CheckCircle2 size={20} />}
              </span>
            </button>
          );
        })}
      </div>
    </section>

    {topsisLoading ? (
      <div className="analyst-info-banner">
        <Activity size={20} />
        <span>Loading General tariff data and calculating facility rankings...</span>
      </div>
    ) : topsisError ? (
      <div className="analyst-info-banner" role="alert">
        <Activity size={20} />
        <span>{topsisError}</span>
      </div>
    ) : !topsisData?.rankings?.length ? (
      <>
        <div className="analyst-info-banner" role="status">
          <ShieldCheck size={20} />
          <span>
            {topsisData?.message ||
              "No facilities currently have enough matching data for TOPSIS."}
          </span>
        </div>

      </>
    ) : (
      <>

        <div className="analyst-stats-grid">
          <AnalystStatCard
            icon={Building2}
            value={String(topsisData.eligibleFacilityCount).padStart(2, "0")}
            label="Eligible Facilities"
            description="Facilities with complete TOPSIS inputs"
          />

          <AnalystStatCard
            icon={ShieldCheck}
            value={topsisData.bestFacility?.facilityName || "—"}
            label="Top Ranked Facility"
            description={topsisData.bestFacility?.facilityId || "Highest RCI"}
          />

          <AnalystStatCard
            icon={Gauge}
            value={Number(topsisData.averageRCI || 0).toFixed(3)}
            label="Average RCI"
            description="Mean relative closeness coefficient"
          />

          <AnalystStatCard
            icon={Activity}
            value={String(topsisData.criteriaCount).padStart(2, "0")}
            label="Evaluation Criteria"
            description="Entropy-weighted indicators"
          />
        </div>

        <div className="analyst-content-grid">
  <AnalystPanel
    title="Entropy Criteria Weights"
    subtitle="Objective weights shown as a donut chart."
  >
    <div className="analyst-chart">
      <ResponsiveContainer width="100%" height="100%">

<PieChart>
  <Pie
    data={topsisData.weights}
    dataKey="weightPercent"
    nameKey="label"
    cx="50%"
    cy="45%"
    innerRadius={65}
    outerRadius={100}
    paddingAngle={3}
    stroke="none"
  >
    <Cell fill="#032654" />
    <Cell fill="#0041ce" />
    <Cell fill="#3b9cf1" />
  </Pie>

  <Tooltip
  formatter={(value) => {
    const score = Number(value);
    return Number.isFinite(score) ? score.toFixed(4) : "No score";
  }}
  labelFormatter={getFacilityLabel}
/>

  <Legend
    verticalAlign="bottom"
    height={36}
  />
</PieChart>

      </ResponsiveContainer>
    </div>
  </AnalystPanel>

  <AnalystPanel
    title="Entropy Criteria Weights"
    subtitle="Detailed weight breakdown for each evaluation criterion."
  >
    <div className="analyst-table-wrap">
      <table className="analyst-table">
        <thead>
          <tr>
            <th>Criterion</th>
            <th>Direction</th>
            <th>Weight</th>
          </tr>
        </thead>
        <tbody>
          {topsisData.weights.map((item) => (
            <tr key={item.key}>
              <td>{item.label}</td>
              <td>Lower is better</td>
              <td>{item.weightPercent.toFixed(2)}%</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </AnalystPanel>
</div>

<AnalystPanel
  title="TOPSIS RCI Comparison"
  subtitle="Relative closeness coefficient (0 to 1)."
>
  <div className="analyst-chart large">
    <ResponsiveContainer width="100%" height="100%">
      <BarChart
        data={topsisData.rankings}
        layout="vertical"
        margin={{ left: 15, right: 25 }}
      >
        <defs>
          <linearGradient
            id="rciBarGradient"
            x1="0"
            y1="0"
            x2="1"
            y2="0"
          >
            <stop offset="0%" stopColor="#032654" />
            <stop offset="100%" stopColor="#3b9cf1" />
          </linearGradient>
        </defs>

        <CartesianGrid
          strokeDasharray="3 3"
          horizontal={false}
        />

        <XAxis
          type="number"
          domain={[0, 1]}
        />

        <YAxis
          type="category"
          dataKey="facilityId"
          width={180}
          tickFormatter={getFacilityLabel}
          interval={0}
          tick={{ fontSize: 12 }}
        />

        <Tooltip
          formatter={(value) => Number(value).toFixed(4)}
          labelFormatter={getFacilityLabel}
        />

        <Bar
          dataKey="rci"
          name="TOPSIS RCI"
          fill="url(#rciBarGradient)"
          radius={[0, 6, 6, 0]}
        />

      </BarChart>
    </ResponsiveContainer>
  </div>
</AnalystPanel>

        <div className="analyst-info-banner">
          <Activity size={20} />
          <span>
            Peak demand uses estimated_peak_kw from General tariff records when
            available. Otherwise, the maximum hourly energy reading is used as
            a kW proxy because the imported readings represent one-hour intervals.
          </span>
        </div>
      </>
    )}
  </>
);


  // -------------------------------------
  // EPI RESULTS
  // -------------------------------------

  const renderEPI = () => {
    const epiResults = epiData?.results || [];
    const excludedFacilities = epiData?.excluded || [];

    const averageEpiScore = epiResults.length
      ? epiResults.reduce(
          (total, item) => total + Number(item.epiScore || 0),
          0
        ) / epiResults.length
      : null;

    const highestEpi = epiResults.length ? epiResults[0] : null;

    const reportingPeriod =
      epiData?.period?.start && epiData?.period?.end
        ? `${epiData.period.start} to ${epiData.period.end}`
        : "Not available";
    const sortedRatingGuide = [...(epiData?.ratingGuide || [])]
  .sort((a, b) => b.minimum - a.minimum);

    return (
      <>
        <AnalystPageHeading
          eyebrow="ENERGY PERFORMANCE"
          title="Energy Performance Index"
          description="Compare each facility's annual energy performance against its building-type benchmark."
        />

        {epiLoading ? (
          <div className="analyst-info-banner">
            <Activity size={20} />
            <span>Loading facility and energy records, then calculating EPI...</span>
          </div>
        ) : epiError ? (
          <div className="analyst-info-banner" role="alert">
            <Activity size={20} />
            <span>{epiError}</span>
          </div>
        ) : (
          <>

            <div className="analyst-stats-grid">
              
              <AnalystStatCard
                icon={Gauge}
                value={
                  averageEpiScore === null
                    ? "—"
                    : formatDashboardNumber(averageEpiScore, 2)
                }
                label="Average EPI Score"
                description="Average across eligible facilities"
              />

              <AnalystStatCard
                icon={Building2}
                value={String(epiResults.length).padStart(2, "0")}
                label="Facilities Assessed"
                description="Facilities with complete 12-month data"
              />

              <AnalystStatCard
                icon={TrendingUp}
                value={
                  highestEpi
                    ? formatDashboardNumber(highestEpi.epiScore, 2)
                    : "—"
                }
                label="Highest EPI Score"
                description={highestEpi?.facilityName || "No eligible facility"}
              />

              <AnalystStatCard
                icon={CalendarDays}
                value={String(excludedFacilities.length).padStart(2, "0")}
                label="Facilities Excluded"
                description="Missing or incomplete required data"
              />
            </div>

            {epiResults.length === 0 ? (
              <AnalystPanel
                title="No EPI Results Available"
                subtitle="Facilities need valid floor area and 12 consecutive months of energy records."
              >
                <div className="analyst-empty">
                  No facilities currently meet the EPI calculation requirements.
                  Check the exclusion reasons below.
                </div>
              </AnalystPanel>
            ) : (
              <>

              <AnalystPanel
  title="EPI Rating Classification"
  subtitle="EPI score ranges used to evaluate facility energy performance."
>
  <div className="analyst-table-wrap">
    <table className="analyst-table">
      <thead>
        <tr>
          <th>Rating</th>
          <th>EPI Score Range</th>
          <th>Description</th>
        </tr>
      </thead>

      <tbody>
        {sortedRatingGuide.map((item, index) => {
          const upperLimit = sortedRatingGuide[index - 1]?.minimum;

          const range = upperLimit === undefined
            ? `≥ ${item.minimum}`
            : `${item.minimum} to < ${upperLimit}`;

          return (
            <tr key={item.rating}>
              <td>
                <RatingBadge rating={item.rating} />
              </td>
              <td>
                <strong>{range}</strong>
              </td>
              <td>{item.description}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  </div>
</AnalystPanel>
                <AnalystPanel
                  title="Facility EPI Score Comparison"
                  subtitle="Higher scores indicate better performance relative to the selected building benchmark."
                >
                  <div className="analyst-chart large">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart
                        data={epiResults}
                        layout="vertical"
                        margin={{ left: 20, right: 25 }}
                      >
                        <CartesianGrid
                          strokeDasharray="3 3"
                          horizontal={false}
                        />
                        <XAxis
                          type="number"
                          domain={[0, "dataMax"]}
                          tickFormatter={(value) => Number(value).toFixed(0)}
                        />
                        <YAxis
                          type="category"
                          dataKey="facilityName"
                          width={155}
                        />
                        <Tooltip
                          formatter={(value) =>
                            `${Number(value).toFixed(2)} EPI`
                          }
                        />
                        <defs>
  <linearGradient
    id="epiBarGradient"
    x1="0"
    y1="0"
    x2="1"
    y2="0"
  >
    <stop offset="0%" stopColor="#032654" />
    <stop offset="100%" stopColor="#3B9CF1" />
  </linearGradient>
</defs>
                        <Bar
  dataKey="epiScore"
  name="EPI Score"
  fill="url(#epiBarGradient)"
  radius={[0, 6, 6, 0]}
/>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </AnalystPanel>

                <AnalystPanel
                  title="EPI Facility Results"
                  subtitle={`Calculated using ${epiData?.benchmarkSource || "the configured building benchmarks"}.`}
                >
                  <div className="analyst-table-wrap">
                    <table className="analyst-table">
                      <thead>
                        <tr>
                          <th>Rank</th>
                          <th>Facility</th>
                          <th>Building Type</th>
                          <th>Floor Area (m²)</th>
                          <th>Annual Energy (kWh)</th>
                          <th>Normalised EUI</th>
                          <th>Benchmark EUI</th>
                          <th>EPI Score</th>
                          <th>Rating</th>
                        </tr>
                      </thead>
                      <tbody>
                        {epiResults.map((item) => (
                          <tr key={item.facilityId}>
                            <td>{item.rank}</td>
                            <td>{item.facilityName}</td>
                            <td>{item.benchmarkCategory || item.facilityType || "—"}</td>
                            <td>{formatDashboardNumber(item.floorArea, 2)}</td>
                            <td>{formatDashboardNumber(item.annualConsumption, 2)}</td>
                            <td>{formatDashboardNumber(item.normalisedEUI, 2)}</td>
                            <td>{formatDashboardNumber(item.benchmarkEUI, 2)}</td>
                            <td>{formatDashboardNumber(item.epiScore, 2)}</td>
                            <td>
                              <RatingBadge rating={item.rating} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </AnalystPanel>
              </>
            )}


          </>
        )}
      </>
    );
  };

  // -------------------------------------
  // ENERGY PREDICTIONS
  // -------------------------------------

const renderPredictions = () => {
  const selectedFacilityId = String(
    predictionFacilityFilter || "all"
  ).trim();

  // FILTER RECORDS
  const filteredPredictions =
    selectedFacilityId === "all"
      ? predictions
      : predictions.filter(
          (item) =>
            getPredictionFacilityId(item) === selectedFacilityId
        );

  // EVALUATED RECORDS
  const evaluatedPredictions = filteredPredictions.filter(
    (record) => {
      const actual = Number(record.actual_energy_kwh);
      const predicted = Number(record.predicted_energy_kwh);

      return (
        record.actual_energy_kwh !== null &&
        record.actual_energy_kwh !== undefined &&
        record.actual_energy_kwh !== "" &&
        Number.isFinite(actual) &&
        actual >= 0 &&
        Number.isFinite(predicted) &&
        predicted >= 0 &&
        getDateValue(record.prediction_date) !== null
      );
    }
  );

  // PERFORMANCE METRICS
  const absoluteErrors = evaluatedPredictions.map((record) =>
    Math.abs(
      Number(record.actual_energy_kwh) -
      Number(record.predicted_energy_kwh)
    )
  );

  const mae = absoluteErrors.length
    ? absoluteErrors.reduce((sum, value) => sum + value, 0) /
      absoluteErrors.length
    : null;

  const rmse = absoluteErrors.length
    ? Math.sqrt(
        absoluteErrors.reduce(
          (sum, value) => sum + value ** 2,
          0
        ) / absoluteErrors.length
      )
    : null;

  const mapeRecords = evaluatedPredictions.filter(
    (record) => Number(record.actual_energy_kwh) > 0
  );

  const mape = mapeRecords.length
    ? mapeRecords.reduce((sum, record) => {
        const actual = Number(record.actual_energy_kwh);
        const predicted = Number(record.predicted_energy_kwh);

        return (
          sum +
          (Math.abs(actual - predicted) / actual) * 100
        );
      }, 0) / mapeRecords.length
    : null;

  // MONTHLY ACTUAL VS PREDICTED DATA
  const monthlyMap = {};

  evaluatedPredictions.forEach((record) => {
    const date = getDateValue(record.prediction_date);

    if (!date) return;

    const monthKey = `${date.getFullYear()}-${String(
      date.getMonth() + 1
    ).padStart(2, "0")}`;

    if (!monthlyMap[monthKey]) {
      monthlyMap[monthKey] = {
        month: date.toLocaleDateString("en-MY", {
          month: "short",
          year: "numeric",
        }),
        actual: 0,
        predicted: 0,
        absoluteError: 0,
        count: 0,
      };
    }

    const actual = Number(record.actual_energy_kwh);
    const predicted = Number(record.predicted_energy_kwh);

    monthlyMap[monthKey].actual += actual;
    monthlyMap[monthKey].predicted += predicted;
    monthlyMap[monthKey].absoluteError +=
      Math.abs(actual - predicted);
    monthlyMap[monthKey].count += 1;
  });

  const monthlyChartData = Object.entries(monthlyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, value]) => value);

  // MONTHLY ERROR DATA
  const monthlyErrorData = monthlyChartData.map((item) => ({
    month: item.month,
    averageError:
      item.count > 0
        ? item.absoluteError / item.count
        : 0,
    records: item.count,
  }));

  // FACILITY PERFORMANCE
  const facilityMap = {};

  evaluatedPredictions.forEach((record) => {
    const id = getPredictionFacilityId(record);

    if (!id) return;

    if (!facilityMap[id]) {
      facilityMap[id] = {
        facilityId: id,
        actualTotal: 0,
        predictedTotal: 0,
        absoluteErrorTotal: 0,
        squaredErrorTotal: 0,
        mapeTotal: 0,
        mapeCount: 0,
        count: 0,
      };
    }

    const item = facilityMap[id];
    const actual = Number(record.actual_energy_kwh);
    const predicted = Number(record.predicted_energy_kwh);
    const error = Math.abs(actual - predicted);

    item.actualTotal += actual;
    item.predictedTotal += predicted;
    item.absoluteErrorTotal += error;
    item.squaredErrorTotal += error ** 2;
    item.count += 1;

    if (actual > 0) {
      item.mapeTotal += (error / actual) * 100;
      item.mapeCount += 1;
    }
  });

  const facilityPerformance = Object.values(facilityMap)
    .map((item) => ({
      ...item,
      mae: item.absoluteErrorTotal / item.count,
      rmse: Math.sqrt(
        item.squaredErrorTotal / item.count
      ),
      mape:
        item.mapeCount > 0
          ? item.mapeTotal / item.mapeCount
          : null,
    }))
    .sort((a, b) =>
      a.facilityId.localeCompare(b.facilityId)
    );

  // EVALUATION STATUS
  const statusChartData = [
    {
      name: "Evaluated",
      value: evaluatedPredictions.length,
    },
    {
      name: "Awaiting Evaluation",
      value:
        filteredPredictions.length -
        evaluatedPredictions.length,
    },
  ];

  // LATEST TARGET MONTH
  const latestTargetDate = filteredPredictions
    .map((record) => getDateValue(record.prediction_date))
    .filter(Boolean)
    .sort((a, b) => b.getTime() - a.getTime())[0];

  // PAGINATION
  const totalPredictionPages = Math.max(
    1,
    Math.ceil(
      filteredPredictions.length / PREDICTION_PAGE_SIZE
    )
  );

  const currentPredictionPage = Math.min(
    predictionPage,
    totalPredictionPages
  );

  const startPredictionIndex =
    (currentPredictionPage - 1) * PREDICTION_PAGE_SIZE;

  const pagePredictions = filteredPredictions.slice(
    startPredictionIndex,
    startPredictionIndex + PREDICTION_PAGE_SIZE
  );

  return (
    <div className="analyst-predictions-page">

      <AnalystPageHeading
        eyebrow="ENERGY FORECASTING"
        title="Energy Predictions"
        description="Monitor forecasting accuracy, compare actual energy consumption and analyse prediction performance across facilities."
      />

      {/* FILTER TOOLBAR */}

      <section className="prediction-filter-bar">

        <div className="prediction-filter-copy">
          <span>ANALYTICAL FILTER</span>
          <h2>Forecast Performance</h2>
          <p>
            Select a facility to explore its prediction results.
          </p>
        </div>

        <div className="prediction-filter-control">

          <label htmlFor="prediction-facility">
            <Building2 size={16} />
            Select Facility
          </label>

          <select
            id="prediction-facility"
            value={predictionFacilityFilter}
            onChange={(event) => {
              setPredictionFacilityFilter(event.target.value);
              setPredictionPage(1);
            }}
            disabled={overviewLoading}
          >
            <option value="all">All Facilities</option>

            {overviewData.facilities.map((facility) => (
              <option
                key={facility.facilityId}
                value={facility.facilityId}
              >
                {facility.facilityName} ({facility.facilityId})
              </option>
            ))}
          </select>

        </div>

        <div className="prediction-record-count">
          <span>RECORDS</span>
          <strong>
            {formatDashboardNumber(filteredPredictions.length, 0)}
          </strong>
        </div>

      </section>

      {/* LOADING */}

      {predictionsLoading ? (

        <AnalystPanel title="Loading Predictions">
          <div className="analyst-empty">
            Retrieving prediction records from Firebase...
          </div>
        </AnalystPanel>

      ) : predictionsError ? (

        <div className="analyst-info-banner" role="alert">
          <Activity size={20} />
          <span>{predictionsError}</span>
        </div>

      ) : filteredPredictions.length === 0 ? (

        <AnalystPanel
          title="No Prediction Records"
          subtitle="No prediction data is available for the selected facility."
        >
          <div className="analyst-empty">
            <TrendingUp size={32} />
            <p>
              Generate and save prediction records to Firestore
              before reviewing forecasting performance.
            </p>
          </div>
        </AnalystPanel>

      ) : (

        <>

          {/* KPI CARDS */}

          <div className="analyst-stats-grid">

            <AnalystStatCard
              icon={TrendingUp}
              value={formatDashboardNumber(
                filteredPredictions.length,
                0
              )}
              label="Total Predictions"
              description="Forecast records retrieved from Firebase"
            />

            <AnalystStatCard
              icon={CheckCircle2}
              value={formatDashboardNumber(
                evaluatedPredictions.length,
                0
              )}
              label="Evaluated Records"
              description="Records with valid actual and predicted values"
            />

            <AnalystStatCard
              icon={Activity}
              value={
                mae === null
                  ? "—"
                  : `${formatDashboardNumber(mae)} kWh`
              }
              label="Mean Absolute Error"
              description="Average absolute prediction error"
            />

            <AnalystStatCard
              icon={Gauge}
              value={
                mape === null
                  ? "—"
                  : `${formatDashboardNumber(mape)}%`
              }
              label="MAPE"
              description="Mean absolute percentage error"
            />

            <AnalystStatCard
              icon={BarChart3}
              value={
                rmse === null
                  ? "—"
                  : `${formatDashboardNumber(rmse)} kWh`
              }
              label="Root Mean Squared Error"
              description="Penalises larger forecasting errors"
            />

          </div>

          {/* REPORTING PERIOD */}

          <div className="prediction-context-strip">

            <div>
              <CalendarDays size={19} />
              <span>
                Latest prediction target:
                <strong>
                  {latestTargetDate
                    ? latestTargetDate.toLocaleDateString(
                        "en-MY",
                        {
                          month: "long",
                          year: "numeric",
                        }
                      )
                    : "Not available"}
                </strong>
              </span>
            </div>

            <div>
              <CheckCircle2 size={19} />
              <span>
                Evaluation coverage:
                <strong>
                  {evaluatedPredictions.length} of{" "}
                  {filteredPredictions.length} records
                </strong>
              </span>
            </div>

          </div>

          {/* ANALYTICAL CHARTS */}

          <div className="prediction-chart-grid">

            {/* CHART 1: ACTUAL VS PREDICTED */}

            <AnalystPanel
              title="Actual vs Predicted Consumption"
              subtitle="Monthly comparison of actual and forecast energy consumption (kWh)."
            >

              {monthlyChartData.length === 0 ? (

                <div className="prediction-empty">
                  Actual energy values are not available yet.
                </div>

              ) : (

                <div className="analyst-chart prediction-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <LineChart
                      data={monthlyChartData}
                      margin={{
                        top: 10,
                        right: 15,
                        left: 5,
                        bottom: 5,
                      }}
                    >

                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                      />

                      <XAxis dataKey="month" />
                      <YAxis />

                      <Tooltip
                        formatter={(value) =>
                          `${formatDashboardNumber(value)} kWh`
                        }
                      />

                      <Legend />

                      <Line
                        type="monotone"
                        dataKey="actual"
                        name="Actual Energy"
                        stroke="#2879b9"
                        strokeWidth={3}
                        dot={{ r: 4 }}
                        activeDot={{ r: 6 }}
                      />

                      <Line
                        type="monotone"
                        dataKey="predicted"
                        name="Predicted Energy"
                        stroke="#16a085"
                        strokeWidth={3}
                        strokeDasharray="6 4"
                        dot={{ r: 4 }}
                      />

                    </LineChart>
                  </ResponsiveContainer>
                </div>

              )}

            </AnalystPanel>

            {/* CHART 2: MONTHLY ERROR */}

            <AnalystPanel
              title="Monthly Forecast Error"
              subtitle="Average absolute prediction error for each target month (kWh)."
            >

              {monthlyErrorData.length === 0 ? (

                <div className="prediction-empty">
                  No evaluated records available for error analysis.
                </div>

              ) : (

                <div className="analyst-chart prediction-chart">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart
                      data={monthlyErrorData}
                      margin={{
                        top: 10,
                        right: 15,
                        left: 5,
                        bottom: 5,
                      }}
                    >

                      <defs>
                        <linearGradient
                          id="predictionErrorGradient"
                          x1="0"
                          y1="0"
                          x2="0"
                          y2="1"
                        >
                          <stop
                            offset="0%"
                            stopColor="#e58b48"
                            stopOpacity={0.35}
                          />
                          <stop
                            offset="95%"
                            stopColor="#e58b48"
                            stopOpacity={0.02}
                          />
                        </linearGradient>
                      </defs>

                      <CartesianGrid
                        strokeDasharray="3 3"
                        vertical={false}
                      />

                      <XAxis dataKey="month" />
                      <YAxis />

                      <Tooltip
                        formatter={(value) =>
                          `${formatDashboardNumber(value)} kWh`
                        }
                      />

                      <Area
                        type="monotone"
                        dataKey="averageError"
                        name="Average Absolute Error"
                        stroke="#e58b48"
                        strokeWidth={2.5}
                        fill="url(#predictionErrorGradient)"
                      />

                    </AreaChart>
                  </ResponsiveContainer>
                </div>

              )}

            </AnalystPanel>

            {/* CHART 3: FACILITY PERFORMANCE */}

            <AnalystPanel
              title="Forecast Error by Facility"
              subtitle="Compare mean absolute error across facilities. Lower values indicate smaller average errors."
            >

              {facilityPerformance.length === 0 ? (

                <div className="prediction-empty">
                  No facility performance data available.
                </div>

              ) : (


<div className="analyst-chart prediction-chart">
  <ResponsiveContainer width="100%" height="100%">
    <BarChart
      data={facilityPerformance}
      margin={{
        top: 15,
        right: 15,
        left: 10,
        bottom: 10,
      }}
    >
      <defs>
        <linearGradient
          id="facilityMaeGradient"
          x1="0"
          y1="0"
          x2="0"
          y2="1"
        >
          <stop offset="0%" stopColor="#032654" />
          <stop offset="100%" stopColor="#3b9cf1" />
        </linearGradient>
      </defs>

      <CartesianGrid
        strokeDasharray="3 3"
        vertical={false}
      />

      <XAxis
        dataKey="facilityId"
        type="category"
        interval={0}
        tick={{ fontSize: 10 }}
      />

      <YAxis
        type="number"
        tick={{ fontSize: 10 }}
      />

      <Tooltip
        formatter={(value) =>
          `${formatDashboardNumber(value)} kWh`
        }
        labelFormatter={(label) => `Facility: ${label}`}
      />

      <Bar
        dataKey="mae"
        name="Mean Absolute Error"
        fill="url(#facilityMaeGradient)"
        radius={[7, 7, 0, 0]}
        barSize={32}
      />
    </BarChart>
  </ResponsiveContainer>
</div>


              )}

            </AnalystPanel>

            {/* CHART 4: EVALUATION STATUS */}

            <AnalystPanel
              title="Prediction Evaluation Status"
              subtitle="Distribution of completed and pending forecast evaluations."
            >

              <div className="analyst-chart prediction-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>

                    <Pie
                      data={statusChartData}
                      dataKey="value"
                      nameKey="name"
                      cx="50%"
                      cy="45%"
                      innerRadius={65}
                      outerRadius={100}
                      paddingAngle={4}
                      stroke="none"
                    >

                      {statusChartData.map((item, index) => (
                        <Cell
                          key={item.name}
                          fill={
                            index === 0
                              ? "#159b83"
                              : "#e6a23c"
                          }
                        />
                      ))}

                    </Pie>

                    <Tooltip
                      formatter={(value) =>
                        `${formatDashboardNumber(value, 0)} records`
                      }
                    />

                    <Legend verticalAlign="bottom" />

                  </PieChart>
                </ResponsiveContainer>
              </div>

            </AnalystPanel>

          </div>

          {/* FACILITY PERFORMANCE TABLE */}

          <AnalystPanel
            title="Facility Performance Summary"
            subtitle="Detailed forecasting performance for each facility."
          >

            {facilityPerformance.length === 0 ? (

              <div className="prediction-empty">
                No evaluated facility records available.
              </div>

            ) : (

              <div className="analyst-table-wrap">
                <table className="analyst-table">

                  <thead>
                    <tr>
                      <th>Facility ID</th>
                      <th>Evaluated Records</th>
                      <th>Actual (kWh)</th>
                      <th>Predicted (kWh)</th>
                      <th>MAE (kWh)</th>
                      <th>RMSE (kWh)</th>
                      <th>MAPE (%)</th>
                    </tr>
                  </thead>

                  <tbody>
                    {facilityPerformance.map((item) => (

                      <tr key={item.facilityId}>

                        <td>
                          <strong>{item.facilityId}</strong>
                        </td>

                        <td>{item.count}</td>

                        <td>
                          {formatDashboardNumber(item.actualTotal)}
                        </td>

                        <td>
                          {formatDashboardNumber(item.predictedTotal)}
                        </td>

                        <td>
                          {formatDashboardNumber(item.mae)}
                        </td>

                        <td>
                          {formatDashboardNumber(item.rmse)}
                        </td>

                        <td>
                          {item.mape === null
                            ? "—"
                            : `${formatDashboardNumber(item.mape)}%`}
                        </td>

                      </tr>

                    ))}
                  </tbody>

                </table>
              </div>

            )}

          </AnalystPanel>

          {/* DETAILED PREDICTION RECORDS */}

          <AnalystPanel
            title="Prediction Records"
            subtitle="Inspect individual actual and predicted energy consumption records."
          >

            <div className="analyst-table-wrap">

              <table className="analyst-table">

                <thead>
                  <tr>
                    <th>Facility</th>
                    <th>Target Month</th>
                    <th>Actual (kWh)</th>
                    <th>Predicted (kWh)</th>
                    <th>Absolute Error (kWh)</th>
                    <th>Status</th>
                  </tr>
                </thead>

                <tbody>

                  {pagePredictions.map((record, index) => {

                    const actual = record.actual_energy_kwh;
                    const predicted = Number(
                      record.predicted_energy_kwh
                    );

                    const hasActual =
                      actual !== null &&
                      actual !== undefined &&
                      actual !== "" &&
                      Number.isFinite(Number(actual)) &&
                      Number(actual) >= 0;

                    const validPrediction =
                      Number.isFinite(predicted) &&
                      predicted >= 0;

                    const targetDate = getDateValue(
                      record.prediction_date
                    );

                    const isEvaluated =
                      hasActual &&
                      validPrediction &&
                      targetDate !== null;

                    const error =
                      hasActual && validPrediction
                        ? Math.abs(
                            Number(actual) - predicted
                          )
                        : null;

                    return (

                      <tr
                        key={
                          record.prediction_id ||
                          `${getPredictionFacilityId(record)}-${index}`
                        }
                      >

                        <td>
                          <strong>
                            {getPredictionFacilityId(record) || "—"}
                          </strong>
                        </td>

                        <td>
                          {targetDate
                            ? targetDate.toLocaleDateString(
                                "en-MY",
                                {
                                  month: "short",
                                  year: "numeric",
                                }
                              )
                            : "—"}
                        </td>

                        <td>
                          {hasActual
                            ? formatDashboardNumber(actual)
                            : "Pending"}
                        </td>

                        <td>
                          {validPrediction
                            ? formatDashboardNumber(predicted)
                            : "—"}
                        </td>

                        <td>
                          {error === null
                            ? "—"
                            : formatDashboardNumber(error)}
                        </td>

                        <td>
                          {isEvaluated ? (

                            <span className="analyst-status-badge reviewed">
                              Evaluated
                            </span>

                          ) : (

                            <span className="analyst-status-badge pending">
                              Awaiting Evaluation
                            </span>

                          )}
                        </td>

                      </tr>

                    );

                  })}

                </tbody>

              </table>

            </div>

            {/* PAGINATION */}

            <div className="analyst-pagination">

              <span className="analyst-pagination-info">

                Showing {startPredictionIndex + 1}–

                {Math.min(
                  startPredictionIndex + PREDICTION_PAGE_SIZE,
                  filteredPredictions.length
                )}

                {" "}of {filteredPredictions.length} records

              </span>

              <div className="analyst-pagination-controls">

                <button
                  type="button"
                  disabled={currentPredictionPage === 1}
                  onClick={() =>
                    setPredictionPage(currentPredictionPage - 1)
                  }
                >
                  Previous
                </button>

                <span>
                  Page {currentPredictionPage} of {totalPredictionPages}
                </span>

                <button
                  type="button"
                  disabled={
                    currentPredictionPage >= totalPredictionPages
                  }
                  onClick={() =>
                    setPredictionPage(currentPredictionPage + 1)
                  }
                >
                  Next
                </button>

              </div>

            </div>

          </AnalystPanel>

        </>

      )}

    </div>
  );
};


  // -------------------------------------
  // SIMULATION
  // -------------------------------------

const renderSimulation = () => {
  const result = simulationResult;

  const formatNumber = (value, digits = 2) =>
    Number(value || 0).toLocaleString("en-MY", {
      minimumFractionDigits: 2,
      maximumFractionDigits: digits,
    });

  const formatMonth = (month) => {
    if (!month) return "";
    const [year, monthNumber] = month.split("-");
    return new Date(
      Number(year),
      Number(monthNumber) - 1
    ).toLocaleDateString("en-MY", {
      month: "long",
      year: "numeric",
    });
  };

  return (
  <div className="analyst-simulation-page">
      <AnalystPageHeading
        eyebrow="SCENARIO ANALYSIS"
        title="Energy Simulation"
        description="Simulate energy consumption and cost savings for a facility based on a specified energy reduction target."
      />

      {overviewLoading ? (
        <AnalystPanel title="Loading Simulation Data">
          <p>Retrieving facility energy records...</p>
        </AnalystPanel>
      ) : overviewError ? (
        <AnalystPanel title="Unable to Load Simulation Data">
          <p>{overviewError}</p>
        </AnalystPanel>
      ) : (
        <>
          <AnalystPanel
            title="Scenario Configuration"
            subtitle="Choose a facility, reporting month and energy reduction target."
          >
          <div className="analyst-simulation-control">
          <div className="simulation-field">
            <label htmlFor="simulation-facility">
              <Building2 size={15} />
              Select Facility
            </label>

            <select
              id="simulation-facility"
              value={simulationFacilityId}
              onChange={(event) => {
                setSimulationFacilityId(event.target.value);
                setSimulationMonth("");
              }}
            >
              <option value="">Select a facility</option>

              {overviewData.facilities.map((facility) => (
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
          </div>

          <div className="simulation-field">
            <label htmlFor="simulation-month">
              <CalendarDays size={15} />
              Reporting Month
            </label>

            <select
              id="simulation-month"
              value={simulationMonth}
              onChange={(event) => {
                setSimulationMonth(event.target.value);
              }}
            >
              <option value="">
                {simulationMonths.length
                  ? "Select a reporting month"
                  : "No monthly reports available"}
              </option>

              {simulationMonths.map((month) => (
                <option key={month} value={month}>
                  {formatMonth(month)}
                </option>
              ))}
            </select>
          </div>


<div
  style={{
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-start",
    gap: "16px",
    marginBottom: "14px",
  }}
>
  <label
    htmlFor="simulation-reduction"
    style={{
      fontSize: "17px",
      fontWeight: 700,
      color: "#164B78",
    }}
  >
    Energy Reduction Target
  </label>

  <strong
    style={{
      fontSize: "25px",
      lineHeight: 1,
      color: "#164B78",
      fontWeight: 800,
    }}
  >
    {simulationReduction}%
  </strong>
</div>


              <input
                id="simulation-reduction"
                type="range"
                min="0"
                max="50"
                step="5"
                value={simulationReduction}
                onChange={(event) =>
                  setSimulationReduction(
                    Number(event.target.value)
                  )
                }
              />

              <div className="analyst-range-labels">
                <span>0%</span>
                <span>25%</span>
                <span>50%</span>
              </div>
            </div>
          </AnalystPanel>

          {result?.available ? (
            <>
              <div className="analyst-stats-grid">
                <AnalystStatCard
                  icon={Zap}
                  value={`${formatNumber(result.baselineKwh)} kWh`}
                  label="Baseline Consumption"
                  description="Aggregated energy records"
                />

                <AnalystStatCard
                  icon={TrendingUp}
                  value={`${formatNumber(result.energySavedKwh)} kWh`}
                  label="Energy Savings"
                  description={`${simulationReduction}% reduction target`}
                />

                <AnalystStatCard
                  icon={Activity}
                  value={`RM ${formatNumber(result.estimatedCostSaved)}`}
                  label="Estimated Cost Savings"
                  description="Proportional cost estimate"
                />

                <AnalystStatCard
                  icon={Gauge}
                  value={`RM ${formatNumber(result.projectedCost)}`}
                  label="Projected Cost"
                  description="Estimated remaining cost"
                />
              </div>

              <div className="simulation-summary-toggle">
  <button
    type="button"
    className="simulation-summary-button"
    onClick={() =>
      setShowSimulationSummary((previous) => !previous)
    }
  >
    {showSimulationSummary
      ? "Hide Scenario Summary"
      : "View Scenario Summary"}

    {showSimulationSummary ? (
      <ChevronDown size={18} />
    ) : (
      <ChevronRight size={18} />
    )}
  </button>
</div>

{showSimulationSummary && (
  <AnalystPanel
    title="Scenario Summary"
    subtitle={`${formatMonth(result.month)} · Facility ${result.facilityId}`}
  >
    <div className="analyst-scenario-result">
      <CheckCircle2 size={26} />

      <div>
        <strong>
          {simulationReduction}% Energy Reduction Scenario
        </strong>

        <p>
          Baseline consumption: {formatNumber(result.baselineKwh)} kWh.
          Projected consumption: {formatNumber(result.projectedKwh)} kWh.
          Estimated energy savings: {formatNumber(result.energySavedKwh)} kWh.
        </p>

        <p>
          Baseline electricity cost: RM {formatNumber(result.baselineCost)}.
          Estimated cost savings: RM {formatNumber(result.estimatedCostSaved)}.
        </p>
      </div>
    </div>
  </AnalystPanel>
)}

              <div
                className="simulation-donut-grid"
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
                  gap: "20px",
                  alignItems: "stretch",
                }}
              >
                <AnalystPanel
                  title="Energy Consumption"
                  subtitle="Baseline usage split into projected consumption and savings"
                >
                  <div style={{ width: "100%", height: 290, position: "relative" }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>


<Pie
  data={[
    {
      name: "Projected Consumption",
      value: Math.max(0, Number(result.projectedKwh) || 0),
    },
    {
      name: "Energy Savings",
      value: Math.max(0, Number(result.energySavedKwh) || 0),
    },
  ]}
  dataKey="value"
  nameKey="name"
  cx="50%"
  cy="45%"
  innerRadius={65}
  outerRadius={100}
  paddingAngle={3}
  stroke="none"
>
  <Cell fill="#002453" />
  <Cell fill="#266bff" />
</Pie>


                        <Tooltip formatter={(value) => `${formatNumber(value)} kWh`} />
                        <Legend verticalAlign="bottom" height={30} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div style={{
                      position: "absolute", inset: "0 0 30px", display: "flex",
                      flexDirection: "column", alignItems: "center",
                      justifyContent: "center", pointerEvents: "none",
                    }}>
                      <strong style={{ fontSize: "21px", color: "#164B78" }}>
                        {formatNumber(result.baselineKwh)}
                      </strong>
                      <span style={{ fontSize: "12px", color: "#64748b" }}>Baseline kWh</span>
                    </div>
                  </div>
                </AnalystPanel>

                <AnalystPanel
                  title="Electricity Cost"
                  subtitle="Baseline cost split into projected cost and estimated savings"
                >
                  <div style={{ width: "100%", height: 290, position: "relative" }}>
                    <ResponsiveContainer width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={[
                            { name: "Projected Cost", value: Math.max(0, Number(result.projectedCost) || 0) },
                            { name: "Estimated Savings", value: Math.max(0, Number(result.estimatedCostSaved) || 0) },
                          ]}
                          dataKey="value"
                          nameKey="name"
                          cx="50%"
                          cy="47%"
                          innerRadius="58%"
                          outerRadius="82%"
                          paddingAngle={3}
                          stroke="none"
                        >
                          <Cell fill="#54258A" />
                          <Cell fill="#C7A6F2" />
                        </Pie>
                        <Tooltip formatter={(value) => `RM ${formatNumber(value)}`} />
                        <Legend verticalAlign="bottom" height={30} />
                      </PieChart>
                    </ResponsiveContainer>
                    <div style={{
                      position: "absolute", inset: "0 0 30px", display: "flex",
                      flexDirection: "column", alignItems: "center",
                      justifyContent: "center", pointerEvents: "none",
                    }}>
                      <strong style={{ fontSize: "21px", color: "#54258A" }}>
                        RM {formatNumber(result.baselineCost)}
                      </strong>
                      <span style={{ fontSize: "12px", color: "#64748b" }}>Baseline cost</span>
                    </div>
                  </div>
                </AnalystPanel>
              </div>

            </>
          ) : (
            <AnalystPanel
              title="Simulation Results"
              subtitle="Results will appear when valid baseline data is available."
            >
              <div className="analyst-scenario-result">
                <Activity size={24} />
                <div>
                  <strong>
                    {result?.message ||
                      "Select a facility and reporting month to begin."}
                  </strong>
                  <p>
                    Ensure that matching energy and monthly cost records
                    are available for your selection.
                  </p>
                </div>
              </div>
            </AnalystPanel>
          )}
        </>
      )}
    </div>
  );
};

  // -------------------------------------
  // PAGE ROUTING
  // -------------------------------------

  const renderProfile = () => (
    <ProfilePage
      user={user}
      onBack={() => setActivePage("Overview")}
      onSavePhoto={onSavePhoto}
    />
  );

  const pageContent = {
    Overview: renderOverview,
    "PCA Analysis": renderPCA,
    "TOPSIS Analysis": renderTOPSIS,
    "EPI Results": renderEPI,
    "Energy Predictions": renderPredictions,
    Simulation: renderSimulation,
    "My Profile": renderProfile,
  };

  return (
    <div className="analyst-layout">

      {mobileMenuOpen && (
        <button
          type="button"
          className="analyst-mobile-overlay"
          aria-label="Close navigation"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* SIDEBAR */}

      <aside className={`analyst-sidebar ${mobileMenuOpen ? "open" : ""}`}>

        <div className="sidebar-brand">
  <img
    src={moruxLogo}
    alt="MORUX Logo"
    className="sidebar-brand-logo"
  />

  <div className="sidebar-brand-text">
    <h2>EnergyLens</h2>
    <span>ANALYTICS PLATFORM</span>
  </div>


          <button
            type="button"
            className="analyst-mobile-close"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close menu"
          >
            <X size={20} />
          </button>
        </div>

        <div className="analyst-role-label">
          ANALYST WORKSPACE
        </div>

        <nav className="analyst-navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activePage === item.label;

            return (
              <button
                key={item.label}
                type="button"
                className={`analyst-nav-item ${active ? "active" : ""}`}
                onClick={() => handleNavigation(item.label)}
              >
                <Icon size={19} />
                <span>{item.label}</span>

                {active && (
                  <span className="analyst-nav-indicator" />
                )}
              </button>
            );
          })}
        </nav>

        <div className="analyst-sidebar-bottom">
          <div className="analyst-user-card">
            <span className="analyst-avatar">
              {displayName.charAt(0).toUpperCase()}
            </span>

            <div>
              <strong>{displayName}</strong>
              <span>Analyst</span>
            </div>
          </div>

          <button
            type="button"
            className="analyst-logout-button"
            onClick={onLogout}
          >
            <LogOut size={18} />
            Logout
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT */}

      <main className="analyst-main">

        <header className="analyst-topbar">
          <div className="analyst-topbar-left">
            <button
              type="button"
              className="analyst-menu-toggle"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={21} />
            </button>

            <div>
              <span>EnergyLens / Analyst</span>
              <strong>{activePage}</strong>
            </div>
          </div>

          <div className="analyst-topbar-user">
            <span className="analyst-topbar-role">
              <ShieldCheck size={15} />
              Analyst Access
            </span>
            
            <ThemeToggle user={user} />

            <div style={{ position: "relative" }}>
              <button
                type="button"
                aria-haspopup="menu"
                aria-expanded={isProfileMenuOpen}
                aria-label="Open profile menu"
                onClick={() => setIsProfileMenuOpen((open) => !open)}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "9px",
                  padding: "5px 8px",
                  border: "1px solid #e5e7eb",
                  borderRadius: "10px",
                  background: "#ffffff",
                  color: "inherit",
                  cursor: "pointer",
                }}
              >
                <span className="analyst-avatar">
                  {displayName.charAt(0).toUpperCase()}
                </span>
                <span style={{ textAlign: "left", lineHeight: 1.25 }}>
                  <strong style={{ display: "block", fontSize: "13px" }}>
                    {displayName}
                  </strong>
                  <small style={{ display: "block", opacity: 0.7 }}>
                    Analyst
                  </small>
                </span>
                <ChevronDown size={15} />
              </button>

              {isProfileMenuOpen && (
                <div
                  role="menu"
                  style={{
                    position: "absolute",
                    top: "calc(100% + 8px)",
                    right: 0,
                    zIndex: 1000,
                    minWidth: "190px",
                    padding: "6px",
                    border: "1px solid #e5e7eb",
                    borderRadius: "12px",
                    background: "#ffffff",
                    boxShadow: "0 12px 30px rgba(15, 23, 42, 0.14)",
                  }}
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNavigation("My Profile")}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      width: "100%",
                      padding: "10px 12px",
                      border: 0,
                      borderRadius: "8px",
                      background: "transparent",
                      color: "#1f2937",
                      textAlign: "left",
                      cursor: "pointer",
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
                      onLogout?.();
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: "10px",
                      width: "100%",
                      padding: "10px 12px",
                      border: 0,
                      borderRadius: "8px",
                      background: "transparent",
                      color: "#b42318",
                      textAlign: "left",
                      cursor: "pointer",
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

        <div className="analyst-page-content">
          {(pageContent[activePage] || renderOverview)()}
        </div>

        <footer className="analyst-footer">
          EnergyLens Management System
          <span>@2026 EnergyLens by MORUX</span>
        </footer>

      </main>
    </div>
  );
}
