import { useEffect, useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import {
  ADMIN_LIST_PAGE_SIZE,
  AdminFilterChip,
  AdminStickyTableHeader,
  TruncatedText,
} from "../../components/admin/adminListUi";
import AdminSearchInput, { useAdminPageReset } from "../../components/admin/adminTableUtils";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import { useGetAdminUsersQuery, useGetSecuritySettingsQuery, useResetUserDevicesMutation } from "../../store/contentApi";
import { SECURITY_DEFAULTS } from "../../config/securityDefaults";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
import { formatDateOrDash } from "../../utils/date";
import { supabase } from "../../utils/supabase";

const PAGE_SIZE = ADMIN_LIST_PAGE_SIZE;

const VERIFIED_OPTIONS = [
  { value: "verified", label: "Verified" },
  { value: "unverified", label: "Unverified" },
];

const ROLE_OPTIONS = [
  { value: "admin", label: "Admins" },
  { value: "student", label: "Students" },
];

const HEADER_COLUMNS = [
  "Name",
  "Phone",
  "University",
  "Program",
  "Branch",
  "College",
  "Status",
  "Devices",
  "Joined",
];

const TABLE_COLUMNS = (
  <colgroup>
    <col className="w-[14%]" />
    <col className="w-[10%]" />
    <col className="w-[12%]" />
    <col className="w-[11%]" />
    <col className="w-[10%]" />
    <col className="w-[12%]" />
    <col className="w-[11%]" />
    <col className="w-[12%]" />
    <col className="w-[8%]" />
  </colgroup>
);

function fullName(user) {
  return user.full_name || [user.first_name, user.last_name].filter(Boolean).join(" ") || "—";
}

/** Map multi-select status/role picks to a single boolean filter (or none). */
function singleBooleanFromSelection(selected, trueValue, falseValue) {
  const hasTrue = selected.includes(trueValue);
  const hasFalse = selected.includes(falseValue);
  if (hasTrue === hasFalse) return undefined;
  return hasTrue;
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
    return <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.violet}`}>Unlimited (admin)</span>;
  }

  async function handleReset() {
    const confirmed = window.confirm(
      `Reset registered devices for ${fullName(user)}? They'll need to sign in again from scratch.`,
    );
    if (!confirmed) return;

    try {
      await resetDevices({ userId: user.id }).unwrap();
      setJustReset(true);
    } catch {
      // error surface via mutation state below
    }
  }

  const deviceCount = justReset ? 0 : user.deviceCount;

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <span
        className={`${BADGE} px-1.5 py-0.5 text-[10px] ${
          deviceCount >= maxDevices ? BADGE_VARIANTS.amber : BADGE_VARIANTS.neutral
        }`}
      >
        {deviceCount}/{maxDevices} devices
      </span>
      {deviceCount > 0 && !justReset ? (
        <AppButton
          type="button"
          variant="secondary"
          size="xs"
          className="w-auto max-w-full whitespace-nowrap px-2 py-1 text-[10px] font-semibold leading-none"
          onClick={handleReset}
          disabled={isLoading}
          aria-label={`Reset devices for ${fullName(user)}`}
        >
          {isLoading ? "Resetting…" : "Reset"}
        </AppButton>
      ) : null}
      {justReset ? <p className="text-[10px] font-medium text-green-700">Devices reset.</p> : null}
      {error ? <p className="text-[10px] text-red-600">{error.message ?? "Could not reset devices."}</p> : null}
    </div>
  );
}

export default function AdminUsersPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedUniversityIds, setSelectedUniversityIds] = useState([]);
  const [selectedVerified, setSelectedVerified] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [universities, setUniversities] = useState([]);

  const resetToFirstPage = useAdminPageReset(setPage);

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

  const universityFilterOptions = useMemo(
    () => universities.map((university) => ({ value: university.id, label: university.name })),
    [universities],
  );

  const universityLabelById = useMemo(
    () => new Map(universityFilterOptions.map((option) => [option.value, option.label])),
    [universityFilterOptions],
  );

  const verifiedLabelById = useMemo(
    () => new Map(VERIFIED_OPTIONS.map((option) => [option.value, option.label])),
    [],
  );

  const roleLabelById = useMemo(() => new Map(ROLE_OPTIONS.map((option) => [option.value, option.label])), []);

  const isVerified = singleBooleanFromSelection(selectedVerified, "verified", "unverified");
  const isAdmin = singleBooleanFromSelection(selectedRoles, "admin", "student");

  const { data, isLoading, isFetching, isError } = useGetAdminUsersQuery({
    page,
    pageSize: PAGE_SIZE,
    search,
    universityIds: selectedUniversityIds.length > 0 ? selectedUniversityIds : undefined,
    isVerified,
    isAdmin,
  });
  const { data: securitySettings } = useGetSecuritySettingsQuery();
  const maxDevices = securitySettings?.maxRegisteredDevices ?? SECURITY_DEFAULTS.maxRegisteredDevices;

  const rows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;
  const showTableHeader = !isLoading && rows.length > 0;

  const activeChips = useMemo(() => {
    const chips = [];
    const trimmedSearch = search.trim();
    if (trimmedSearch) {
      chips.push({
        key: "search",
        label: `Search: ${trimmedSearch}`,
        onRemove: () => {
          setSearch("");
          setPage(1);
        },
      });
    }
    for (const universityId of selectedUniversityIds) {
      chips.push({
        key: `university-${universityId}`,
        label: `University: ${universityLabelById.get(universityId) ?? "Selected"}`,
        onRemove: () => {
          setSelectedUniversityIds((current) => current.filter((value) => value !== universityId));
          setPage(1);
        },
      });
    }
    for (const value of selectedVerified) {
      chips.push({
        key: `verified-${value}`,
        label: verifiedLabelById.get(value) ?? value,
        onRemove: () => {
          setSelectedVerified((current) => current.filter((item) => item !== value));
          setPage(1);
        },
      });
    }
    for (const value of selectedRoles) {
      chips.push({
        key: `role-${value}`,
        label: roleLabelById.get(value) ?? value,
        onRemove: () => {
          setSelectedRoles((current) => current.filter((item) => item !== value));
          setPage(1);
        },
      });
    }
    return chips;
  }, [
    search,
    selectedUniversityIds,
    selectedVerified,
    selectedRoles,
    universityLabelById,
    verifiedLabelById,
    roleLabelById,
  ]);

  function clearAllFilters() {
    setSearch("");
    setSelectedUniversityIds([]);
    setSelectedVerified([]);
    setSelectedRoles([]);
    setPage(1);
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>{isError ? "Couldn't load students. Please refresh the page." : null}</Banner>

          <div className="flex flex-wrap items-center gap-1.5">
            <AdminSearchInput
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              placeholder="Name or phone…"
              className="w-44"
              compact
            />

            {universityFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="University"
                options={universityFilterOptions}
                selected={selectedUniversityIds}
                onChange={resetToFirstPage(setSelectedUniversityIds)}
                compact
                alwaysSearchable
              />
            ) : null}

            <MultiSelectFilter
              label="Status"
              options={VERIFIED_OPTIONS}
              selected={selectedVerified}
              onChange={resetToFirstPage(setSelectedVerified)}
              compact
            />

            <MultiSelectFilter
              label="Role"
              options={ROLE_OPTIONS}
              selected={selectedRoles}
              onChange={resetToFirstPage(setSelectedRoles)}
              compact
            />
          </div>

          {activeChips.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {activeChips.map((chip) => (
                <AdminFilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
              ))}
              <AppButton
                type="button"
                variant="secondary"
                size="xs"
                className="h-5 w-auto px-1.5 text-[9px]"
                onClick={clearAllFilters}
              >
                Clear all
              </AppButton>
            </div>
          ) : null}
        </div>

        {showTableHeader ? (
          <AdminStickyTableHeader columns={HEADER_COLUMNS} colgroup={TABLE_COLUMNS} />
        ) : null}
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto px-3 lg:px-5 ${showTableHeader ? "pb-2" : "py-2"}`}>
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading students…" />
          </div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>No students match your filters.</div>
        ) : (
          <div
            className={`overflow-hidden border border-t-0 border-slate-200 bg-white shadow-sm ${
              isFetching ? "opacity-60" : ""
            }`}
          >
            <table className="w-full table-fixed text-left text-[12px]">
              {TABLE_COLUMNS}
              <tbody className="divide-y divide-slate-100">
                {rows.map((user) => (
                  <tr key={user.id} className="align-top">
                    <td className="min-w-0 px-3 py-2">
                      <TruncatedText
                        text={fullName(user)}
                        popoverTitle="Name"
                        className="text-[12px] font-medium leading-snug text-slate-900"
                      />
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-600">{user.phone || "—"}</td>
                    <td className="min-w-0 px-3 py-2">
                      <TruncatedText text={user.university?.name ?? "—"} popoverTitle="University" />
                    </td>
                    <td className="min-w-0 px-3 py-2">
                      <TruncatedText text={user.program?.name ?? "—"} popoverTitle="Program" />
                    </td>
                    <td className="min-w-0 px-3 py-2">
                      <TruncatedText text={user.branch?.name ?? "—"} popoverTitle="Branch" />
                    </td>
                    <td className="min-w-0 px-3 py-2">
                      <TruncatedText
                        text={user.college?.canonical_name ?? user.college_other_name ?? "—"}
                        popoverTitle="College"
                      />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1">
                        <span
                          className={`${BADGE} px-1.5 py-0.5 text-[10px] ${
                            user.is_verified ? BADGE_VARIANTS.green : BADGE_VARIANTS.neutral
                          }`}
                        >
                          {user.is_verified ? "Verified" : "Unverified"}
                        </span>
                        {user.is_admin ? (
                          <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.violet}`}>Admin</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <DevicesCell user={user} maxDevices={maxDevices} />
                    </td>
                    <td className="px-3 py-2 text-[11px] text-slate-500">{formatDateOrDash(user.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="sticky bottom-0 z-20 shrink-0 border-t border-slate-200/90 bg-white/95 px-3 py-1.5 backdrop-blur-sm lg:px-5">
        <AdminPagination
          page={page}
          pageSize={PAGE_SIZE}
          totalCount={totalCount}
          onPageChange={setPage}
          className="mt-0 text-[11px]"
        />
      </div>
    </div>
  );
}
