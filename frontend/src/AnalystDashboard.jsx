
import { useEffect, useMemo, useState } from "react";
import { getPCAResults } from "./services/pcaService";
import ProfilePage from "./components/ProfilePage";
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
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import "./AnalystDashboard.css";
import { getAllFacilities } from "./services/facilityService";
import { getEnergyRecords } from "./services/energyService";
import { getCostRecords } from "./services/costService";
import {
  getConsumptionStatistics,
} from "./services/consumptionStatisticsService";
import { getAllPredictions } from "./services/predictionService";
import {
  calculateTOPSIS,
  getGeneralTariffRecords,
} from "./services/topsisService";
import { calculateEPI } from "./services/epiService";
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
  { label: "OCR Review", icon: FileSearch },
];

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
  const [ocrItems, setOcrItems] = useState(INITIAL_OCR_ITEMS);
  const [searchTerm, setSearchTerm] = useState("");
  const [notice, setNotice] = useState("");

  // Energy Predictions state
  const [predictions, setPredictions] = useState([]);
  const [predictionsLoading, setPredictionsLoading] = useState(true);
  const [predictionsError, setPredictionsError] = useState("");
  const [predictionFacilityFilter, setPredictionFacilityFilter] =
  useState("all");

// Energy Predictions - Facility Filter States
const [predictionFacilities, setPredictionFacilities] = useState([]);

const [predictionFacilitiesLoading, setPredictionFacilitiesLoading] =
  useState(false);

const [predictionFacilitiesError, setPredictionFacilitiesError] =
  useState("");


  const [pcaData, setPcaData] = useState(null);
  const [pcaLoading, setPcaLoading] = useState(true);
  const [pcaError, setPcaError] = useState("");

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

            return { energy, costs, statistics };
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

      // Only General tariff rows are loaded. The service matches each
      // facility to its own assigned High / Medium / Low voltage scenario.
      const generalTariffRecords =
        await getGeneralTariffRecords(
          overviewData.facilities
        );

      const result = calculateTOPSIS({
        facilities: overviewData.facilities,
        energyRecords: overviewData.energyRecords,
        tariffRecords: generalTariffRecords,
        voltageScenario: topsisVoltageScenario,
      });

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

        const data = await getAllPredictions(user);
        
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

useEffect(() => {
  let isMounted = true;

  async function loadPCAData() {
    if (!user?.uid) {
      setPcaLoading(false);
      return;
    }

    try {
      setPcaLoading(true);
      setPcaError("");

      console.log("PCA: Starting Firestore data retrieval...");

      const result = await getPCAResults();

      console.log("PCA: Retrieved results:", result);

      if (isMounted) {
        setPcaData(result);
      }
    } catch (error) {
      console.error("PCA loading error:", error);

      if (isMounted) {
        setPcaError(
          error?.message || "Unable to calculate PCA results."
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
}, [user?.uid]);

useEffect(() => {
  let cancelled = false;

  const loadPredictionFacilities = async () => {
    try {
      setPredictionFacilitiesLoading(true);
      setPredictionFacilitiesError("");

      const facilities = await getAllFacilities();

      if (!cancelled) {
        setPredictionFacilities(
          facilities.filter((facility) => facility.active === true)
        );
      }
    } catch (error) {
      console.error("Load prediction facilities error:", error);

      if (!cancelled) {
        setPredictionFacilitiesError(
          "Unable to load facilities."
        );
      }
    } finally {
      if (!cancelled) {
        setPredictionFacilitiesLoading(false);
      }
    }
  };

  loadPredictionFacilities();

  return () => {
    cancelled = true;
  };
}, []);


  const totalEnergy = useMemo(
    () =>
      overviewData.energyRecords.reduce(
        (total, record) =>
          total + Number(record.electricity_consumption_kwh || 0),
        0
      ),
    [overviewData.energyRecords]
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
    () => buildMonthlyEnergyData(overviewData.energyRecords),
    [overviewData.energyRecords]
  );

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
  <>
    <AnalystPageHeading
      eyebrow="DATA ANALYSIS"
      title="Principal Component Analysis"
      description="Explore dimensionality reduction and variance explained by principal components."
    />

    {pcaLoading ? (
      <div className="analyst-info-banner">
        <Activity size={20} />
        <span>Loading actual Firestore data and calculating PCA...</span>
      </div>
    ) : pcaError ? (
      <div className="analyst-info-banner" role="alert">
        <Activity size={20} />
        <span>{pcaError}</span>
      </div>
    ) : pcaData ? (
      <>
        <div className="analyst-info-banner">
          <Activity size={20} />
          <span>
            PCA calculated from {pcaData.observationCount} actual
            Firestore energy records across active facilities.
          </span>
        </div>

        <div className="analyst-stats-grid">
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

        <AnalystPanel
          title="Explained Variance by Component"
          subtitle="Calculated percentage of total variance"
        >
          <div className="analyst-chart large">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={pcaData.components}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  vertical={false}
                />

                <XAxis dataKey="component" />

                <YAxis unit="%" />

                <Tooltip
                  formatter={(value) => `${Number(value).toFixed(2)}%`}
                />

                <Bar
                  dataKey="variance"
                  name="Explained Variance"
                  fill="#397eb8"
                  radius={[5, 5, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </AnalystPanel>

        <AnalystPanel
          title="Component Summary"
          subtitle="Actual PCA calculation results"
        >
          <div className="analyst-table-wrap">
            <table className="analyst-table">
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
                    <td>{item.component}</td>

                    <td>{item.eigenvalue.toFixed(4)}</td>

                    <td>{item.variance.toFixed(2)}%</td>

                    <td>
                      {item.cumulativeVariance.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AnalystPanel>

        <AnalystPanel
          title="Variables Used in PCA"
          subtitle="Numerical features retrieved from Firestore"
        >
          <div className="analyst-table-wrap">
            <table className="analyst-table">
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
                    <td>{index + 1}</td>
                    <td>{feature.label}</td>
                    <td>{feature.key}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </AnalystPanel>
      </>
    ) : null}
  </>
);


  // -------------------------------------
  // TOPSIS ANALYSIS
  // -------------------------------------

  const renderTOPSIS = () => (
  <>
    <AnalystPageHeading
      eyebrow="MULTI-CRITERIA DECISION ANALYSIS"
      title="TOPSIS Analysis"
      description="Rank facilities using Entropy weighting and the Technique for Order Preference by Similarity to Ideal Solution."
    />

    {/* VOLTAGE SCENARIO SELECTION */}
    <section className="analyst-voltage-panel" aria-labelledby="topsis-voltage-heading">
      <div className="analyst-voltage-heading">
        <div>
          <span className="analyst-eyebrow">GENERAL TARIFF SCENARIO</span>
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

      <p className="analyst-voltage-note">
        Compare all facilities under the selected General tariff voltage scenario.
        This is a scenario comparison, not a confirmed facility supply assignment.
      </p>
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

        {topsisData?.excludedFacilities?.length > 0 && (
          <AnalystPanel
            title="Facilities Not Included"
            subtitle="These facilities need the missing data shown below before they can be ranked."
          >
            <div className="analyst-table-wrap">
              <table className="analyst-table">
                <thead>
                  <tr>
                    <th>Facility</th>
                    <th>Facility Code</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {topsisData.excludedFacilities.map((item) => (
                    <tr key={item.facilityId}>
                      <td>{item.facilityName}</td>
                      <td>{item.facilityId}</td>
                      <td>{item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AnalystPanel>
        )}
      </>
    ) : (
      <>
        <div className="analyst-info-banner">
          <ShieldCheck size={20} />
          <span>
            Calculated from {topsisData.eligibleFacilityCount} eligible facilities
            using the selected {topsisVoltageScenario} General tariff scenario
            {topsisData.period ? ` (${topsisData.period})` : ""}.
            All three criteria are cost criteria: lower values are preferred.
          </span>
        </div>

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

        
<AnalystPanel
  title="Entropy Criteria Weights"
  subtitle="Objective weights calculated from variation in the facility data."
>
  <div style={{ padding: "10px 0" }}>

    {topsisData.weights.map((item) => (
      <div
        key={item.key}
        style={{ marginBottom: "22px" }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            gap: "12px",
            marginBottom: "8px",
          }}
        >
          <strong>{item.label}</strong>

          <strong>
            {item.weightPercent.toFixed(2)}%
          </strong>
        </div>

        <div
          style={{
            width: "100%",
            height: "12px",
            background: "#e5e7eb",
            borderRadius: "20px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${Math.max(
                0,
                Math.min(100, item.weightPercent)
              )}%`,
              height: "100%",
              background: "#397eb8",
              borderRadius: "20px",
              transition: "width 0.4s ease",
            }}
          />
        </div>

        <small
          style={{
            display: "block",
            marginTop: "6px",
            color: "#64748b",
          }}
        >
          {item.weightingNote}
        </small>
      </div>
    ))}

    <div
      style={{
        borderTop: "1px solid #e5e7eb",
        paddingTop: "14px",
        display: "flex",
        justifyContent: "space-between",
        fontWeight: 700,
      }}
    >
      <span>Total Entropy Weight</span>

      <span>
        {topsisData.weights
          .reduce(
            (sum, item) =>
              sum + Number(item.weightPercent || 0),
            0
          )
          .toFixed(2)}%
      </span>
    </div>

  </div>
</AnalystPanel>


        <div className="analyst-content-grid">
          <AnalystPanel
            title="Entropy Criteria Weights"
            subtitle="Objective weights calculated from variation in the facility data."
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

          <AnalystPanel
            title="TOPSIS RCI Comparison"
            subtitle="Relative closeness coefficient (0 to 1)."
          >
            <div className="analyst-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={topsisData.rankings}
                  layout="vertical"
                  margin={{ left: 15, right: 25 }}
                >
                  <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                  <XAxis type="number" domain={[0, 1]} />
                  <YAxis
                    type="category"
                    dataKey="facilityId"
                    width={75}
                  />
                  <Tooltip
                    formatter={(value) => Number(value).toFixed(4)}
                  />
                  <Bar
                    dataKey="rci"
                    name="TOPSIS RCI"
                    fill="#397eb8"
                    radius={[0, 5, 5, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </AnalystPanel>
        </div>

        {topsisData.excludedFacilities.length > 0 && (
          <AnalystPanel
            title="Facilities Not Included"
            subtitle="Facilities are excluded rather than assigned invented or incomplete scores."
          >
            <div className="analyst-table-wrap">
              <table className="analyst-table">
                <thead>
                  <tr>
                    <th>Facility</th>
                    <th>Facility Code</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {topsisData.excludedFacilities.map((item) => (
                    <tr key={item.facilityId}>
                      <td>{item.facilityName}</td>
                      <td>{item.facilityId}</td>
                      <td>{item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </AnalystPanel>
        )}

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
            <div className="analyst-info-banner">
              <Gauge size={20} />
              <span>
                Reporting period: {reportingPeriod}. A score of 100 matches the
                selected building benchmark; a score above 100 indicates better
                energy performance. The calculation uses 2,000 normalised
                operating hours when actual annual operating hours are unavailable.
              </span>
            </div>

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
                        <Bar
                          dataKey="epiScore"
                          name="EPI Score"
                          fill="#397eb8"
                          radius={[0, 5, 5, 0]}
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

            {excludedFacilities.length > 0 && (
              <AnalystPanel
                title="Facilities Not Included"
                subtitle="These facilities were excluded rather than assigned incomplete EPI scores."
              >
                <div className="analyst-table-wrap">
                  <table className="analyst-table">
                    <thead>
                      <tr>
                        <th>Facility</th>
                        <th>Reason for Exclusion</th>
                      </tr>
                    </thead>
                    <tbody>
                      {excludedFacilities.map((item, index) => (
                        <tr key={`${item.facilityName}-${index}`}>
                          <td>{item.facilityName}</td>
                          <td>{item.reason}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </AnalystPanel>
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
  // -------------------------------------
  // FACILITY FILTER
  // -------------------------------------

  const loadedPredictionFacilityIds = new Set(
    predictions
      .map((item) => getPredictionFacilityId(item))
      .filter(Boolean)
  );

  const facilitiesWithoutReturnedPredictions = predictionFacilities.filter(
    (facility) =>
      !loadedPredictionFacilityIds.has(
        String(facility.facilityId || "").trim()
      )
  );

  const selectedFacilityId = String(
    predictionFacilityFilter || "all"
  ).trim();

  const filteredPredictions =
    selectedFacilityId === "all"
      ? predictions
      : predictions.filter(
          (item) =>
            getPredictionFacilityId(item) === selectedFacilityId
        );

  // -------------------------------------
  // VALIDATE EVALUATION RECORDS
  // -------------------------------------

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

  // -------------------------------------
  // CALCULATE PERFORMANCE METRICS
  // -------------------------------------

  const absoluteErrors = evaluatedPredictions.map(
    (record) =>
      Math.abs(
        Number(record.actual_energy_kwh) -
        Number(record.predicted_energy_kwh)
      )
  );

  const mae =
    absoluteErrors.length > 0
      ? absoluteErrors.reduce((sum, value) => sum + value, 0) /
        absoluteErrors.length
      : null;

  const rmse =
    absoluteErrors.length > 0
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

  const mape =
    mapeRecords.length > 0
      ? mapeRecords.reduce((sum, record) => {
          const actual = Number(record.actual_energy_kwh);
          const predicted = Number(record.predicted_energy_kwh);

          return (
            sum +
            (Math.abs(actual - predicted) / actual) * 100
          );
        }, 0) / mapeRecords.length
      : null;

  // -------------------------------------
  // MONTHLY ACTUAL VS PREDICTED
  // Only compare evaluated records.
  // -------------------------------------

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
        count: 0,
      };
    }

    monthlyMap[monthKey].actual +=
      Number(record.actual_energy_kwh);

    monthlyMap[monthKey].predicted +=
      Number(record.predicted_energy_kwh);

    monthlyMap[monthKey].count += 1;
  });

  const chartData = Object.entries(monthlyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, value]) => value);

  // -------------------------------------
  // PERFORMANCE BY FACILITY
  // -------------------------------------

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

  // -------------------------------------
  // LATEST TARGET MONTH
  // -------------------------------------

  const latestTargetDate = filteredPredictions
    .map((record) => getDateValue(record.prediction_date))
    .filter(Boolean)
    .sort((a, b) => b - a)[0];

  // -------------------------------------
  // RENDER PAGE
  // -------------------------------------

  return (
    <>
      <AnalystPageHeading
        eyebrow="ENERGY FORECASTING"
        title="Energy Predictions"
        description="Evaluate predicted energy consumption against actual consumption for each target month."
      />

      {/* FACILITY FILTER */}

      
{/* FACILITY FILTER */}

<AnalystPanel
  title="Prediction Filters"
  subtitle="Select a facility to review its forecasting performance."
>
  <div className="analyst-simulation-control">
    <label htmlFor="prediction-facility">
      Select Facility
    </label>

    <select
      id="prediction-facility"
      value={predictionFacilityFilter}
      onChange={(event) =>
        setPredictionFacilityFilter(event.target.value)
      }
      disabled={predictionFacilitiesLoading}
    >
      <option value="all">All Facilities</option>

      {predictionFacilities.map((facility) => (
        <option
          key={facility.facilityId}
          value={facility.facilityId}
        >
          {facility.facilityName} ({facility.facilityId})
        </option>
      ))}
    </select>

    {predictionFacilitiesLoading && (
      <p>Loading facilities...</p>
    )}

    {predictionFacilitiesError && (
      <p role="alert">{predictionFacilitiesError}</p>
    )}
  </div>
</AnalystPanel>

      {!predictionsLoading &&
        !predictionsError &&
        predictionFacilityFilter === "all" &&
        predictionFacilities.length > 0 &&
        facilitiesWithoutReturnedPredictions.length > 0 && (
          <div className="analyst-info-banner" role="status">
            <Activity size={20} />
            <span>
              The prediction query returned records for{" "}
              {loadedPredictionFacilityIds.size} of{" "}
              {predictionFacilities.length} active facilities.
              No prediction records were returned for:{" "}
              {facilitiesWithoutReturnedPredictions
                .map((facility) => `${facility.facilityName} (${facility.facilityId})`)
                .join(", ")}.
              If these facilities should already have predictions, check the
              getAllPredictions query in predictionService.js and confirm that
              their documents exist in the prediction collection.
            </span>
          </div>
        )}

      {predictionsLoading ? (
        <AnalystPanel title="Loading Predictions">
          <p>Retrieving prediction records from Firestore...</p>
        </AnalystPanel>
      ) : predictionsError ? (
        <div className="analyst-info-banner" role="alert">
          <span>{predictionsError}</span>
        </div>
      ) : filteredPredictions.length === 0 ? (
        <AnalystPanel
          title="No Prediction Records"
          subtitle="There are no predictions for the selected facility."
        >
          <div className="analyst-empty-state">
            <TrendingUp size={32} />
            <p>
              Generate and save prediction records to Firestore
              before reviewing forecasting performance.
            </p>
          </div>
        </AnalystPanel>
      ) : (
        <>
          {/* PERFORMANCE SUMMARY */}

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
              description="Records containing actual and predicted values"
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
              label="Mean Absolute Percentage Error"
              description={`Based on ${mapeRecords.length} records with non-zero actual consumption`}
            />

            <AnalystStatCard
              icon={BarChart3}
              value={
                rmse === null
                  ? "—"
                  : `${formatDashboardNumber(rmse)} kWh`
              }
              label="Root Mean Squared Error"
              description="Penalises larger prediction errors"
            />
          </div>

          {/* TARGET MONTH INFORMATION */}

          <div className="analyst-info-banner">
            <CalendarDays size={20} />
            <span>
              Forecast target month:
              {" "}
              {latestTargetDate
                ? latestTargetDate.toLocaleDateString("en-MY", {
                    month: "long",
                    year: "numeric",
                  })
                : "—"}
              {" "} · Actual and predicted values are compared
              using the same facility and target month.
            </span>
          </div>

          {/* ACTUAL VS PREDICTED CHART */}

          <AnalystPanel
            title="Actual vs Predicted Energy Consumption"
            subtitle="Monthly totals for records with both actual and predicted values (kWh)."
          >
            {chartData.length === 0 ? (
              <div className="analyst-empty">
                Actual energy values have not been recorded yet.
              </div>
            ) : (
              <div className="analyst-chart large">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData}>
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
                      name="Actual Consumption"
                      stroke="#397eb8"
                      strokeWidth={2}
                      connectNulls={false}
                    />

                    <Line
                      type="monotone"
                      dataKey="predicted"
                      name="Predicted Consumption"
                      stroke="#16a085"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </AnalystPanel>

          {/* FACILITY PERFORMANCE */}

          <AnalystPanel
            title="Prediction Performance by Facility"
            subtitle="Forecast evaluation based on matching facility and target-month records."
          >
            {facilityPerformance.length === 0 ? (
              <div className="analyst-empty">
                No evaluated facility records are available.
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
                      <th>MAPE (%)</th>
                    </tr>
                  </thead>

                  <tbody>
                    {facilityPerformance.map((item) => (
                      <tr key={item.facilityId}>
                        <td>{item.facilityId}</td>

                        <td>{item.count}</td>

                        <td>
                          {formatDashboardNumber(
                            item.actualTotal
                          )}
                        </td>

                        <td>
                          {formatDashboardNumber(
                            item.predictedTotal
                          )}
                        </td>

                        <td>
                          {formatDashboardNumber(item.mae)}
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

          {/* PREDICTION RECORDS */}

          <AnalystPanel
            title="Prediction Records"
            subtitle="Detailed actual and predicted consumption for each target month."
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
                  {filteredPredictions.map((record) => {
                    const actual =
                      record.actual_energy_kwh;

                    const predicted =
                      Number(record.predicted_energy_kwh);

                    const hasActual =
                      actual !== null &&
                      actual !== undefined &&
                      actual !== "" &&
                      Number.isFinite(Number(actual)) &&
                      Number(actual) >= 0;

                    const validPrediction =
                      Number.isFinite(predicted) &&
                      predicted >= 0;

                    const error =
                      hasActual && validPrediction
                        ? Math.abs(Number(actual) - predicted)
                        : null;

                    const targetDate = getDateValue(
                      record.prediction_date
                    );

                    return (
                      <tr key={record.prediction_id}>
                        <td>{getPredictionFacilityId(record) || "—"}</td>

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
                          {hasActual && validPrediction ? (
                            <span className="analyst-status-badge reviewed">
                              Evaluated
                            </span>
                          ) : (
                            <span className="analyst-status-badge pending">
                              Awaiting Actual
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </AnalystPanel>
        </>
      )}
    </>
  );
};

  // -------------------------------------
  // SIMULATION
  // -------------------------------------

  const renderSimulation = () => (
    <>
      <AnalystPageHeading
        eyebrow="SCENARIO ANALYSIS"
        title="Energy Simulation"
        description="Explore how hypothetical energy reduction scenarios affect consumption and costs."
      />

      <div className="analyst-info-banner">
        <SlidersHorizontal size={20} />
        <span>
          This is a frontend scenario preview. It is not connected to the simulation analysis service.
        </span>
      </div>

      <AnalystPanel
        title="Scenario Configuration"
        subtitle="Adjust the hypothetical energy reduction percentage"
      >
        <div className="analyst-simulation-control">
          <label htmlFor="simulation-reduction">
            Energy Reduction Target
          </label>

          <strong>{simulationReduction}%</strong>

          <input
            id="simulation-reduction"
            type="range"
            min="0"
            max="50"
            step="5"
            value={simulationReduction}
            onChange={(event) =>
              setSimulationReduction(Number(event.target.value))
            }
          />

          <div className="analyst-range-labels">
            <span>0%</span>
            <span>25%</span>
            <span>50%</span>
          </div>
        </div>
      </AnalystPanel>

      <div className="analyst-stats-grid">
        <AnalystStatCard
          icon={Zap}
          value={`${simulationReduction}%`}
          label="Reduction Target"
          description="Selected scenario"
        />

        <AnalystStatCard
          icon={TrendingUp}
          value={`RM ${estimatedSavings}`}
          label="Illustrative Savings"
          description="Based on RM 45,000 baseline"
        />

        <AnalystStatCard
          icon={Activity}
          value={`${(45000 * (1 - simulationReduction / 100)).toLocaleString("en-MY", { maximumFractionDigits: 2 })}`}
          label="Remaining Cost"
          description="Illustrative RM baseline"
        />
      </div>

      <AnalystPanel
        title="Scenario Summary"
        subtitle="Hypothetical scenario calculation"
      >
        <div className="analyst-scenario-result">
          <CheckCircle2 size={26} />

          <div>
            <strong>
              {simulationReduction}% energy reduction scenario
            </strong>

            <p>
              The illustrative calculation estimates RM {estimatedSavings}
              {" "}in savings against a baseline cost of RM 45,000.
              This is not an actual simulation result.
            </p>
          </div>
        </div>
      </AnalystPanel>
    </>
  );

  // -------------------------------------
  // OCR REVIEW
  // -------------------------------------

  const renderOCR = () => (
    <>
      <AnalystPageHeading
        eyebrow="DOCUMENT PROCESSING"
        title="OCR Review"
        description="Inspect extracted information and review document values before acceptance."
      />

      <div className="analyst-info-banner">
        <FileSearch size={20} />
        <span>
          OCR documents shown here are sample entries. Actual documents must be retrieved from the OCR service.
        </span>
      </div>

      <div className="analyst-stats-grid">
        <AnalystStatCard
          icon={FileText}
          value={String(ocrItems.length).padStart(2, "0")}
          label="Total Documents"
          description="Sample documents"
        />

        <AnalystStatCard
          icon={Clock3}
          value={String(pendingOCR).padStart(2, "0")}
          label="Pending Review"
          description="Awaiting analyst action"
        />

        <AnalystStatCard
          icon={CheckCircle2}
          value={String(ocrItems.filter((item) => item.status === "Reviewed").length).padStart(2, "0")}
          label="Reviewed"
          description="Reviewed in this session"
        />
      </div>

      <AnalystPanel
        title="Document Extraction Records"
        subtitle="Search, inspect and review extracted values"
      >
        <div className="analyst-search-wrap">
          <Search size={18} />

          <input
            type="search"
            placeholder="Search document or facility..."
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
          />
        </div>

        {notice && (
          <div className="analyst-notice">
            <CheckCircle2 size={17} />
            {notice}
          </div>
        )}

        <div className="analyst-ocr-list">
          {filteredOCR.map((item) => (
            <article className="analyst-ocr-card" key={item.id}>
              <div className="analyst-ocr-header">
                <div className="analyst-ocr-file">
                  <FileText size={21} />
                  <div>
                    <strong>{item.document}</strong>
                    <span>{item.facility}</span>
                  </div>
                </div>

                <span className={`analyst-status ${item.status.toLowerCase()}`}>
                  {item.status}
                </span>
              </div>

              <div className="analyst-ocr-values">
                <div>
                  <span>Extraction date</span>
                  <strong>{item.date}</strong>
                </div>

                <div>
                  <span>Energy extracted</span>
                  <strong>{item.energy}</strong>
                </div>

                <div>
                  <span>Cost extracted</span>
                  <strong>{item.cost}</strong>
                </div>
              </div>

              {item.status === "Pending" && (
                <div className="analyst-ocr-actions">
                  <button
                    type="button"
                    className="analyst-secondary-button"
                    onClick={() => handleOCRStatus(item.id, "Flagged")}
                  >
                    Flag for Correction
                  </button>

                  <button
                    type="button"
                    className="analyst-primary-button"
                    onClick={() => handleOCRStatus(item.id, "Reviewed")}
                  >
                    <CheckCircle2 size={16} />
                    Mark Reviewed
                  </button>
                </div>
              )}
            </article>
          ))}

          {filteredOCR.length === 0 && (
            <div className="analyst-empty">
              No matching OCR documents found.
            </div>
          )}
        </div>
      </AnalystPanel>
    </>
  );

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
    "OCR Review": renderOCR,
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

        <div className="analyst-brand">
          <span className="analyst-brand-icon">
            <Zap size={23} fill="currentColor" />
          </span>

          <div>
            <strong>EnergyLens</strong>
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
          <span>Analyst Workspace · Preview Version</span>
        </footer>

      </main>
    </div>
  );
}
