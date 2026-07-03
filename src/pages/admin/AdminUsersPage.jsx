import { useCallback, useEffect, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import Loader from "../../components/core/Loader";
import SearchableSelect from "../../components/core/SearchableSelect";
import { useGetAdminUsersQuery } from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, BANNER_ERROR, EMPTY_STATE, FORM_INPUT } from "../../styles/ui";
import { supabase } from "../../utils/supabase";

const PAGE_SIZE = 15;

const ALL_UNIVERSITIES_OPTION = { id: "", name: "All universities" };

const VERIFIED_OPTIONS = [
  { value: "all", label: "All students" },
  { value: "verified", label: "Verified only" },
  { value: "unverified", label: "Unverified only" },
];

const ADMIN_OPTIONS = [
  { value: "all", label: "Admins & students" },
  { value: "admin", label: "Admins only" },
  { value: "student", label: "Students only" },
];

// Small, fixed option lists (verified/admin filters) show every option
// when the query is empty, matching PaperPicker's fetchPaperOptions
// convention, and otherwise narrow down by label.
function filterOptionsByLabel(options, query) {
  const trimmed = query.trim().toLowerCase();
  if (!trimmed) return options;
  return options.filter((option) => option.label.toLowerCase().includes(trimmed));
}

function SearchIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="11" cy="11" r="7" />
      <path d="m21 21-4.35-4.35" />
    </svg>
  );
}

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" });
}

function fullName(user) {
  return user.full_name || [user.first_name, user.last_name].filter(Boolean).join(" ") || "—";
}

// University filter is a single flat dropdown (no program/branch
// cascade) — loaded once, the same "small bounded catalog list" call
// DetailsForm makes directly against supabase. Program/branch filters
// were deliberately skipped here: they'd need a university selection
// first to stay useful, which is more filter-bar complexity than this
// console needs given search + verified/admin already narrow things
// down well.
export default function AdminUsersPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [universityId, setUniversityId] = useState("");
  const [universityDisplay, setUniversityDisplay] = useState(ALL_UNIVERSITIES_OPTION.name);
  const [verifiedFilter, setVerifiedFilter] = useState("all");
  const [verifiedDisplay, setVerifiedDisplay] = useState(VERIFIED_OPTIONS[0].label);
  const [adminFilter, setAdminFilter] = useState("all");
  const [adminDisplay, setAdminDisplay] = useState(ADMIN_OPTIONS[0].label);
  const [universities, setUniversities] = useState([]);

  useEffect(() => {
    let mounted = true;
    supabase
      .from("university")
      .select("id, name")
      .eq("is_active", true)
      .order("name")
      .then(({ data }) => {
        if (mounted) setUniversities(data ?? []);
      });
    return () => {
      mounted = false;
    };
  }, []);

  function resetToFirstPage(setter) {
    return (value) => {
      setter(value);
      setPage(1);
    };
  }

  // The "All universities" pseudo-option is always prepended, unfiltered,
  // so it stays reachable even when the typed query doesn't match its label.
  const fetchUniversityOptions = useCallback(
    async (query) => {
      const trimmed = query.trim().toLowerCase();
      const matches = trimmed
        ? universities.filter((u) => u.name.toLowerCase().includes(trimmed))
        : universities;
      return [ALL_UNIVERSITIES_OPTION, ...matches];
    },
    [universities],
  );

  const fetchVerifiedOptions = useCallback(async (query) => filterOptionsByLabel(VERIFIED_OPTIONS, query), []);
  const fetchAdminOptions = useCallback(async (query) => filterOptionsByLabel(ADMIN_OPTIONS, query), []);

  function handleUniversityChange(university) {
    resetToFirstPage(setUniversityId)(university?.id ?? "");
    setUniversityDisplay(university ? university.name : ALL_UNIVERSITIES_OPTION.name);
  }

  function handleVerifiedChange(option) {
    resetToFirstPage(setVerifiedFilter)(option?.value ?? "all");
    setVerifiedDisplay(option ? option.label : VERIFIED_OPTIONS[0].label);
  }

  function handleAdminChange(option) {
    resetToFirstPage(setAdminFilter)(option?.value ?? "all");
    setAdminDisplay(option ? option.label : ADMIN_OPTIONS[0].label);
  }

  const { data, isLoading, isFetching, isError } = useGetAdminUsersQuery({
    page,
    pageSize: PAGE_SIZE,
    search,
    universityId: universityId || undefined,
    isVerified: verifiedFilter === "all" ? undefined : verifiedFilter === "verified",
    isAdmin: adminFilter === "all" ? undefined : adminFilter === "admin",
  });

  const rows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      {isError && <p className={BANNER_ERROR}>Couldn't load students. Please refresh the page.</p>}

      <div className="flex flex-nowrap items-center gap-3 overflow-x-auto pb-2">
        <div className="relative w-64 shrink-0">
          <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
            placeholder="Search by name or phone…"
            className={`${FORM_INPUT} py-2 pl-9 text-sm`}
          />
        </div>

        <div className="w-56 shrink-0">
          <SearchableSelect
            displayValue={universityDisplay}
            onChange={handleUniversityChange}
            fetchOptions={fetchUniversityOptions}
            getOptionKey={(u) => u.id}
            getOptionLabel={(u) => u.name}
            placeholder="Search universities"
            className="py-2 text-sm"
          />
        </div>

        <div className="w-44 shrink-0">
          <SearchableSelect
            displayValue={verifiedDisplay}
            onChange={handleVerifiedChange}
            fetchOptions={fetchVerifiedOptions}
            getOptionKey={(o) => o.value}
            getOptionLabel={(o) => o.label}
            placeholder="Filter by verification"
            className="py-2 text-sm"
          />
        </div>

        <div className="w-44 shrink-0">
          <SearchableSelect
            displayValue={adminDisplay}
            onChange={handleAdminChange}
            fetchOptions={fetchAdminOptions}
            getOptionKey={(o) => o.value}
            getOptionLabel={(o) => o.label}
            placeholder="Filter by role"
            className="py-2 text-sm"
          />
        </div>
      </div>

      {isLoading ? (
        <div className="mt-10 flex justify-center">
          <Loader label="Loading students…" />
        </div>
      ) : rows.length === 0 ? (
        <div className={`${EMPTY_STATE} mt-6`}>No students match your filters.</div>
      ) : (
        <div className={`mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${isFetching ? "opacity-60" : ""}`}>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">University / Program / Branch</th>
                  <th className="px-4 py-3">College</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((user) => (
                  <tr key={user.id} className="align-top">
                    <td className="px-4 py-3 font-medium text-slate-900">{fullName(user)}</td>
                    <td className="px-4 py-3 text-slate-600">{user.phone || "—"}</td>
                    <td className="px-4 py-3 text-slate-600">
                      <p>{user.university?.name ?? "—"}</p>
                      <p className="text-xs text-slate-400">
                        {[user.program?.name, user.branch?.name].filter(Boolean).join(" • ") || "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-600">{user.college?.canonical_name ?? "—"}</td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <span className={`${BADGE} ${user.is_verified ? BADGE_VARIANTS.green : BADGE_VARIANTS.neutral}`}>
                          {user.is_verified ? "Verified" : "Unverified"}
                        </span>
                        {user.is_admin && <span className={`${BADGE} ${BADGE_VARIANTS.violet}`}>Admin</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDate(user.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-100 px-4 py-3">
            <AdminPagination page={page} pageSize={PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
          </div>
        </div>
      )}
    </div>
  );
}
