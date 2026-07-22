import { useCallback, useEffect, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import AdminSearchInput, { ADMIN_PAGE_SIZE } from "../../components/admin/adminTableUtils";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import SearchableSelect from "../../components/core/SearchableSelect";
import { useGetAdminUsersQuery, useGetSecuritySettingsQuery, useResetUserDevicesMutation } from "../../store/contentApi";
import { SECURITY_DEFAULTS } from "../../config/securityDefaults";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
import { formatDateOrDash } from "../../utils/date";
import { supabase } from "../../utils/supabase";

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

function fullName(user) {
  return user.full_name || [user.first_name, user.last_name].filter(Boolean).join(" ") || "—";
}

// "Reset devices" clears every registered device slot for this account
// (admin_reset_user_devices) — the support path for a user stuck at the
// registered-device login cap (e.g. lost/sold an old device). Harmless to run
// even below the cap, so the button is always available once at least
// one device is registered. Admins are exempt from the cap entirely
// (register_device() never records a row for them), so there's nothing
// to show or reset for an admin row.
function DevicesCell({ user, maxDevices }) {
  const [resetDevices, { isLoading, error }] = useResetUserDevicesMutation();
  const [justReset, setJustReset] = useState(false);

  if (user.is_admin) {
    return <span className={`${BADGE} ${BADGE_VARIANTS.violet}`}>Unlimited (admin)</span>;
  }

  async function handleReset() {
    const confirmed = window.confirm(
      `Reset registered devices for ${fullName(user)}? They'll need to sign in again from scratch.`,
    );
    if (!confirmed) return;

    const result = await resetDevices({ userId: user.id });
    if (!result.error) setJustReset(true);
  }

  return (
    <div>
      <span className={`${BADGE} ${user.deviceCount >= maxDevices ? BADGE_VARIANTS.amber : BADGE_VARIANTS.neutral}`}>
        {user.deviceCount}/{maxDevices} devices
      </span>
      {user.deviceCount > 0 && !justReset && (
        <div className="mt-1.5">
          <AppButton variant="outline" size="xs" onClick={handleReset} disabled={isLoading}>
            {isLoading ? "Resetting…" : "Reset devices"}
          </AppButton>
        </div>
      )}
      {justReset && <p className="mt-1 text-xs text-green-700">Devices reset.</p>}
      {error && <p className="mt-1 text-xs text-red-600">{error.message ?? "Could not reset devices."}</p>}
    </div>
  );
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
    pageSize: ADMIN_PAGE_SIZE,
    search,
    universityId: universityId || undefined,
    isVerified: verifiedFilter === "all" ? undefined : verifiedFilter === "verified",
    isAdmin: adminFilter === "all" ? undefined : adminFilter === "admin",
  });
  const { data: securitySettings } = useGetSecuritySettingsQuery();
  const maxDevices = securitySettings?.maxRegisteredDevices ?? SECURITY_DEFAULTS.maxRegisteredDevices;

  const rows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <Banner>{isError ? "Couldn't load students. Please refresh the page." : null}</Banner>

      <div className="flex flex-wrap items-center gap-3 overflow-x-hidden pb-2">
        <AdminSearchInput
          value={search}
          onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
          placeholder="Search by name or phone…"
        />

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
          <div className="overflow-x-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Phone</th>
                  <th className="px-4 py-3">University</th>
                  <th className="px-4 py-3">Program</th>
                  <th className="px-4 py-3">Branch</th>
                  <th className="px-4 py-3">College</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Devices</th>
                  <th className="px-4 py-3">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((user) => (
                  <tr key={user.id} className="align-top">
                    <td className="px-4 py-3 font-medium text-slate-900">{fullName(user)}</td>
                    <td className="px-4 py-3 text-slate-600">{user.phone || "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{user.university?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{user.program?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-600">{user.branch?.name ?? "—"}</td>
                    <td className="px-4 py-3 text-slate-600">
                      {user.college?.canonical_name ?? user.college_other_name ?? "—"}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1.5">
                        <span className={`${BADGE} ${user.is_verified ? BADGE_VARIANTS.green : BADGE_VARIANTS.neutral}`}>
                          {user.is_verified ? "Verified" : "Unverified"}
                        </span>
                        {user.is_admin && <span className={`${BADGE} ${BADGE_VARIANTS.violet}`}>Admin</span>}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <DevicesCell user={user} maxDevices={maxDevices} />
                    </td>
                    <td className="px-4 py-3 text-slate-500">{formatDateOrDash(user.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="border-t border-slate-100 px-4 py-3">
            <AdminPagination page={page} pageSize={ADMIN_PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
          </div>
        </div>
      )}
    </div>
  );
}
