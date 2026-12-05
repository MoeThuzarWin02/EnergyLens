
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
import { getPredictions } from "./services/predictionService";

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
  { label: "Reports", icon: FileText },
];

// -------------------------------------
// REUSABLE COMPONENTS
// -------------------------------------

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

  const [predictions, setPredictions] = useState([]);
  const [predictionsLoading, setPredictionsLoading] = useState(true);
  const [predictionsError, setPredictionsError] = useState("");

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
  }, [user?.uid]);

  // LOAD PREDICTIONS FROM FIRESTORE
useEffect(() => {
  let isMounted = true;

  async function loadPredictions() {
    try {
      setPredictionsLoading(true);
      setPredictionsError("");

      // Get all active facilities
      const facilities = await getAllFacilities();

      // Retrieve predictions for every active facility
      const results = await Promise.all(
        facilities.map((facility) =>
          getPredictions(facility.facilityId)
        )
      );

      if (!isMounted) return;

      // Combine predictions from all facilities
      const allPredictions = results.flat();

      // Sort by prediction date (newest first)
      allPredictions.sort((a, b) => {
        const dateA = a.prediction_date?.toMillis
          ? a.prediction_date.toMillis()
          : new Date(a.prediction_date).getTime();

        const dateB = b.prediction_date?.toMillis
          ? b.prediction_date.toMillis()
          : new Date(b.prediction_date).getTime();

        return dateB - dateA;
      });

      setPredictions(allPredictions);

    } catch (error) {
      console.error(
        "Prediction loading error:",
        error
      );

      if (isMounted) {
        setPredictionsError(
          error.message ||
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

  const averageEUI = useMemo(() => {
    const validStatistics = overviewData.statistics.filter((record) =>
      Number.isFinite(Number(record.eui))
    );

    if (!validStatistics.length) return 0;

    return (
      validStatistics.reduce(
        (total, record) => total + Number(record.eui),
        0
      ) / validStatistics.length
    );
  }, [overviewData.statistics]);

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
            value={formatDashboardNumber(averageEUI, 3)}
            label="Average EUI"
            description="Average of available statistics"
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
        description="Compare and rank facilities based on their relative energy performance."
      />

      <div className="analyst-info-banner">
        <ShieldCheck size={20} />
        <span>
          Facility rankings below are sample values, not calculated TOPSIS results.
        </span>
      </div>

      <AnalystPanel
        title="Facility Ranking"
        subtitle="Sample closeness coefficients"
      >
        <div className="analyst-table-wrap">
          <table className="analyst-table">
            <thead>
              <tr>
                <th>Rank</th>
                <th>Facility</th>
                <th>Facility Code</th>
                <th>TOPSIS Score</th>
                <th>Performance</th>
              </tr>
            </thead>

            <tbody>
              {FACILITY_RANKINGS.map((item) => (
                <tr key={item.code}>
                  <td>
                    <span className="analyst-rank">
                      {item.rank}
                    </span>
                  </td>

                  <td>{item.name}</td>
                  <td>{item.code}</td>
                  <td>{item.score.toFixed(3)}</td>
                  <td>
                    <span className={`analyst-status ${item.status.toLowerCase()}`}>
                      {item.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </AnalystPanel>

      <AnalystPanel
        title="TOPSIS Score Comparison"
        subtitle="Higher scores indicate greater relative closeness to the ideal solution"
      >
        <div className="analyst-chart">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={FACILITY_RANKINGS}
              layout="vertical"
              margin={{ left: 15, right: 25 }}
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} />
              <XAxis type="number" domain={[0, 1]} />
              <YAxis
                type="category"
                dataKey="code"
                width={80}
              />
              <Tooltip />
              <Bar
                dataKey="score"
                fill="#397eb8"
                radius={[0, 5, 5, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </AnalystPanel>
    </>
  );

  // -------------------------------------
  // EPI RESULTS
  // -------------------------------------

  const renderEPI = () => (
    <>
      <AnalystPageHeading
        eyebrow="ENERGY PERFORMANCE"
        title="Energy Performance Index"
        description="Review facility energy performance and compare historical trends."
      />

      <div className="analyst-info-banner">
        <Gauge size={20} />
        <span>
          EPI values and trends are illustrative until connected to the EPI calculation service.
        </span>
      </div>

      <div className="analyst-stats-grid">
        <AnalystStatCard
          icon={Gauge}
          value="0.82"
          label="Sample Average EPI"
          description="Illustrative index"
        />

        <AnalystStatCard
          icon={Building2}
          value="03"
          label="Facilities Compared"
          description="Sample facilities"
        />

        <AnalystStatCard
          icon={TrendingUp}
          value="8.5%"
          label="Sample Improvement"
          description="Illustrative comparison"
        />

        <AnalystStatCard
          icon={CalendarDays}
          value="08"
          label="Monthly Periods"
          description="Sample reporting periods"
        />
      </div>

      <AnalystPanel
        title="Monthly EPI Trend"
        subtitle="Illustrative facility performance index"
      >
        <div className="analyst-chart large">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={MONTHLY_DATA}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} />
              <XAxis dataKey="month" />
              <YAxis />
              <Tooltip />
              <Line
                type="monotone"
                dataKey="energy"
                name="Illustrative energy series"
                stroke="#397eb8"
                strokeWidth={2}
                dot={{ r: 3 }}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
      </AnalystPanel>
    </>
  );

  // -------------------------------------
  // ENERGY PREDICTIONS
  // -------------------------------------

  
const renderPredictions = () => {
  const monthlyMap = {};

  predictions.forEach((record) => {
    const rawDate = record.prediction_date;

    const date = rawDate?.toDate
      ? rawDate.toDate()
      : rawDate instanceof Date
        ? rawDate
        : new Date(rawDate);

    if (Number.isNaN(date.getTime())) return;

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
        actualCount: 0,
      };
    }

    const predicted = Number(record.predicted_energy_kwh);

    if (Number.isFinite(predicted)) {
      monthlyMap[monthKey].predicted += predicted;
    }

    if (
      record.actual_energy_kwh !== null &&
      record.actual_energy_kwh !== undefined
    ) {
      const actual = Number(record.actual_energy_kwh);

      if (Number.isFinite(actual)) {
        monthlyMap[monthKey].actual += actual;
        monthlyMap[monthKey].actualCount += 1;
      }
    }
  });

  const chartData = Object.entries(monthlyMap)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, value]) => ({
      ...value,
      actual:
        value.actualCount > 0 ? value.actual : null,
    }));

  const latestPrediction = predictions.length
    ? predictions.reduce((latest, record) => {
        const date = record.prediction_date?.toDate
          ? record.prediction_date.toDate()
          : new Date(record.prediction_date);

        const latestDate = latest?.prediction_date?.toDate
          ? latest.prediction_date.toDate()
          : new Date(latest?.prediction_date);

        return !latest || date > latestDate
          ? record
          : latest;
      }, null)
    : null;

  return (
    <>
      <AnalystPageHeading
        eyebrow="ENERGY FORECASTING"
        title="Energy Predictions"
        description="Review actual and predicted energy consumption retrieved from Firebase."
      />

      {predictionsLoading ? (
        <AnalystPanel title="Loading Predictions">
          <p>Retrieving prediction records from Firestore...</p>
        </AnalystPanel>
      ) : predictionsError ? (
        <div className="analyst-info-banner">
          <span>{predictionsError}</span>
        </div>
      ) : predictions.length === 0 ? (
        <AnalystPanel
          title="No Prediction Records"
          subtitle="There are currently no prediction records available."
        >
          <div className="analyst-empty-state">
            <TrendingUp size={32} />
            <p>
              Prediction records will appear here once they
              have been generated and saved to Firestore.
            </p>
          </div>
        </AnalystPanel>
      ) : (
        <>
          <AnalystPanel
            title="Historical vs Predicted Consumption"
            subtitle="Monthly energy consumption in kWh from Firestore"
          >
            <div className="analyst-chart large">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData}>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                  />

                  <XAxis dataKey="month" />
                  <YAxis />

                  <Tooltip />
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
          </AnalystPanel>

          <AnalystPanel
            title="Prediction Summary"
            subtitle="Information from saved prediction records"
          >
            <div className="analyst-summary-grid">
              <div>
                <span>Total prediction records</span>
                <strong>{predictions.length}</strong>
              </div>

              <div>
                <span>Records with actual values</span>
                <strong>
                  {
                    predictions.filter(
                      (item) =>
                        item.actual_energy_kwh !== null &&
                        item.actual_energy_kwh !== undefined
                    ).length
                  }
                </strong>
              </div>

              <div>
                <span>Latest prediction date</span>
                <strong>
                  {latestPrediction?.prediction_date?.toDate
                    ? latestPrediction.prediction_date
                        .toDate()
                        .toLocaleDateString("en-MY")
                    : latestPrediction?.prediction_date
                      ? new Date(
                          latestPrediction.prediction_date
                        ).toLocaleDateString("en-MY")
                      : "—"}
                </strong>
              </div>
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
  // REPORTS
  // -------------------------------------

  const renderReports = () => (
    <>
      <AnalystPageHeading
        eyebrow="ANALYTICAL REPORTING"
        title="Reports"
        description="Review available analytical report categories and their current development status."
      />

      <div className="analyst-info-banner">
        <FileText size={20} />
        <span>
          Report generation and PDF exports will be connected to the analytical backend in a later stage.
        </span>
      </div>

      <div className="analyst-report-grid">
        {[
          {
            title: "PCA Analysis Report",
            description: "Principal components and explained variance.",
            icon: BarChart3,
          },
          {
            title: "TOPSIS Ranking Report",
            description: "Comparative facility performance ranking.",
            icon: Activity,
          },
          {
            title: "EPI Performance Report",
            description: "Energy performance index results.",
            icon: Gauge,
          },
          {
            title: "Energy Prediction Report",
            description: "Historical and forecast consumption.",
            icon: TrendingUp,
          },
          {
            title: "Simulation Report",
            description: "Scenario assumptions and outcomes.",
            icon: SlidersHorizontal,
          },
          {
            title: "OCR Review Report",
            description: "Document extraction review status.",
            icon: FileSearch,
          },
        ].map((report) => {
          const Icon = report.icon;

          return (
            <article className="analyst-report-card" key={report.title}>
              <span className="analyst-report-icon">
                <Icon size={23} />
              </span>

              <h3>{report.title}</h3>
              <p>{report.description}</p>

              <span className="analyst-report-status">
                <Clock3 size={14} />
                Backend connection pending
              </span>
            </article>
          );
        })}
      </div>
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
    Reports: renderReports,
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
          {pageContent[activePage]()}
        </div>

        <footer className="analyst-footer">
          EnergyLens Management System
          <span>Analyst Workspace · Preview Version</span>
        </footer>

      </main>
    </div>
  );
}
