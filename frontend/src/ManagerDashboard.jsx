import { useEffect, useMemo, useState } from "react";
import ProfilePage from "./components/ProfilePage";
import ThemeToggle from "./components/ThemeToggle";
import mrLogo from "./assets/mr.logo.png";
import {
  createManagedUser,
  setManagedUserStatus,
  assignUserFacilities,
} from "./services/managerUserService";
import {
  getAllFacilities,
  createFacility,
  updateFacility,
  archiveFacility,
} from "./services/facilityService";
import {
  collection,
  doc,
  getDocs,
  updateDoc,
} from "firebase/firestore";
import { db } from "./firebase/firestore";
import {
  Activity,
  ArrowUpRight,
  Layers,
  Zap,
  Coins,
  Cog,
  Leaf,
  Download,
  RefreshCw,
  CalendarDays,
  BarChart3,
  Bell,
  Building2,
  CheckCircle2,
  ChevronDown,
  Database,
  UserRound,
  Pencil,
  Trash2,
  FileText,
  LayoutDashboard,
  LogOut,
  Plus,
  Search,
  Settings,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X,
  UserCheck,
  UserX,
} from "lucide-react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
} from "recharts";
import "./ManagerDashboard.css";
import {
  getManagerRecordsPage,
  getAllManagerRecordsCount,
  updateManagerRecord,
  deleteManagerRecord,
} from "./services/managerRecordService";
import {
  getManagerEnergyAnalytics,
} from "./services/managerAnalyticsService";
import {
  getRolePermissions,
  saveRolePermissions,
} from "./services/rolePermissionService";
const EMPTY_RECORDS = {};

const EMPTY_FACILITY = {
  facilityName: "",
  facilitySize: "",
  facilityType: "Commercial",
  location: "",
};

const RECORD_CATEGORIES = [
  { key: "Energy Data Entry", label: "Energy Records" },
  { key: "Cost Data Entry", label: "Cost Records" },
  { key: "Operational Data Entry", label: "Operational Records" },
  { key: "Equipment Registration", label: "Equipment Records" },
  { key: "Environmental Data Entry", label: "Environmental Records" },
];

const NAV_ITEMS = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "User Management", icon: Users },
  { label: "Roles & Permissions", icon: ShieldCheck },
  { label: "Facility Management", icon: Building2 },
  { label: "All Records", icon: Database },
  { label: "OCR Management", icon: FileText },
];

function StatCard({ icon: Icon, label, value, note, tone, spark = [18, 25, 21, 32, 28, 39] }) {
  return (
    <article className={`manager-stat-card ${tone}`}>
      <div className="manager-stat-top">
        <span className="manager-stat-icon"><Icon size={19} /></span>
        <span className="manager-stat-label">{label}</span>
        <span className="manager-stat-note">{note}</span>
      </div>
      <strong>{value}</strong>
      <div className="manager-stat-bottom">
        <span>{label === "Total Users" ? "Registered profiles" :
          label === "Active Facilities" ? "Registered facilities" :
          label === "Total Energy" ? "Synthetic master dataset" : "Hourly readings"}</span>
        <span className="manager-stat-spark" aria-hidden="true">
          {spark.map((height, index) => (
            <i key={index} style={{ height: `${height}%` }} />
          ))}
        </span>
      </div>
    </article>
  );
}
function PageHeading({ eyebrow, title, description, action }) {
  return (
    <div className="manager-page-heading">
      <div>
        <span className="manager-eyebrow">{eyebrow}</span>
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action}
    </div>
  );
}

function EmptyState({ icon: Icon = Database, title, description }) {
  return (
    <div className="manager-empty-state">
      <span><Icon size={28} /></span>
      <h3>{title}</h3>
      <p>{description}</p>
    </div>
  );
}

function Modal({ title, onClose, children, className = "" }) {
  return (
    <div className="manager-modal-backdrop" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className={`manager-modal ${className}`} role="dialog" aria-modal="true" aria-label={title}>
        <div className="manager-modal-heading">
          <h2>{title}</h2>
          <button type="button" className="manager-icon-button" onClick={onClose} aria-label="Close">
            <X size={19} />
          </button>
        </div>
        {children}
      </section>
    </div>
  );
}

// Safely display Firestore values in React
function formatRecordValue(value) {
  if (value === null || value === undefined || value === "") {
    return "—";
  }

  // Firestore Timestamp
  if (typeof value?.toDate === "function") {
    return value.toDate().toLocaleString();
  }

  // JavaScript Date
  if (value instanceof Date) {
    return value.toLocaleString();
  }

  // Primitive values
  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return String(value);
  }

  // Arrays and objects
  if (Array.isArray(value)) {
    return value.map(formatRecordValue).join(", ");
  }

  return JSON.stringify(value);
}

export default function ManagerDashboard({
  currentUser,
  onSavePhoto,
  records = EMPTY_RECORDS,
  onUpdateRecord,
  onDeleteRecord,
  onLogout = () => {}
}) {
  const [isProfileMenuOpen, setIsProfileMenuOpen] = useState(false);
  const [activePage, setActivePage] = useState("Overview");
  const [users, setUsers] = useState([]);
  const [usersLoading, setUsersLoading] = useState(true);
  const [usersError, setUsersError] = useState("");
  const [facilities, setFacilities] = useState([]);
  const [facilitiesLoading, setFacilitiesLoading] = useState(true);
  const [facilitiesError, setFacilitiesError] = useState("");
  const [facilitySaving, setFacilitySaving] = useState(false);
  const [facilityPage, setFacilityPage] = useState(1);
  const [facilityTypeFilter, setFacilityTypeFilter] = useState("All");
  const FACILITIES_PER_PAGE = 8;
  const [managedRecords, setManagedRecords] = useState(records || EMPTY_RECORDS);
  const [recordsLoading, setRecordsLoading] = useState(true);
  const [recordsError, setRecordsError] = useState("");
  const [recordSaving, setRecordSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [recordCategory, setRecordCategory] = useState("All");
  const [editingRecord, setEditingRecord] = useState(null);
  const [recordEditValues, setRecordEditValues] = useState({});
  const [recordToDelete, setRecordToDelete] = useState(null);
  const [modal, setModal] = useState("");
  const [notice, setNotice] = useState("");
  const [newUser, setNewUser] = useState({ name: "", email: "", role: "Staff" });
  const [newFacility, setNewFacility] = useState(EMPTY_FACILITY);
  const [editingFacility, setEditingFacility] = useState(null);
  const [userSaving, setUserSaving] = useState(false);
  const [assignmentUser, setAssignmentUser] = useState(null);
  const [selectedFacilityIds, setSelectedFacilityIds] = useState([]);
  const [assignmentSaving, setAssignmentSaving] = useState(false);
  // Role & Permissions management
const [rolePermissions, setRolePermissions] = useState([]);
const [rolesLoading, setRolesLoading] = useState(true);
const [rolesError, setRolesError] = useState("");
const [editingRole, setEditingRole] = useState(null);
const [roleEditDraft, setRoleEditDraft] = useState(null);
const [roleSaving, setRoleSaving] = useState(false);
const [roleNotice, setRoleNotice] = useState("");

    // ========================================
  // MANAGER RECORD PAGINATION
  // ========================================

  // In "All Categories", fetch 2 from each of the five collections
  // (10 total). In a single category, fetch 10 records per page.
  const RECORDS_PER_PAGE = 10;

  const [recordPage, setRecordPage] = useState(1);
  const [recordCounts, setRecordCounts] = useState({});
  const [recordDateRange, setRecordDateRange] = useState("30");
  const [recordsRefreshKey, setRecordsRefreshKey] = useState(0);
  const [lastRecordsRefresh, setLastRecordsRefresh] = useState(null);
  // Manager Energy Analytics
const [energyAnalytics, setEnergyAnalytics] = useState(null);
const [energyAnalyticsLoading, setEnergyAnalyticsLoading] = useState(true);
const [energyAnalyticsError, setEnergyAnalyticsError] = useState("");
const [selectedAnalyticsYear, setSelectedAnalyticsYear] =
  useState(null);
  const [recordCursorHistory, setRecordCursorHistory] = useState([{}]);
  const [hasNextPage, setHasNextPage] = useState(false);


// Current signed-in user's actual profile information
const currentDisplayName =
  currentUser?.displayName ||
  currentUser?.name ||
  currentUser?.fullName ||
  currentUser?.email?.split("@")[0] ||
  "User";

const currentRole = String(
  currentUser?.role || "staff"
).trim();

const currentRoleLabel =
  currentRole.charAt(0).toUpperCase() +
  currentRole.slice(1).toLowerCase();

const currentAvatar = currentDisplayName
  .split(/\s+/)
  .filter(Boolean)
  .slice(0, 2)
  .map((part) => part[0])
  .join("")
  .toUpperCase();


  // Load all user profiles from Firestore, including inactive accounts.
  useEffect(() => {
    let cancelled = false;

    const loadUsers = async () => {
      try {
        const snapshot = await getDocs(
          collection(db, "users")
        );

        const loadedUsers = snapshot.docs.map((userDoc) => {
          const data = userDoc.data();

          return {
            id: userDoc.id,
            name:
              data.displayName ||
              data.name ||
              data.fullName ||
              data.email ||
              "Unnamed user",
            email: data.email || "",
            role: String(data.role || "staff").toLowerCase(),
            status: data.active === true ? "Active" : "Inactive",
            facilityIds: Array.isArray(data.facilityIds)
              ? data.facilityIds
              : [],
          };
        });

        if (!cancelled) {
          setUsers(loadedUsers);
          setUsersError("");
        }
      } catch (error) {
        console.error(
          "Unable to load users from Firestore:",
          error
        );

        if (!cancelled) {
          setUsersError(
            error.message || "Unable to load user accounts."
          );
        }
      } finally {
        if (!cancelled) {
          setUsersLoading(false);
        }
      }
    };

    loadUsers();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load Manager energy analytics
useEffect(() => {
  let cancelled = false;

  async function loadEnergyAnalytics() {
    try {
      setEnergyAnalyticsLoading(true);
      setEnergyAnalyticsError("");

      
const result = await getManagerEnergyAnalytics();

console.log("MANAGER ENERGY ANALYTICS:", result);
console.log("YEARLY CONSUMPTION:", result.yearlyConsumption);
console.table(result.monthlyTrend);

if (!cancelled) {
  setEnergyAnalytics(result);
}

    } catch (error) {
      console.error(
        "Manager energy analytics loading error:",
        error
      );

      if (!cancelled) {
        setEnergyAnalyticsError(
          error.message || "Unable to load energy analytics."
        );
      }
    } finally {
      if (!cancelled) {
        setEnergyAnalyticsLoading(false);
      }
    }
  }

  loadEnergyAnalytics();

  return () => {
    cancelled = true;
  };
}, []);

// Load editable role descriptions from Firestore
useEffect(() => {
  let cancelled = false;

  async function loadRoles() {
    try {
      setRolesLoading(true);
      setRolesError("");

      const data = await getRolePermissions();

      if (!cancelled) {
        setRolePermissions(data);
      }
    } catch (error) {
      if (!cancelled) {
        setRolesError(error.message);
      }
    } finally {
      if (!cancelled) {
        setRolesLoading(false);
      }
    }
  }

  loadRoles();

  return () => {
    cancelled = true;
  };
}, []);


  // Load facilities automatically from Firestore.
  useEffect(() => {
    let cancelled = false;

    const loadFacilities = async () => {
      try {
        setFacilitiesLoading(true);
        setFacilitiesError("");

        const loadedFacilities = await getAllFacilities();

        if (!cancelled) {
          setFacilities(loadedFacilities);
        }
      } catch (error) {
        console.error(
          "Unable to load facilities from Firestore:",
          error
        );

        if (!cancelled) {
          setFacilitiesError(
            error.message || "Unable to load facilities."
          );
        }
      } finally {
        if (!cancelled) {
          setFacilitiesLoading(false);
        }
      }
    };

    loadFacilities();

    return () => {
      cancelled = true;
    };
  }, []);

  // Load total counts without downloading every record.
  useEffect(() => {
    let cancelled = false;

    async function loadRecordCounts() {
      try {
        const counts = await getAllManagerRecordsCount();
        if (!cancelled) setRecordCounts(counts || {});
      } catch (error) {
        console.error("Manager record count loading error:", error);
      }
    }

    loadRecordCounts();
    return () => {
      cancelled = true;
    };
  }, [recordsRefreshKey]);

  // Load only the requested Firestore page.
  useEffect(() => {
    let cancelled = false;

    async function loadManagerRecordsPage() {
      try {
        setRecordsLoading(true);
        setRecordsError("");

        const pageSize = RECORDS_PER_PAGE;

        const cursors = recordCursorHistory[recordPage - 1] || {};

        const result = await getManagerRecordsPage({
          categoryKey: recordCategory,
          pageSize,
          cursors,
        });

        if (cancelled) return;

        const pageRecords = {};
        let moreRecords = false;

        Object.entries(result || {}).forEach(([category, page]) => {
          pageRecords[category] = page.records || [];
          if (page.hasMore) moreRecords = true;
        });

        setManagedRecords(pageRecords);
        setHasNextPage(moreRecords);
        setLastRecordsRefresh(new Date());
      } catch (error) {
        console.error("Manager records loading error:", error);
        if (!cancelled) {
          setRecordsError(
            error.message || "Unable to load records from Firestore."
          );
        }
      } finally {
        if (!cancelled) setRecordsLoading(false);
      }
    }

    loadManagerRecordsPage();

    return () => {
      cancelled = true;
    };
  }, [recordCategory, recordPage, recordCursorHistory, recordsRefreshKey]);

  const allRecords = useMemo(
    () =>
      Object.entries(managedRecords || {}).flatMap(([category, items]) =>
        (Array.isArray(items) ? items : []).map((item) => ({
          ...item,
          category,
        }))
      ),
    [managedRecords]
  );

  const filteredUsers = users.filter((user) =>
    `${user.name} ${user.email} ${user.role}`.toLowerCase().includes(searchTerm.toLowerCase())
  );
  
const filteredFacilities = facilities.filter((facility) => {
  const matchesSearch = [
    facility.facilityName,
    facility.facilityType,
    facility.location,
  ]
    .join(" ")
    .toLowerCase()
    .includes(searchTerm.toLowerCase());

  const matchesType =
    facilityTypeFilter === "All" ||
    String(facility.facilityType || "Other") === facilityTypeFilter;

  return matchesSearch && matchesType;
});

  // Search and date filtering are intentionally scoped to the currently
  // loaded Firestore page. Global counts remain aggregate counts from Firestore.
  const filteredRecords = allRecords.filter((record) => {
    const matchesSearch = Object.values(record).some((value) =>
      String(value ?? "").toLowerCase().includes(searchTerm.toLowerCase())
    );

    if (!matchesSearch || recordDateRange === "all") return matchesSearch;

    const rawDate = record.savedAt || record.createdAt || record.created_at || record.record_date;
    let recordDate = null;
    if (rawDate && typeof rawDate.toDate === "function") {
      recordDate = rawDate.toDate();
    } else if (rawDate instanceof Date) {
      recordDate = rawDate;
    } else if (typeof rawDate === "number") {
      recordDate = new Date(rawDate);
    } else if (rawDate) {
      const parsed = new Date(rawDate);
      if (!Number.isNaN(parsed.getTime())) recordDate = parsed;
    }

    if (!recordDate || Number.isNaN(recordDate.getTime())) return false;
    const days = Number(recordDateRange);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    return recordDate >= cutoff && recordDate <= new Date();
  });

  const totalRecordCount =
    recordCategory === "All"
      ? Object.values(recordCounts).reduce(
          (sum, count) => sum + Number(count || 0),
          0
        )
      : Number(recordCounts[recordCategory] || 0);

  const totalAllRecordsCount = Object.values(recordCounts).reduce(
    (sum, count) => sum + Number(count || 0),
    0
  );

  const recordsPerPageTotal =
    recordCategory === "All"
      ? RECORDS_PER_PAGE * RECORD_CATEGORIES.length
      : RECORDS_PER_PAGE;

  const cumulativeRecordsLoaded = Math.min(
    (recordPage - 1) * recordsPerPageTotal + allRecords.length,
    totalRecordCount
  );

  const changeRecordCategory = (categoryKey) => {
    setRecordCategory(categoryKey);
    setRecordPage(1);
    setRecordCursorHistory([{}]);
    setSearchTerm("");
  };

  const refreshManagerRecords = () => {
    setRecordPage(1);
    setRecordCursorHistory([{}]);
    setRecordsRefreshKey((key) => key + 1);
  };

  const exportVisibleRecords = () => {
    if (!filteredRecords.length) {
      showNotice("There are no visible records to export.");
      return;
    }

    const columns = [
      ["Category", (record) => getRecordCategoryLabel(record.category)],
      ["Facility / Equipment", (record) => record.facility || record.facility_name || record.equipment_name || record.building_name || ""],
      ["Record Date", (record) => record.record_date],
      ["Submitted", (record) => record.savedAt || record.createdAt || record.created_at || ""],
      ["Record ID", (record) => record.id || ""],
      ["Firestore Collection", (record) => record.firestoreCollection || ""],
    ];
    const csvCell = (value) => {
      let text = "";
      if (value && typeof value.toDate === "function") text = value.toDate().toISOString();
      else if (value instanceof Date) text = value.toISOString();
      else if (value && typeof value === "object") text = JSON.stringify(value);
      else text = String(value ?? "");
      return `"${text.replace(/"/g, '""')}"`;
    };
    const csv = [
      columns.map(([label]) => csvCell(label)).join(","),
      ...filteredRecords.map((record) => columns.map(([, getter]) => csvCell(getter(record))).join(",")),
    ].join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `energylens-records-page-${recordPage}.csv`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showNotice(`Exported ${filteredRecords.length} visible records from this page.`);
  };

  const goToNextRecordPage = async () => {
    if (!hasNextPage || recordsLoading) return;

    try {
      const pageSize = RECORDS_PER_PAGE;

      const currentCursors =
        recordCursorHistory[recordPage - 1] || {};

      const result = await getManagerRecordsPage({
        categoryKey: recordCategory,
        pageSize,
        cursors: currentCursors,
      });

      const nextCursors = {};
      Object.entries(result || {}).forEach(([category, page]) => {
        if (page.cursor) nextCursors[category] = page.cursor;
      });

      setRecordCursorHistory((history) => [
        ...history.slice(0, recordPage),
        nextCursors,
      ]);
      setRecordPage((page) => page + 1);
    } catch (error) {
      console.error("Unable to prepare next record page:", error);
      showNotice(error.message || "Unable to load the next page.");
    }
  };

  const goToPreviousRecordPage = () => {
    if (recordPage <= 1 || recordsLoading) return;
    setRecordPage((page) => page - 1);
  };

  const showNotice = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 3200);
  };

  
const addUser = async (event) => {
  event.preventDefault();

  if (currentUser?.role !== "manager") {
    showNotice("Only Managers can create user accounts.");
    return;
  }

  if (!newUser.name.trim() || !newUser.email.trim()) {
    showNotice("Please complete all user information.");
    return;
  }

  try {
    setUserSaving(true);

    const result = await createManagedUser({
      name: newUser.name,
      email: newUser.email,
      role: newUser.role,
    });

    const newProfile = {
      id: result.uid,
      name: result.displayName,
      email: result.email,
      role: result.role,
      status: "Active",
    };

    setUsers((current) => [
      ...current.filter((user) => user.id !== result.uid),
      newProfile,
    ]);

    setNewUser({
      name: "",
      email: "",
      role: "Staff",
    });

    setModal("");

    if (result.emailSent) {
      showNotice(
        "User account created successfully. Password-reset email sent."
      );
    } else {
      showNotice(
        "Account created, but the password-reset email failed. You can resend it."
      );
    }
  } catch (error) {
    console.error("Unable to create user:", error);

    showNotice(
      error.message || "Unable to create user account."
    );
  } finally {
    setUserSaving(false);
  }
};


const addFacility = async (event) => {
  event.preventDefault();

  if (currentUser?.role !== "manager") {
    showNotice("Only Managers can create facilities.");
    return;
  }

  try {
    setFacilitySaving(true);

    const facilityData = {
      facilityName: newFacility.facilityName.trim(),
      facilitySize: Number(newFacility.facilitySize),
      facilityType: newFacility.facilityType,
      location: newFacility.location.trim(),
    };

    if (!facilityData.facilityName || !facilityData.location) {
      throw new Error("Please complete all facility fields.");
    }

    const facilityId = await createFacility(
      facilityData,
      currentUser
    );

    setFacilities((current) => [
      ...current,
      {
        ...facilityData,
        facilityId,
        active: true,
      },
    ].sort((a, b) =>
      a.facilityName.localeCompare(b.facilityName)
    ));

    setNewFacility(EMPTY_FACILITY);
    setModal("");
    showNotice("Facility successfully saved to Firestore.");
  } catch (error) {
    console.error("Unable to create facility:", error);
    showNotice(error.message || "Unable to create facility.");
  } finally {
    setFacilitySaving(false);
  }
};

const saveFacilityEdit = async (event) => {
  event.preventDefault();

  if (!editingFacility) return;

  try {
    setFacilitySaving(true);

    const facilityData = {
      facilityName: newFacility.facilityName.trim(),
      facilitySize: Number(newFacility.facilitySize),
      facilityType: newFacility.facilityType,
      location: newFacility.location.trim(),
    };

    await updateFacility(
      editingFacility.facilityId,
      facilityData,
      currentUser
    );

    setFacilities((current) =>
      current.map((facility) =>
        facility.facilityId === editingFacility.facilityId
          ? { ...facility, ...facilityData }
          : facility
      ).sort((a, b) =>
        a.facilityName.localeCompare(b.facilityName)
      )
    );

    setEditingFacility(null);
    setNewFacility(EMPTY_FACILITY);
    setModal("");
    showNotice("Facility successfully updated.");
  } catch (error) {
    console.error("Unable to update facility:", error);
    showNotice(error.message || "Unable to update facility.");
  } finally {
    setFacilitySaving(false);
  }
};


// ARCHIVE FACILITY IN FIRESTORE
const handleArchiveFacility = async (facility) => {
  if (currentUser?.role !== "manager") {
    showNotice("Only Managers can archive facilities.");
    return;
  }

  if (!facility?.facilityId) {
    showNotice("Invalid facility ID.");
    return;
  }

  const confirmed = window.confirm(
    `Are you sure you want to archive "${facility.facilityName}"?`
  );

  if (!confirmed) return;

  try {
    setFacilitySaving(true);

    await archiveFacility(
      facility.facilityId,
      currentUser
    );

    // Remove archived facility from active facility list.
    setFacilities((current) =>
      current.filter(
        (item) => item.facilityId !== facility.facilityId
      )
    );

    showNotice(
      `${facility.facilityName} archived successfully.`
    );

  } catch (error) {
    console.error("Unable to archive facility:", error);

    showNotice(
      error.message || "Unable to archive facility."
    );

  } finally {
    setFacilitySaving(false);
  }
};



const toggleUserStatus = async (id) => {
  const user = users.find((item) => item.id === id);

  if (!user) return;

  if (String(id).startsWith("demo-")) {
    showNotice("Demo users cannot be managed as real accounts.");
    return;
  }

  const nextActive = user.status !== "Active";

  try {
    setUserSaving(true);

    await setManagedUserStatus(id, nextActive);

    setUsers((current) =>
      current.map((item) =>
        item.id === id
          ? {
              ...item,
              status: nextActive ? "Active" : "Inactive",
            }
          : item
      )
    );

    showNotice(
      nextActive
        ? "User activated successfully."
        : "User deactivated successfully."
    );

  } catch (error) {
    console.error("Unable to update user status:", error);

    showNotice(
      error.message || "Unable to update user status."
    );
  } finally {
    setUserSaving(false);
  }
};


const openFacilityEditor = (facility) => {
  setEditingFacility(facility);

  setNewFacility({
    facilityName: facility.facilityName || "",
    facilitySize: String(facility.facilitySize ?? ""),
    facilityType: facility.facilityType || "Commercial",
    location: facility.location || "",
  });

  setModal("facility");
};

  const updateUserRole = async (id, role) => {
    if (String(id).startsWith("demo-")) {
      setUsers((current) => current.map((user) =>
        user.id === id ? { ...user, role: role.toLowerCase() } : user
      ));
      showNotice("Preview user role updated locally; no Firebase profile was changed.");
      return;
    }

    try {
      await updateDoc(doc(db, "users", id), { role: role.toLowerCase() });
      setUsers((current) => current.map((user) =>
        user.id === id ? { ...user, role: role.toLowerCase() } : user
      ));
      showNotice("User role updated successfully.");
    } catch (error) {
      console.error("Unable to update user role:", error);
      showNotice(error.message || "Unable to update user role.");
    }
  };


const openFacilityAssignment = (user) => {
  if (!["staff", "analyst"].includes(user.role)) {
    showNotice(
      "Only Staff and Analysts can receive facility assignments."
    );
    return;
  }

  setAssignmentUser(user);
  setSelectedFacilityIds(
    Array.isArray(user.facilityIds)
      ? user.facilityIds
      : []
  );
  setModal("assignFacilities");
};

const saveFacilityAssignments = async (event) => {
  event.preventDefault();

  if (!assignmentUser) return;

  try {
    setAssignmentSaving(true);

    const savedIds = await assignUserFacilities(
      assignmentUser.id,
      selectedFacilityIds
    );

    setUsers((current) =>
      current.map((user) =>
        user.id === assignmentUser.id
          ? { ...user, facilityIds: savedIds }
          : user
      )
    );

    setModal("");
    setAssignmentUser(null);

    showNotice("Facility assignments saved successfully.");
  } catch (error) {
    console.error("Unable to save facility assignments:", error);

    showNotice(
      error.message || "Unable to save facility assignments."
    );
  } finally {
    setAssignmentSaving(false);
  }
};


  
const openRecordEditor = (record) => {
  const editableFields = Object.fromEntries(
    Object.entries(record)
      .filter(([key, value]) =>
        ![
          // System identifiers
          "id",
          "savedAt",
          "updatedAt",
          "createdAt",
          "created_at",
          "updated_at",

          // Audit fields
          "created_by",
          "updated_by",

          // Manager metadata
          "category",
          "firestoreCollection",

          // Test data metadata
          "is_test_data",
          "dataOrigin",
          "sourceFile",
        ].includes(key) &&

        // Protect primary keys and foreign keys
        !key.endsWith("_id") &&
        !key.endsWith("Id") &&
        !key.endsWith("Ref") &&
        !key.endsWith("_ref") &&

        // Only allow simple editable values
        (value === null ||
          ["string", "number", "boolean"].includes(typeof value))
      )
      .map(([key, value]) => [key, value ?? ""])
  );

  setEditingRecord(record);
  setRecordEditValues(editableFields);
};


  const saveRecordEdit = async (event) => {
  event.preventDefault();

  if (!editingRecord) return;

  try {
    setRecordSaving(true);

    const updatedFields = Object.fromEntries(
      Object.entries(recordEditValues).map(([key, value]) => {
        const originalValue = editingRecord[key];

        if (typeof originalValue === "number" && value !== "") {
          return [key, Number(value)];
        }

        if (typeof originalValue === "boolean") {
          return [key, value === "true"];
        }

        return [key, value];
      })
    );

    await updateManagerRecord(
      editingRecord.firestoreCollection,
      editingRecord.id,
      updatedFields
    );

    setManagedRecords((current) => ({
      ...current,
      [editingRecord.category]: (
        current[editingRecord.category] || []
      ).map((item) =>
        item.id === editingRecord.id
          ? { ...item, ...updatedFields }
          : item
      ),
    }));

    setEditingRecord(null);
    setRecordEditValues({});

    showNotice("Record successfully updated in Firebase.");
  } catch (error) {
    console.error("Record update failed:", error);
    showNotice(error.message || "Unable to update record.");
  } finally {
    setRecordSaving(false);
  }
};

const confirmDeleteRecord = async () => {
  if (!recordToDelete) return;

  try {
    setRecordSaving(true);

    await deleteManagerRecord(
      recordToDelete.firestoreCollection,
      recordToDelete.id
    );

    setManagedRecords((current) => ({
      ...current,
      [recordToDelete.category]: (
        current[recordToDelete.category] || []
      ).filter(
        (item) => item.id !== recordToDelete.id
      ),
    }));

    setRecordCounts((current) => ({
      ...current,
      [recordToDelete.category]: Math.max(
        0,
        Number(current[recordToDelete.category] || 0) - 1
      ),
    }));

    setRecordToDelete(null);

    showNotice("Record successfully deleted from Firestore.");
  } catch (error) {
    console.error("Record deletion failed:", error);
    showNotice(error.message || "Unable to delete record.");
  } finally {
    setRecordSaving(false);
  }
};

  const getRecordCategoryLabel = (category) =>
    RECORD_CATEGORIES.find((item) => item.key === category)?.label || category.replace(" Data Entry", " Records");

  const getRecordFieldLabel = (field) => field
    .replace(/_/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());

  const renderOverview = () => {
    const analyticsYear =
      selectedAnalyticsYear ?? energyAnalytics?.selectedYear;

    const monthlyTrend = analyticsYear
      ? energyAnalytics?.monthlyTrendsByYear?.[analyticsYear] || []
      : [];

    const facilityDistribution = energyAnalytics?.facilityDistribution || [];
    const totalReadings = Number(energyAnalytics?.recordCount || 0);
    const energyChartColors = [
      "#2878E8", "#16A6A0", "#D94F83", "#E9A23B", "#8055D8",
      "#5367D8", "#35A779", "#D66BA0", "#94A3B8", "#5B8DEF",
      "#C084FC", "#F97373",
    ];

    const formatKwh = (value) =>
      Number(value || 0).toLocaleString(undefined, {
        maximumFractionDigits: 0,
      });

    const facilitySizeData = facilities
      .map((facility) => ({
        name: facility.facilityName || "Unnamed facility",
        size: Number(String(facility.facilitySize ?? "").replace(/,/g, "")),
      }))
      .filter((facility) => Number.isFinite(facility.size) && facility.size > 0)
      .sort((a, b) => b.size - a.size);

    return (
      <div className="manager-overview">
        <div className="manager-analytics-heading manager-overview-title">
          <div>
            <h2>Energy Performance Analytics</h2>
            <p>Monthly electricity consumption and portfolio activity across registered facilities.</p>
          </div>

          {energyAnalytics?.availableYears?.length > 0 && (
            <div className="manager-year-selector">
              <span>Reporting year</span>
              <select
                value={analyticsYear || ""}
                onChange={(event) => setSelectedAnalyticsYear(Number(event.target.value))}
                aria-label="Select energy reporting year"
              >
                {energyAnalytics.availableYears.map((year) => (
                  <option key={year} value={year}>{year}</option>
                ))}
              </select>
            </div>
          )}
        </div>

        {energyAnalyticsError && (
          <div className="manager-error-message" role="alert">{energyAnalyticsError}</div>
        )}

        <div className="manager-stats-grid manager-overview-kpis">
          <StatCard
            icon={Users}
            label="Total Users"
            value={usersLoading ? "…" : users.length.toLocaleString()}
            note=""
            tone="blue"
            spark={[28, 40, 34, 52, 45, 67, 61, 82]}
          />
          <StatCard
            icon={Building2}
            label="Active Facilities"
            value={facilitiesLoading ? "…" : facilities.length.toLocaleString()}
            note=""
            tone="green"
            spark={[30, 42, 38, 55, 62, 58, 76, 90]}
          />
          <StatCard
            icon={Activity}
            label="Total Energy Consumption"
            value={energyAnalyticsLoading ? "…" : `${formatKwh(energyAnalytics?.totalEnergyKwh)} kWh`}
            note=""
            tone="purple"
            spark={[25, 32, 45, 39, 57, 62, 70, 88]}
          />
          <StatCard
            icon={Database}
            label="Energy Records"
            value={energyAnalyticsLoading ? "…" : totalReadings.toLocaleString()}
            note=""
            tone="orange"
            spark={[35, 48, 42, 57, 51, 68, 73, 86]}
          />
        </div>

        <div className="manager-chart-grid manager-overview-primary-grid">
          <section className="manager-card manager-chart-card manager-chart-wide">
            <div className="manager-chart-heading">
              <div>
      
                <h3>Energy Consumption Trend (kWh) · {analyticsYear || "—"}</h3>
                <p>Monthly electricity consumption aggregated from hourly readings.</p>
              </div>
              <span className="manager-chart-icon blue"><Activity size={20} /></span>
            </div>

            <div className="manager-chart-summary">
              <strong>
                {energyAnalyticsLoading ? "…" : `${formatKwh(
                  energyAnalytics?.yearlyConsumptionByYear?.[analyticsYear]
                )} kWh`}
              </strong>
              <span>Yearly consumption</span>
            </div>

            <div className="manager-chart-container">
              {energyAnalyticsLoading ? (
                <div className="manager-chart-empty">Loading energy analytics…</div>
              ) : monthlyTrend.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={monthlyTrend} margin={{ top: 18, right: 14, left: 0, bottom: 4 }}>
                    <CartesianGrid strokeDasharray="3 5" vertical={false} stroke="#E8EEF7" />
                    <XAxis dataKey="month" tick={{ fill: "#718096", fontSize: 10 }} axisLine={false} tickLine={false} tickMargin={10} />
                    <YAxis
                      tick={{ fill: "#8A99AB", fontSize: 10 }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(value) => Number(value).toLocaleString()}
                      width={54}
                    />
                    <Tooltip
                      formatter={(value) => [`${Number(value).toLocaleString()} kWh`, "Consumption"]}
                      contentStyle={{ borderRadius: 10, border: "1px solid #E5EDF6", boxShadow: "0 8px 24px #17365d12", fontSize: 12 }}
                    />
                    <Line
                      type="monotone"
                      dataKey="consumption"
                      name="Energy consumption"
                      stroke="#2874E8"
                      strokeWidth={3}
                      dot={{ r: 3.5, fill: "#FFFFFF", stroke: "#2874E8", strokeWidth: 2 }}
                      activeDot={{ r: 6, fill: "#2874E8", stroke: "#FFFFFF", strokeWidth: 2 }}
                      connectNulls={false}
                    />
                  </LineChart>
                </ResponsiveContainer>
              ) : (
                <div className="manager-chart-empty">No monthly energy readings are available for the selected year.</div>
              )}
            </div>

            <div className="manager-chart-footer manager-energy-chart-footer">
              <div>
                <span className="manager-chart-legend-dot" style={{ background: "#2874E8" }} />
                <span>Electricity consumption</span>
                <strong>kWh</strong>
              </div>
            </div>
          </section>

          <section className="manager-card manager-chart-card manager-distribution-card">
            <div className="manager-chart-heading">
              <div>
                
                <h3>Facility Type Distribution</h3>
                <p>{totalReadings.toLocaleString()} hourly energy readings by facility type.</p>
              </div>
              <span className="manager-chart-icon blue"><Building2 size={20} /></span>
            </div>

            <div className="manager-distribution-layout">
              <div className="manager-donut-wrap">
                <div className="manager-donut-container">
                  {energyAnalyticsLoading ? (
                    <div className="manager-chart-empty">Loading distribution…</div>
                  ) : facilityDistribution.length > 0 ? (
                    <>
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={facilityDistribution}
                            dataKey="records"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius="59%"
                            outerRadius="84%"
                            paddingAngle={2}
                            stroke="none"
                          >
                            {facilityDistribution.map((entry, index) => (
                              <Cell key={entry.name} fill={energyChartColors[index % energyChartColors.length]} />
                            ))}
                          </Pie>
                          <Tooltip
                            formatter={(value) => [Number(value).toLocaleString(), "Hourly readings"]}
                            contentStyle={{ borderRadius: 10, border: "1px solid #E5EDF6", fontSize: 12 }}
                          />
                        </PieChart>
                      </ResponsiveContainer>
                      <div className="manager-donut-center">
                        <strong>{totalReadings.toLocaleString()}</strong>
                        <span>Readings</span>
                      </div>
                    </>
                  ) : (
                    <div className="manager-chart-empty">No facility type information is available.</div>
                  )}
                </div>
              </div>

              <div className="manager-facility-legend-box">
                <div className="manager-facility-legend">
                  {facilityDistribution.map((item, index) => {
                    const percentage = totalReadings > 0
                      ? (Number(item.records || 0) / totalReadings) * 100
                      : 0;
                    return (
                      <div className="manager-facility-legend-item" key={item.name}>
                        <span
                          className="manager-chart-legend-dot"
                          style={{ background: energyChartColors[index % energyChartColors.length] }}
                        />
                        <span className="manager-facility-legend-name" title={item.name}>{item.name}</span>
                        <strong>
                          {Number(item.records || 0).toLocaleString()}
                          <small>({percentage.toFixed(1)}%)</small>
                        </strong>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
            <p className="manager-footnote manager-chart-note">Counts represent hourly energy records, not unique facilities.</p>
          </section>
        </div>

        <div className="manager-overview-bottom-grid">

          <section className="manager-card manager-management-section">
            <div className="manager-chart-heading">
              <div>
                
                <h3>System Management</h3>
                <p>Quick access to administration modules.</p>
              </div>
              <SlidersHorizontal size={19} color="#397EB8" />
            </div>
            <div className="manager-module-grid">
              {[
                { title: "User Management", description: "Manage accounts and access.", icon: Users },
                { title: "Facility Management", description: "Manage registered facilities.", icon: Building2 },
                { title: "Roles & Permissions", description: "Review role permissions.", icon: ShieldCheck },
                { title: "OCR Management", description: "Manage document processing.", icon: FileText },
              ].map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.title}
                    type="button"
                    className="manager-module-card"
                    onClick={() => { setActivePage(item.title); setSearchTerm(""); }}
                  >
                    <span className="manager-module-icon"><Icon size={19} /></span>
                    <span className="manager-module-copy"><strong>{item.title}</strong><small>{item.description}</small></span>
                    <ArrowUpRight size={16} />
                  </button>
                );
              })}
            </div>
          </section>
        </div>
      </div>
    );
  };


 
const renderUsers = () => {
  // Calculate statistics from actual Firebase data.
  const totalUsers = users.length;

  const activeUsers = users.filter(
    (user) => user.status === "Active"
  ).length;

  const inactiveUsers = totalUsers - activeUsers;

  const roleLabels = {
    manager: "Manager",
    analyst: "Analyst",
    staff: "Staff",
    stakeholder: "Stakeholder",
  };

  const roleColors = [
  "#123B63",
  "#205B96",
  "#347FC4",
  "#91BCEB",
];

  const roleDistribution = Object.keys(roleLabels).map(
    (role) => ({
      name: roleLabels[role],
      value: users.filter(
        (user) => user.role?.toLowerCase() === role
      ).length,
    })
  );

  const facilityAssignmentCount = users.reduce(
    (total, user) =>
      total + (user.facilityIds?.length || 0),
    0
  );

  const facilityBreakdown = facilities.map((facility) => {
    const facilityId =
      facility.id ||
      facility.facilityId ||
      facility.facility_id;

    return {
      name:
        facility.facilityName ||
        facility.name ||
        facilityId,
      assignedUsers: users.filter((user) =>
        (user.facilityIds || []).includes(facilityId)
      ).length,
    };
  }).filter((item) => item.name);

  const activePercentage = totalUsers
    ? (activeUsers / totalUsers) * 100
    : 0;

  const analyticsColors = [
  "#123B63",
  "#205B96",
  "#347FC4",
  "#91BCEB",
];

  return (
    <div className="manager-users-page">

      {/* PAGE HEADER */}
      <PageHeading
        eyebrow="ACCESS ADMINISTRATION"
        title="User Management"
        description="Manage registered users, roles, facility assignments and account access."
        action={
          <button
            className="manager-primary-button"
            type="button"
            onClick={() => setModal("user")}
          >
            <Plus size={18} />
            Add User
          </button>
        }
      />

      {/* KPI CARDS */}
      <div className="manager-user-kpi-grid">

        <article className="manager-user-kpi blue">
          <div className="manager-user-kpi-top">
            <span>Total Registered Users</span>
            <Users size={21} />
          </div>
          <strong>{usersLoading ? "—" : totalUsers.toLocaleString()}</strong>
          <small>All registered profiles</small>
        </article>

        <article className="manager-user-kpi green">
          <div className="manager-user-kpi-top">
            <span>Active Accounts</span>
            <UserCheck size={21} />
          </div>
          <strong>{usersLoading ? "—" : activeUsers.toLocaleString()}</strong>
          <small>
            {activePercentage.toFixed(1)}% of registered users
          </small>
        </article>

        <article className="manager-user-kpi purple">
          <div className="manager-user-kpi-top">
            <span>Facility Assignments</span>
            <Building2 size={21} />
          </div>
          <strong>
            {usersLoading ? "—" : facilityAssignmentCount.toLocaleString()}
          </strong>
          <small>Total user-to-facility assignments</small>
        </article>

        <article className="manager-user-kpi orange">
          <div className="manager-user-kpi-top">
            <span>Inactive Accounts</span>
            <UserX size={21} />
          </div>
          <strong>{usersLoading ? "—" : inactiveUsers.toLocaleString()}</strong>
          <small>Accounts currently inactive</small>
        </article>

      </div>

      {/* ANALYTICS */}
      <div className="manager-user-analytics-grid">

        {/* ROLE DISTRIBUTION */}
        <section className="manager-card manager-user-analytics-card">
          <div className="manager-user-section-heading">
            <div>
              <span>ACCESS CONTROL</span>
              <h2>User Roles & Permission Coverage</h2>
              <p>Distribution of registered users across system roles.</p>
            </div>
            <ShieldCheck size={21} />
          </div>

          <div className="manager-user-role-chart">

            {usersLoading ? (
              <div className="manager-chart-empty">
                Loading user analytics...
              </div>
            ) : totalUsers > 0 ? (
              <>
                <div className="manager-user-donut">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={roleDistribution}
                        dataKey="value"
                        nameKey="name"
                        innerRadius="62%"
                        outerRadius="85%"
                        paddingAngle={4}
                        stroke="none"
                      >
                        {roleDistribution.map((entry, index) => (
                          <Cell
                            key={entry.name}
                            fill={analyticsColors[index]}
                          />
                        ))}
                      </Pie>

                      <Tooltip
                        formatter={(value) => [
                          value,
                          "Users",
                        ]}
                      />
                    </PieChart>
                  </ResponsiveContainer>

                  <div className="manager-user-donut-center">
                    <strong>{totalUsers}</strong>
                    <span>Users</span>
                  </div>
                </div>

                <div className="manager-user-role-legend">
                  {roleDistribution.map((item, index) => (
                    <div key={item.name}>
                      <span
                        className="manager-user-legend-dot"
                        style={{
                          background: analyticsColors[index],
                        }}
                      />
                      <span>{item.name}</span>
                      <strong>{item.value}</strong>
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div className="manager-chart-empty">
                No registered users available.
              </div>
            )}

          </div>
        </section>

        {/* FACILITY ASSIGNMENTS */}
        <section className="manager-card manager-user-analytics-card">
          <div className="manager-user-section-heading">
            <div>
              <span>FACILITY ACCESS</span>
              <h2>Facility Assignment Breakdown</h2>
              <p>Number of users assigned to each facility.</p>
            </div>
            <Building2 size={21} />
          </div>

          <div className="manager-user-facility-chart">
            {usersLoading || facilitiesLoading ? (
              <div className="manager-chart-empty">
                Loading facility assignments...
              </div>
            ) : facilityBreakdown.length > 0 ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={facilityBreakdown}
                  margin={{
                    top: 10,
                    right: 12,
                    left: -15,
                    bottom: 35,
                  }}
                  barCategoryGap="30%"
                >
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="#E9EFF6"
                  />

                  <XAxis
                    dataKey="name"
                    interval={0}
                    angle={-25}
                    textAnchor="end"
                    tick={{
                      fill: "#718096",
                      fontSize: 10,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <YAxis
                    allowDecimals={false}
                    tick={{
                      fill: "#8794A6",
                      fontSize: 11,
                    }}
                    axisLine={false}
                    tickLine={false}
                  />

                  <Tooltip
                    formatter={(value) => [
                      value,
                      "Assigned users",
                    ]}
                  />

                  <Bar
                    dataKey="assignedUsers"
                    name="Assigned users"
                    radius={[5, 5, 0, 0]}
                    maxBarSize={38}
                  >
                    {facilityBreakdown.map((item, index) => (
                      <Cell
                        key={item.name}
                        fill={
                          analyticsColors[
                            index % analyticsColors.length
                          ]
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            ) : (
              <div className="manager-chart-empty">
                No facility assignment data available.
              </div>
            )}
          </div>
        </section>

      </div>

      {/* USER DIRECTORY + SECURITY SUMMARY */}
      <div className="manager-user-bottom-grid">

        {/* USER DIRECTORY */}
        <section className="manager-card manager-user-directory">

          <div className="manager-user-directory-heading">
            <div>
              
              <h2>System Users & Access Matrix</h2>
              <p>
                Manage registered accounts and their access permissions.
              </p>
            </div>

            <button
              className="manager-primary-button"
              type="button"
              onClick={() => setModal("user")}
            >
              <Plus size={17} />
              Add User
            </button>
          </div>

          <div className="manager-table-toolbar">
            <div>
              <h2>Registered Users</h2>
              <p>{filteredUsers.length} matching profiles</p>
            </div>

            <label className="manager-search">
              <Search size={17} />
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search users..."
              />
            </label>
          </div>

          {usersLoading && (
            <p className="manager-footnote">
              Loading user accounts from Firebase...
            </p>
          )}

          {usersError && (
            <p className="manager-footnote" role="alert">
              {usersError}
            </p>
          )}

          <div className="manager-table-wrap">
            <table className="manager-table manager-user-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Email</th>
                  <th>Role</th>
                  <th>Facilities</th>
                  <th>Status</th>
                  <th>Actions</th>
                </tr>
              </thead>

              <tbody>
                {filteredUsers.map((user) => (
                  <tr key={user.id}>
                    <td>
                      <strong>{user.name || "Unnamed User"}</strong>
                    </td>

                    <td>{user.email || "—"}</td>

                    <td>
                      <select
                        className="manager-role-select"
                        value={user.role}
                        onChange={(event) =>
                          updateUserRole(user.id, event.target.value)
                        }
                      >
                        <option value="manager">Manager</option>
                        <option value="analyst">Analyst</option>
                        <option value="staff">Staff</option>
                        <option value="stakeholder">Stakeholder</option>
                      </select>
                    </td>

                    <td>
                      {["staff", "analyst"].includes(user.role) ? (
                        <button
                          type="button"
                          className="manager-text-button"
                          onClick={() => openFacilityAssignment(user)}
                        >
                          Assign ({user.facilityIds?.length || 0})
                        </button>
                      ) : (
                        <span className="manager-footnote">
                          Not applicable
                        </span>
                      )}
                    </td>

                    <td>
                      <span
                        className={`manager-status-pill ${
                          user.status === "Active"
                            ? "active"
                            : "inactive"
                        }`}
                      >
                        {user.status}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="manager-text-button"
                        onClick={() => toggleUserStatus(user.id)}
                      >
                        {user.status === "Active"
                          ? "Deactivate"
                          : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {!usersLoading && filteredUsers.length === 0 && (
              <EmptyState
                icon={Users}
                title="No users found"
                description="Try another search term."
              />
            )}
          </div>
        </section>

        {/* SECURITY SUMMARY */}
        <aside className="manager-card manager-user-security-card">

          <div className="manager-user-section-heading">
            <div>
              
              <h2>Role & Security Summary</h2>
              <p>Current account status overview.</p>
            </div>
            <ShieldCheck size={21} />
          </div>

          <div className="manager-user-security-stat">
            <span>Active accounts</span>
            <strong>{activeUsers}</strong>
          </div>

          <div className="manager-user-security-stat">
            <span>Inactive accounts</span>
            <strong>{inactiveUsers}</strong>
          </div>

          <div className="manager-user-security-stat">
            <span>Registered roles</span>
            <strong>
              {roleDistribution.filter((item) => item.value > 0).length}
            </strong>
          </div>

          <div className="manager-user-security-stat">
            <span>Facility assignments</span>
            <strong>{facilityAssignmentCount}</strong>
          </div>

        </aside>

      </div>

    </div>
  );
};


const renderRoles = () => (
  <>
    <PageHeading
      eyebrow="ACCESS CONTROL"
      title="Roles & Permissions"
      description="Manage role descriptions and permission information across EnergyLens."
    />

    {roleNotice && (
      <div className="manager-role-notice">
        {roleNotice}
      </div>
    )}

    {rolesError && (
      <div className="manager-error-message" role="alert">
        {rolesError}
      </div>
    )}

    {rolesLoading ? (
      <section className="manager-card">
        <p>Loading role permissions...</p>
      </section>
    ) : (
      <div className="manager-role-grid">
        {rolePermissions.map((item) => {
          const isEditing = editingRole === item.role;

          return (
            <article
              className="manager-card manager-role-card"
              key={item.role}
            >
              <div className="manager-role-title">
                <span
                  className={`manager-role-symbol ${item.role.toLowerCase()}`}
                >
                  <ShieldCheck size={22} />
                </span>

                <div className="manager-role-heading-content">
                  <h2>{item.role}</h2>
                  {isEditing ? (
                    <textarea
                      className="manager-role-input"
                      value={roleEditDraft.description}
                      onChange={(event) =>
                        setRoleEditDraft((previous) => ({
                          ...previous,
                          description: event.target.value,
                        }))
                      }
                      rows={2}
                      placeholder="Enter role description"
                    />
                  ) : (
                    <p>{item.description}</p>
                  )}
                </div>

                {!isEditing && (
                  <button
                    type="button"
                    className="manager-role-edit-button"
                    onClick={() => {
                      setRoleNotice("");
                      setRolesError("");
                      setEditingRole(item.role);
                      setRoleEditDraft({
                        ...item,
                        permissions: [...item.permissions],
                      });
                    }}
                  >
                    <Pencil size={16} />
                    Edit
                  </button>
                )}
              </div>

              <div className="manager-role-permissions">
                <h3>Permissions</h3>

                {(isEditing
                  ? roleEditDraft.permissions
                  : item.permissions
                ).map((permission, index) => (
                  <div
                    className="manager-role-permission-row"
                    key={index}
                  >
                    <CheckCircle2 size={19} />

                    {isEditing ? (
                      <>
                        <input
                          className="manager-role-input"
                          value={permission}
                          onChange={(event) => {
                            const updated = [
                              ...roleEditDraft.permissions,
                            ];

                            updated[index] = event.target.value;

                            setRoleEditDraft((previous) => ({
                              ...previous,
                              permissions: updated,
                            }));
                          }}
                        />

                        <button
                          type="button"
                          className="manager-role-remove-button"
                          onClick={() =>
                            setRoleEditDraft((previous) => ({
                              ...previous,
                              permissions:
                                previous.permissions.filter(
                                  (_, i) => i !== index
                                ),
                            }))
                          }
                          aria-label="Remove permission"
                        >
                          <Trash2 size={16} />
                        </button>
                      </>
                    ) : (
                      <span>{permission}</span>
                    )}
                  </div>
                ))}

                {isEditing && (
                  <button
                    type="button"
                    className="manager-role-add-button"
                    onClick={() =>
                      setRoleEditDraft((previous) => ({
                        ...previous,
                        permissions: [
                          ...previous.permissions,
                          "",
                        ],
                      }))
                    }
                  >
                    <Plus size={16} /> Add Permission
                  </button>
                )}
              </div>

              {isEditing && (
                <div className="manager-role-edit-actions">
                  <button
                    type="button"
                    className="manager-role-cancel-button"
                    disabled={roleSaving}
                    onClick={() => {
                      setEditingRole(null);
                      setRoleEditDraft(null);
                    }}
                  >
                    Cancel
                  </button>

                  <button
                    type="button"
                    className="manager-primary-button"
                    disabled={roleSaving}
                    onClick={async () => {
                      try {
                        setRoleSaving(true);
                        setRolesError("");
                        setRoleNotice("");

                        await saveRolePermissions(roleEditDraft);

                        setRolePermissions((previous) =>
                          previous.map((role) =>
                            role.role === editingRole
                              ? { ...roleEditDraft }
                              : role
                          )
                        );

                        setEditingRole(null);
                        setRoleEditDraft(null);
                        setRoleNotice(
                          `${item.role} permissions saved successfully.`
                        );
                      } catch (error) {
                        setRolesError(error.message);
                      } finally {
                        setRoleSaving(false);
                      }
                    }}
                  >
                    {roleSaving ? "Saving..." : "Save Changes"}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    )}

    
<div className="manager-role-security-notice">
  <ShieldCheck size={21} />

  <div>
    <strong>Important: Security & Permission Notice</strong>
    <p>
      Changes made here update role descriptions and permission
      information stored in Firestore. They do not automatically
      modify Firebase Security Rules or application-level access
      controls. Actual authorization changes must also be
      implemented and verified in the security configuration.
    </p>
  </div>
</div>

  </>
);


const renderFacilities = () => {
  const facilityColors = ["#2878C8", "#16A085", "#D99A36", "#8063C8", "#D66B83", "#5B8DEF", "#7C91A8"];
  const typeCounts = facilities.reduce((counts, facility) => {
    const type = String(facility.facilityType || "Other");
    counts[type] = (counts[type] || 0) + 1;
    return counts;
  }, {});
  const typeChartData = Object.entries(typeCounts).map(([name, value]) => ({ name, value }));
  const areaValues = facilities.map((facility) => ({
    name: facility.facilityName || "Unnamed facility",
    area: Number(String(facility.facilitySize ?? "").replace(/,/g, "")) || 0,
  }));
  const totalArea = areaValues.reduce((sum, item) => sum + item.area, 0);
  const largestFacility = [...areaValues].sort((a, b) => b.area - a.area)[0];
  const areaChartData = [...areaValues]
    .filter((item) => item.area > 0)
    .sort((a, b) => b.area - a.area)
    .slice(0, 7);
  const mostCommonType = [...typeChartData].sort((a, b) => b.value - a.value)[0];
  const totalFacilityPages = Math.max(1, Math.ceil(filteredFacilities.length / FACILITIES_PER_PAGE));
  const safeFacilityPage = Math.min(facilityPage, totalFacilityPages);
  const visibleFacilities = filteredFacilities.slice(
    (safeFacilityPage - 1) * FACILITIES_PER_PAGE,
    safeFacilityPage * FACILITIES_PER_PAGE
  );
  const firstFacilityNumber = filteredFacilities.length
    ? (safeFacilityPage - 1) * FACILITIES_PER_PAGE + 1
    : 0;
  const lastFacilityNumber = Math.min(safeFacilityPage * FACILITIES_PER_PAGE, filteredFacilities.length);

  const exportFacilities = () => {
    if (!filteredFacilities.length) {
      showNotice("There are no facilities to export.");
      return;
    }
    const headers = ["Facility Name", "Facility Size (m²)", "Location", "Facility Type", "Status", "Facility ID"];
    const cell = (value) => `"${String(value ?? "").replace(/"/g, '""')}"`;
    const rows = filteredFacilities.map((facility) => [
      facility.facilityName,
      facility.facilitySize,
      facility.location,
      facility.facilityType,
      facility.active === false ? "Inactive" : "Active",
      facility.facilityId,
    ]);
    const csv = [headers, ...rows].map((row) => row.map(cell).join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "energylens-facilities.csv";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
    showNotice(`Exported ${filteredFacilities.length} facilities.`);
  };

  return (
    <div className="manager-facility-dashboard">
      <PageHeading
        eyebrow="FACILITY ADMINISTRATION"
        title="Facility Management"
        description="Monitor your facility portfolio, review facility distribution and manage registered locations."
        action={
          <button
            className="manager-primary-button"
            type="button"
            onClick={() => {
              setEditingFacility(null);
              setNewFacility(EMPTY_FACILITY);
              setModal("facility");
            }}
          >
            <Plus size={17} /> Add Facility
          </button>
        }
      />

      {facilitiesError && (
        <div className="manager-error-message" role="alert">
          {facilitiesError}
          <button
            type="button"
            className="manager-text-button"
            onClick={async () => {
              try {
                setFacilitiesLoading(true);
                setFacilitiesError("");
                setFacilities(await getAllFacilities());
              } catch (error) {
                setFacilitiesError(error.message || "Unable to load facilities.");
              } finally {
                setFacilitiesLoading(false);
              }
            }}
          >Retry</button>
        </div>
      )}

      <section className="manager-facility-kpis">
        <article className="manager-facility-kpi">
          <div className="manager-facility-kpi-top">
            <span>Total Facilities</span>
            <span className="manager-facility-kpi-icon"><Building2 size={17} /></span>
          </div>
          <strong>{facilitiesLoading ? "…" : facilities.length.toLocaleString()}</strong>
          <small>Currently registered facilities</small>
        </article>
        <article className="manager-facility-kpi">
          <div className="manager-facility-kpi-top">
            <span>Total Facility Area</span>
            <span className="manager-facility-kpi-icon"><Layers size={17} /></span>
          </div>
          <strong>{facilitiesLoading ? "…" : `${totalArea.toLocaleString(undefined, { maximumFractionDigits: 1 })} m²`}</strong>
          <small>Combined registered floor area</small>
        </article>
        <article className="manager-facility-kpi">
          <div className="manager-facility-kpi-top">
            <span>Facility Categories</span>
            <span className="manager-facility-kpi-icon"><BarChart3 size={17} /></span>
          </div>
          <strong>{facilitiesLoading ? "…" : typeChartData.length}</strong>
          <small>Distinct facility types</small>
        </article>
        <article className="manager-facility-kpi">
          <div className="manager-facility-kpi-top">
            <span>Largest Facility</span>
            <span className="manager-facility-kpi-icon"><ArrowUpRight size={17} /></span>
          </div>
          <strong>{facilitiesLoading ? "…" : largestFacility?.area ? `${largestFacility.area.toLocaleString()} m²` : "—"}</strong>
          <small>{largestFacility?.name || "No facility size available"}</small>
        </article>
      </section>

      <section className="manager-facility-chart-grid">
        <article className="manager-card manager-facility-chart-card">
          <div className="manager-facility-section-heading">
            <div>
              <span>FACILITY PORTFOLIO</span>
              <h2>Facility Size Overview</h2>
              <p>Largest registered facilities by floor area.</p>
            </div>
            <span className="manager-facility-heading-icon"><BarChart3 size={18} /></span>
          </div>
          {facilitiesLoading ? (
            <div className="manager-facility-loading">Loading facility data…</div>
          ) : areaChartData.length ? (
            <div className="manager-facility-bar-chart">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={areaChartData} margin={{ top: 8, right: 8, left: 0, bottom: 35 }}>
                  <CartesianGrid stroke="#edf1f6" strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="name" tick={{ fill: "#8291a5", fontSize: 9 }} angle={-18} textAnchor="end" interval={0} />
                  <YAxis tick={{ fill: "#8291a5", fontSize: 9 }} />
                  <Tooltip formatter={(value) => [`${Number(value).toLocaleString()} m²`, "Facility area"]} />
                  <Bar dataKey="area" fill="#397EB8" radius={[5, 5, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="manager-chart-empty">No facility size data available.</div>
          )}
        </article>

        <article className="manager-card manager-facility-chart-card">
          <div className="manager-facility-section-heading">
            <div>
              <span>PORTFOLIO MIX</span>
              <h2>Facilities by Type</h2>
              <p>Distribution of registered facility categories.</p>
            </div>
            <span className="manager-facility-heading-icon"><Layers size={18} /></span>
          </div>
          {facilitiesLoading ? (
            <div className="manager-facility-loading">Loading facility data…</div>
          ) : typeChartData.length ? (
            <div className="manager-facility-donut-layout">
              <div className="manager-facility-donut-wrap">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={typeChartData} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="88%" paddingAngle={3}>
                      {typeChartData.map((entry, index) => (
                        <Cell key={entry.name} fill={facilityColors[index % facilityColors.length]} />
                      ))}
                    </Pie>
                    <Tooltip />
                  </PieChart>
                </ResponsiveContainer>
                <div className="manager-facility-donut-center">
                  <strong>{facilities.length}</strong>
                  <span>Facilities</span>
                </div>
              </div>
              <div className="manager-facility-type-legend">
                {typeChartData.map((item, index) => (
                  <div className="manager-facility-type-legend-item" key={item.name}>
                    <span className="manager-facility-legend-dot" style={{ background: facilityColors[index % facilityColors.length] }} />
                    <span className="manager-facility-type-name" title={item.name}>{item.name}</span>
                    <strong>{item.value}</strong>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="manager-chart-empty">No facility categories available.</div>
          )}
        </article>
      </section>

      <section className="manager-facility-bottom-grid">
        <article className="manager-card manager-facility-directory-card">
          <div className="manager-facility-directory-heading">
            <div>
              <span>FACILITY DIRECTORY</span>
              <h2>Registered Facilities</h2>
              <p>{filteredFacilities.length} matching facilities in your portfolio.</p>
            </div>
              <div className="manager-facility-directory-actions">
              <label className="manager-search manager-facility-search">
                <Search size={16} />
                <input
                  value={searchTerm}
                  onChange={(event) => {
                    setSearchTerm(event.target.value);
                    setFacilityPage(1);
                  }}
                  placeholder="Search facilities…"
                  aria-label="Search facilities"
                />
              </label>
              <select
                className="manager-role-select"
                value={facilityTypeFilter}
                onChange={(event) => {
                  setFacilityTypeFilter(event.target.value);
                  setFacilityPage(1);
                }}
                aria-label="Filter by facility type"
              >
                <option value="All">All types</option>
                {Object.keys(typeCounts).sort().map((type) => <option key={type} value={type}>{type}</option>)}
              </select>
              <button type="button" className="manager-secondary-button" onClick={exportFacilities}>
                <Download size={14} /> Export
              </button>
            </div>
          </div>

          {facilitiesLoading ? (
            <div className="manager-facility-loading">Loading facilities from Firestore…</div>
          ) : (
            <>
              <div className="manager-table-wrap">
                <table className="manager-table manager-facility-table">
                  <thead>
                    <tr>
                      <th>Facility</th>
                      <th>Size (m²)</th>
                      <th>Location</th>
                      <th>Type</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleFacilities.map((facility) => (
                      <tr key={facility.facilityId}>
                        <td>
                          <div className="manager-facility-name-cell">
                            <span><Building2 size={14} /></span>
                            <strong title={facility.facilityName}>{facility.facilityName || "Unnamed facility"}</strong>
                          </div>
                        </td>
                        <td>{Number(String(facility.facilitySize ?? "").replace(/,/g, "")) ? Number(String(facility.facilitySize).replace(/,/g, "")).toLocaleString() : "—"}</td>
                        <td>
                          {facility.location ? (
                            <span className="manager-facility-location"><Building2 size={13} /><span>{facility.location}</span></span>
                          ) : (
                            <span className="manager-facility-location-missing">Not provided</span>
                          )}
                        </td>
                        <td><span className="manager-category-tag">{facility.facilityType || "Other"}</span></td>
                        <td><span className={`manager-status-pill ${facility.active === false ? "inactive" : "active"}`}>{facility.active === false ? "Inactive" : "Active"}</span></td>
                        <td>
                          <div className="manager-facility-row-actions">
                            <button type="button" className="manager-facility-edit-action" disabled={facilitySaving} onClick={() => openFacilityEditor(facility)}><Pencil size={13} /> Edit</button>
                            <button type="button" className="manager-facility-archive-action" disabled={facilitySaving} onClick={() => handleArchiveFacility(facility)}><Trash2 size={13} /> Archive</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {filteredFacilities.length === 0 && (
                  <EmptyState icon={Building2} title="No facilities found" description="Try changing your search or facility type filter, or add a new facility." />
                )}
              </div>
              <div className="manager-facility-pagination">
                <span>Showing {firstFacilityNumber}–{lastFacilityNumber} of {filteredFacilities.length} facilities</span>
                <div>
                  <button type="button" disabled={safeFacilityPage <= 1} onClick={() => setFacilityPage((page) => Math.max(1, page - 1))}>Previous</button>
                  <strong>Page {safeFacilityPage} of {totalFacilityPages}</strong>
                  <button type="button" disabled={safeFacilityPage >= totalFacilityPages} onClick={() => setFacilityPage((page) => Math.min(totalFacilityPages, page + 1))}>Next</button>
                </div>
              </div>
            </>
          )}
        </article>

        <aside className="manager-card manager-facility-quick-metrics">
          <div className="manager-facility-section-heading">
            <div>
              <span>PORTFOLIO SNAPSHOT</span>
              <h2>Quick Metrics</h2>
              <p>At-a-glance facility information.</p>
            </div>
            <span className="manager-facility-heading-icon"><Activity size={17} /></span>
          </div>
          <div className="manager-facility-quick-stat">
            <span>Registered Facilities</span>
            <strong>{facilitiesLoading ? "…" : facilities.length.toLocaleString()}</strong>
            <small>Facilities currently returned by the active-facility service.</small>
          </div>
          <div className="manager-facility-quick-stat">
            <span>Combined Floor Area</span>
            <strong>{facilitiesLoading ? "…" : `${totalArea.toLocaleString(undefined, { maximumFractionDigits: 1 })} m²`}</strong>
            <small>Calculated from saved facility sizes.</small>
          </div>
          <div className="manager-facility-quick-stat">
            <span>Most Common Type</span>
            <strong>{mostCommonType?.name || "—"}</strong>
            <small>{mostCommonType ? `${mostCommonType.value} facilities` : "No type data available"}</small>
          </div>
          <div className="manager-facility-quick-stat">
            <span>Largest Facility</span>
            <strong>{largestFacility?.name || "—"}</strong>
            <small>{largestFacility?.area ? `${largestFacility.area.toLocaleString()} m²` : "No size data available"}</small>
          </div>
          <button
            type="button"
            className="manager-facility-quick-add"
            onClick={() => {
              setEditingFacility(null);
              setNewFacility(EMPTY_FACILITY);
              setModal("facility");
            }}
          ><Plus size={15} /> Add Another Facility</button>
        </aside>
      </section>

      <p className="manager-footnote manager-facility-footnote">
        Facility information and changes are saved through the existing Firebase Firestore facility service.
      </p>
    </div>
  );
};


const renderRecords = () => {
  const totalAll = RECORD_CATEGORIES.reduce(
    (sum, category) => sum + Number(recordCounts[category.key] || 0),
    0
  );
  const maxCategoryCount = Math.max(
    1,
    ...RECORD_CATEGORIES.map((category) => Number(recordCounts[category.key] || 0))
  );
  const categoryVisuals = {
    "Energy Data Entry": { icon: Zap, tone: "energy" },
    "Cost Data Entry": { icon: Coins, tone: "cost" },
    "Operational Data Entry": { icon: Activity, tone: "operational" },
    "Equipment Registration": { icon: Cog, tone: "equipment" },
    "Environmental Data Entry": { icon: Leaf, tone: "environmental" },
  };

  return (
    <div className="manager-records-page">
      <PageHeading
        eyebrow="DATA OVERSIGHT / ALL RECORDS"
        title="All Records & Submitted Data"
        description="View, filter and manage submitted records across all five EnergyLens data categories."
        action={
          <div className="manager-records-header-actions">
            <label className="manager-records-search">
              <Search size={16} />
              <input
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="Search records..."
                aria-label="Search loaded records"
              />
            </label>
            <label className="manager-records-date-filter">
              <CalendarDays size={15} />
              <select
                value={recordDateRange}
                onChange={(event) => setRecordDateRange(event.target.value)}
                aria-label="Filter loaded records by date"
              >
                <option value="30">Last 30 Days</option>
                <option value="90">Last 90 Days</option>
                <option value="365">Last 12 Months</option>
                <option value="all">All Dates</option>
              </select>
            </label>
            <button
              type="button"
              className="manager-records-action-button"
              onClick={exportVisibleRecords}
              title="Export the currently loaded and filtered page"
              disabled={!filteredRecords.length}
            >
              <Download size={15} /> Export Data
            </button>
            <button
              type="button"
              className="manager-records-action-button manager-records-refresh"
              onClick={refreshManagerRecords}
              disabled={recordsLoading}
            >
              <RefreshCw size={15} className={recordsLoading ? "manager-spin" : ""} />
              Refresh
            </button>
          </div>
        }
      />

      <div className="manager-record-category-grid">
        <button
          type="button"
          className={`manager-record-category-card manager-record-category-all ${recordCategory === "All" ? "selected" : ""}`}
          onClick={() => changeRecordCategory("All")}
        >
          <span className="manager-record-card-icon"><Layers size={18} /></span>
          <span className="manager-record-card-label">All Categories</span>
          <strong>{totalAll.toLocaleString()}</strong>
          <span className="manager-record-card-accent" aria-hidden="true"><i /><i /><i /><i /><i /></span>
        </button>

        {RECORD_CATEGORIES.map((category) => {
          const count = Number(recordCounts[category.key] || 0);
          const visual = categoryVisuals[category.key];
          const Icon = visual.icon;
          return (
            <button
              type="button"
              key={category.key}
              className={`manager-record-category-card ${visual.tone} ${recordCategory === category.key ? "selected" : ""}`}
              onClick={() => changeRecordCategory(category.key)}
            >
              <span className="manager-record-card-icon"><Icon size={18} /></span>
              <span className="manager-record-card-label">{category.label}</span>
              <strong>{count.toLocaleString()}</strong>
              <span className="manager-record-card-accent" aria-hidden="true"><i /><i /><i /><i /><i /></span>
            </button>
          );
        })}
      </div>

      <div className="manager-records-content-grid">
        <section className="manager-card manager-records-log-card">
          <div className="manager-records-panel-heading">
            <div>
              <h2>Submitted Records Log</h2>
              <p>Review and manage records from all five data categories.</p>
            </div>
            <span className="manager-records-loaded-pill">
              {recordsLoading ? "Updating" : `${filteredRecords.length} visible`}
            </span>
          </div>

          <div className="manager-record-tabs" role="tablist" aria-label="Record categories">
            <button type="button" role="tab" aria-selected={recordCategory === "All"} className={recordCategory === "All" ? "active" : ""} onClick={() => changeRecordCategory("All")}>All Categories</button>
            {RECORD_CATEGORIES.map((category) => (
              <button
                type="button"
                role="tab"
                aria-selected={recordCategory === category.key}
                className={recordCategory === category.key ? "active" : ""}
                key={category.key}
                onClick={() => changeRecordCategory(category.key)}
              >
                {category.label.replace(" Records", "")}
              </button>
            ))}
          </div>

          <p className="manager-records-scope-note">
            Search and date filters apply to the currently loaded page. Category totals are live Firestore counts.
          </p>

          {recordsLoading ? (
            <p className="manager-footnote">Loading records from Firebase...</p>
          ) : recordsError ? (
            <div className="manager-error-message" role="alert">{recordsError}</div>
          ) : filteredRecords.length > 0 ? (
            <>
              <div className="manager-table-wrap manager-records-table-wrap">
                <table className="manager-table manager-records-table manager-records-table-redesign">
                  <thead>
                    <tr>
                      <th>Category</th>
                      <th>Facility / Equipment</th>
                      <th>Record Date</th>
                      <th>Submitted</th>
                      <th>Record ID</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredRecords.map((record, index) => (
                      <tr key={`${record.category}-${record.id ?? index}`}>
                        <td><span className="manager-category-tag">{getRecordCategoryLabel(record.category)}</span></td>
                        <td><strong>{formatRecordValue(record.facility || record.facility_name || record.equipment_name || record.building_name)}</strong></td>
                        <td>{formatRecordValue(record.record_date || record.billing_start || record.invoice_reference || record.equipment_id || record.meter_number)}</td>
                        <td>{formatRecordValue(record.savedAt || record.createdAt || record.created_at)}</td>
                        <td className="manager-record-id-cell">{record.id ?? "—"}</td>
                        <td>
                          <div className="manager-record-actions">
                            <button type="button" className="manager-edit-button" onClick={() => openRecordEditor(record)}><Pencil size={14} /> Edit</button>
                            <button type="button" className="manager-delete-button" onClick={() => setRecordToDelete(record)}><Trash2 size={14} /> Delete</button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="manager-records-pagination">
                <span>
                  Showing {Math.max(0, cumulativeRecordsLoaded - allRecords.length + 1).toLocaleString()}–{cumulativeRecordsLoaded.toLocaleString()} of {totalRecordCount.toLocaleString()} records
                </span>
                <div>
                  <button type="button" onClick={goToPreviousRecordPage} disabled={recordPage === 1 || recordsLoading}>‹</button>
                  <span className="manager-records-page-number">{recordPage}</span>
                  <button type="button" onClick={goToNextRecordPage} disabled={!hasNextPage || recordsLoading}>›</button>
                </div>
              </div>
            </>
          ) : (
            <EmptyState
              icon={Database}
              title={totalRecordCount > 0 ? "No matching records on this page" : "No records available yet"}
              description={totalRecordCount > 0 ? "Try another search or date range, or move to another page." : "Records submitted from the Staff workspace will appear here."}
            />
          )}
        </section>

        <aside className="manager-card manager-records-insights-card">
          <div className="manager-records-panel-heading">
            <div>
              <h2>Quick Insights</h2>
              <p>Live record distribution by category.</p>
            </div>
            <span className="manager-records-insights-icon"><BarChart3 size={18} /></span>
          </div>

          <h3 className="manager-records-insights-subtitle">Records by Category</h3>
          <div className="manager-records-insight-bars">
            {RECORD_CATEGORIES.map((category) => {
              const count = Number(recordCounts[category.key] || 0);
              const width = count ? Math.max(2, (count / maxCategoryCount) * 100) : 0;
              return (
                <div className="manager-records-insight-row" key={category.key}>
                  <div className="manager-records-insight-label"><span>{category.label.replace(" Records", "")}</span><strong>{count.toLocaleString()}</strong></div>
                  <div className="manager-records-insight-track"><span style={{ width: `${width}%` }} /></div>
                </div>
              );
            })}
          </div>

          <div className="manager-records-health-card">
            <span className="manager-records-health-icon"><CheckCircle2 size={19} /></span>
            <div>
              <strong>Firestore data connected</strong>
              <p>{totalAll.toLocaleString()} records across five categories</p>
              <small>{lastRecordsRefresh ? `Page refreshed ${lastRecordsRefresh.toLocaleTimeString()}` : "Waiting for first data refresh"}</small>
            </div>
          </div>
          <p className="manager-records-health-note">Record validation status is not inferred from record counts.</p>
        </aside>
      </div>

      <p className="manager-footnote manager-records-footnote">
        Export Data downloads the currently loaded and filtered page. Use pagination to export additional pages. Search and date filtering are page-scoped to keep Firestore reads efficient.
      </p>
    </div>
  );
};

  const renderOCR = () => (
    <>
      <PageHeading eyebrow="DOCUMENT WORKFLOW" title="OCR Management" description="Monitor document uploads and extracted information submitted for review." />
      <section className="manager-card manager-ocr-card">
        <span className="manager-large-icon"><FileText size={30} /></span>
        <h2>OCR integration is not connected</h2>
        <p>The Staff workspace currently has a document upload interface, but OCR processing and extraction review are not connected to this Manager preview.</p>
        <div className="manager-ocr-steps">
          <div><span>01</span><strong>Staff uploads a document</strong><small>PDF, JPG or PNG</small></div>
          <div><span>02</span><strong>OCR extracts information</strong><small>Backend processing</small></div>
          <div><span>03</span><strong>Analyst reviews extracted values</strong><small>Correction and validation</small></div>
          <div><span>04</span><strong>Approved data is submitted</strong><small>Saved to the database</small></div>
        </div>
        <span className="manager-status-pill inactive">Not connected</span>
      </section>
    </>
  );

  const renderProfile = () => (
    <ProfilePage
      user={currentUser}
      onBack={() => setActivePage("Overview")}
      onSavePhoto={onSavePhoto}
    />
  );

  const pageRenderers = {
    Overview: renderOverview,
    "User Management": renderUsers,
    "Roles & Permissions": renderRoles,
    "Facility Management": renderFacilities,
    "All Records": renderRecords,
    "OCR Management": renderOCR,
    "My Profile": renderProfile,
  };

  return (
    <div className="manager-shell">
      <aside className="manager-sidebar">
        <div className="manager-brand">
  <img
    src={mrLogo}
    alt="MORUX Logo"
    className="manager-brand-logo"
  />

  <div className="manager-brand-text">
    <strong>MORUX</strong>
    <span>ENERGYLENS DASHBOARD</span>
  </div>
</div>
        <div className="manager-sidebar-label">ADMINISTRATION</div>
        <nav className="manager-nav">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return <button type="button" key={item.label} className={activePage === item.label ? "active" : ""} onClick={() => { setActivePage(item.label); setSearchTerm(""); }}><Icon size={19} /><span>{item.label}</span></button>;
          })}
        </nav>
        <div className="manager-sidebar-bottom">
          <div className="manager-admin-mini">
  <span className="manager-avatar">{currentAvatar}</span>
  <div>
    <strong>{currentDisplayName}</strong>
    <small>{currentRoleLabel}</small>
  </div>
</div>
          <button type="button" className="manager-logout-button" onClick={onLogout}><LogOut size={18} /> Log out</button>
        </div>
      </aside>

      <main className="manager-main">
        <header className="manager-topbar">
          <div><span className="manager-topbar-label">ENERGYLENS / ADMIN</span><strong>{activePage}</strong></div>
          <div className="manager-topbar-actions">
            <button type="button" className="manager-icon-button" aria-label="Notifications" onClick={() => showNotice("No new notifications in this preview.")}><Bell size={19} /></button>
            <ThemeToggle user={currentUser} />

            <div className="manager-profile-wrap">
              <button
  type="button"
  className="manager-profile"
  aria-haspopup="menu"
  aria-expanded={isProfileMenuOpen}
  onClick={() => setIsProfileMenuOpen((open) => !open)}
>
  <span className="manager-avatar">{currentAvatar}</span>

  <span>
    <strong>{currentDisplayName}</strong>
    <small>{currentRoleLabel}</small>
  </span>

  <ChevronDown size={16} />
</button>

              {isProfileMenuOpen && (
                <div className="manager-profile-menu" role="menu">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setActivePage("My Profile");
                      setSearchTerm("");
                      setIsProfileMenuOpen(false);
                    }}
                  >
                    <UserRound size={16} />
                    My Profile
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsProfileMenuOpen(false);
                      onLogout();
                    }}
                  >
                    <LogOut size={16} />
                    Logout
                  </button>

                </div>
              )}
            </div>
          </div>
        </header>
        <div className="manager-content">
          {pageRenderers[activePage]()}
        </div>
        <footer className="manager-footer"><span>EnergyLens Management Workspace</span><span>@2026 EnergyLens by MORUX</span></footer>
      </main>

      {notice && <div className="manager-toast" role="status"><CheckCircle2 size={17} />{notice}<button type="button" onClick={() => setNotice("")} aria-label="Dismiss"><X size={15} /></button></div>}


{modal === "user" && (
  <Modal
    title="Create User Account"
    onClose={() => {
      if (!userSaving) {
        setModal("");
      }
    }}
  >
    <form
      className="manager-form"
      onSubmit={addUser}
    >
      <label>
        Full name
        <input
          required
          value={newUser.name}
          onChange={(event) =>
            setNewUser({
              ...newUser,
              name: event.target.value,
            })
          }
          placeholder="Enter full name"
        />
      </label>

      <label>
        Email address
        <input
          required
          type="email"
          value={newUser.email}
          onChange={(event) =>
            setNewUser({
              ...newUser,
              email: event.target.value,
            })
          }
          placeholder="name@example.com"
        />
      </label>

      <label>
        Assigned role
        <select
          value={newUser.role}
          onChange={(event) =>
            setNewUser({
              ...newUser,
              role: event.target.value,
            })
          }
        >
          <option value="Manager">Manager</option>
          <option value="Analyst">Analyst</option>
          <option value="Staff">Staff</option>
          <option value="Stakeholder">Stakeholder</option>
        </select>
      </label>

      <div className="manager-form-actions">
        <button
          type="button"
          className="manager-secondary-button"
          disabled={userSaving}
          onClick={() => setModal("")}
        >
          Cancel
        </button>

        <button
          type="submit"
          className="manager-primary-button"
          disabled={userSaving}
        >
          {userSaving ? "Creating..." : "Create User"}
        </button>
      </div>
    </form>
  </Modal>
)}

      
{modal === "assignFacilities" && assignmentUser && (
  <Modal
    title="Assign Facilities"
    onClose={() => {
      if (assignmentSaving) return;
      setModal("");
      setAssignmentUser(null);
    }}
  >
    <form
      className="manager-form"
      onSubmit={saveFacilityAssignments}
    >
      <div>
        <strong>{assignmentUser.name}</strong>
        <p className="manager-footnote">
          {assignmentUser.email}
        </p>
        <p className="manager-footnote">
          Select the facilities this user is allowed to access.
        </p>
      </div>

      {facilitiesLoading ? (
        <p>Loading facilities...</p>
      ) : facilitiesError ? (
        <p className="manager-footnote" role="alert">
          {facilitiesError}
        </p>
      ) : facilities.length === 0 ? (
        <p className="manager-footnote">
          No active facilities are available.
        </p>
      ) : (
        <div className="manager-facility-assignment-list">
          {facilities.map((facility) => (
            <label
              key={facility.facilityId}
              className="manager-facility-assignment-item"
            >
              <input
                type="checkbox"
                checked={selectedFacilityIds.includes(
                  facility.facilityId
                )}
                onChange={(event) => {
                  setSelectedFacilityIds((current) =>
                    event.target.checked
                      ? [...current, facility.facilityId]
                      : current.filter(
                          (id) => id !== facility.facilityId
                        )
                  );
                }}
              />

              <span>
                <strong>{facility.facilityName}</strong>
                <small>
                  {facility.location} · {facility.facilityType}
                </small>
              </span>
            </label>
          ))}
        </div>
      )}

      <p className="manager-footnote">
        {selectedFacilityIds.length} facilities selected.
      </p>

      <div className="manager-form-actions">
        <button
          type="button"
          className="manager-secondary-button"
          disabled={assignmentSaving}
          onClick={() => {
            setModal("");
            setAssignmentUser(null);
          }}
        >
          Cancel
        </button>

        <button
          type="submit"
          className="manager-primary-button"
          disabled={
            assignmentSaving ||
            facilitiesLoading ||
            Boolean(facilitiesError)
          }
        >
          {assignmentSaving
            ? "Saving..."
            : "Save Assignments"}
        </button>
      </div>
    </form>
  </Modal>
)}


      {modal === "facility" && (
        <Modal
          title={editingFacility ? "Edit Facility" : "Add Facility"}
          onClose={() => {
            if (facilitySaving) return;
            setModal("");
            setEditingFacility(null);
            setNewFacility(EMPTY_FACILITY);
          }}
        >
          <form
            className="manager-form"
            onSubmit={editingFacility ? saveFacilityEdit : addFacility}
          >
            <label>
              Facility name
              <input
                required
                value={newFacility.facilityName}
                onChange={(event) =>
                  setNewFacility((current) => ({
                    ...current,
                    facilityName: event.target.value,
                  }))
                }
                placeholder="Enter facility name"
              />
            </label>

            <label>
              Facility size (m²)
              <input
                required
                type="number"
                min="0.01"
                step="any"
                value={newFacility.facilitySize}
                onChange={(event) =>
                  setNewFacility((current) => ({
                    ...current,
                    facilitySize: event.target.value,
                  }))
                }
                placeholder="Enter facility size"
              />
            </label>

            <label>
              Facility type
              <select
                required
                value={newFacility.facilityType}
                onChange={(event) =>
                  setNewFacility((current) => ({
                    ...current,
                    facilityType: event.target.value,
                  }))
                }
              >
                <option value="Commercial">Commercial</option>
                <option value="Office">Office</option>
                <option value="Academic">Academic</option>
                <option value="Laboratory">Laboratory</option>
                <option value="Residential">Residential</option>
                <option value="Industrial">Industrial</option>
                <option value="Other">Other</option>
              </select>
            </label>

            <label>
              Location
              <input
                required
                value={newFacility.location}
                onChange={(event) =>
                  setNewFacility((current) => ({
                    ...current,
                    location: event.target.value,
                  }))
                }
                placeholder="Enter facility location"
              />
            </label>

            <div className="manager-form-actions">
              <button
                type="button"
                className="manager-secondary-button"
                disabled={facilitySaving}
                onClick={() => {
                  setModal("");
                  setEditingFacility(null);
                  setNewFacility(EMPTY_FACILITY);
                }}
              >
                Cancel
              </button>

              <button
                type="submit"
                className="manager-primary-button"
                disabled={facilitySaving}
              >
                {facilitySaving
                  ? "Saving..."
                  : editingFacility
                    ? "Save Changes"
                    : "Add Facility"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {editingRecord && (
        <Modal title={`Edit ${getRecordCategoryLabel(editingRecord.category)}`} onClose={() => setEditingRecord(null)} className="manager-record-modal">
          <form className="manager-form" onSubmit={saveRecordEdit}>
            <p className="manager-record-modal-intro">Update the fields that need correction. Record ID and submission timestamp are preserved.</p>
            <div className="manager-record-form-grid">
              {Object.entries(recordEditValues).map(([field, value]) => {
                const originalValue = editingRecord[field];
                const isLongText = /remarks|description|notes|comment/i.test(field);
                const isDate = /date|billing_start|billing_end/i.test(field);
                const isNumber = typeof originalValue === "number" || /amount|consumption|demand|quantity|cost|tax|total|usage|area|capacity|count|metric_value|measured_value|emission_factor/i.test(field);
                return (
                  <label key={field} className={isLongText ? "manager-form-full" : ""}>
                    {getRecordFieldLabel(field)}
                    {isLongText ? (
                      <textarea rows={3} value={value} onChange={(event) => setRecordEditValues((current) => ({ ...current, [field]: event.target.value }))} />
                    ) : (
                      <input
                        type={isDate ? "date" : isNumber ? "number" : "text"}
                        step={isNumber ? "any" : undefined}
                        value={value}
                        onChange={(event) => setRecordEditValues((current) => ({ ...current, [field]: event.target.value }))}
                      />
                    )}
                  </label>
                );
              })}
            </div>
            <div className="manager-form-actions">
              <button type="button" className="manager-secondary-button" onClick={() => setEditingRecord(null)}>Cancel</button>
              <button type="submit" className="manager-primary-button">Save Changes</button>
            </div>
          </form>
        </Modal>
      )}

      {recordToDelete && (
        <Modal title="Delete Record?" onClose={() => setRecordToDelete(null)}>
          <div className="manager-delete-confirmation">
            <span className="manager-delete-symbol"><Trash2 size={22} /></span>
            <p>Are you sure you want to permanently delete this {getRecordCategoryLabel(recordToDelete.category).toLowerCase()} entry from the current preview?</p>
            <small>This action cannot be undone. The record will be removed from the Manager workspace session.</small>
            <div className="manager-form-actions">
              <button type="button" className="manager-secondary-button" onClick={() => setRecordToDelete(null)}>Cancel</button>
              <button type="button" className="manager-danger-primary" onClick={confirmDeleteRecord}>Delete Record</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}