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
import ConfirmDialog from "../../components/core/ConfirmDialog";
import HoverPopover from "../../components/core/HoverPopover";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import {
  useGetAdminUsersQuery,
  useGetSecuritySettingsQuery,
  useGrantAdminSearchCreditsMutation,
  useResetUserDevicesMutation,
  useSetAllUsersSearchCreditsMutation,
} from "../../store/contentApi";
import { SECURITY_DEFAULTS } from "../../config/securityDefaults";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
import { formatDateTimeOrDash } from "../../utils/date";
import { describeDevice } from "../../utils/deviceFingerprint";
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

const FILTER_ROW_PAGE = 1000;

function collegeIdValue(collegeId) {
  return `id:${collegeId}`;
}

function collegeNameValue(name) {
  return `name:${name}`;
}

function splitCollegeSelection(selected) {
  const collegeIds = [];
  const collegeOtherNames = [];
  for (const value of selected) {
    if (typeof value === "string" && value.startsWith("name:")) {
      const name = value.slice("name:".length).trim();
      if (name) collegeOtherNames.push(name);
    } else if (typeof value === "string" && value.startsWith("id:")) {
      const id = Number(value.slice("id:".length));
      if (Number.isInteger(id)) collegeIds.push(id);
    }
  }
  return { collegeIds, collegeOtherNames };
}

/** Distinct universities, colleges, semesters, statuses, and roles that students actually have. */
async function loadStudentFilterFacets() {
  const rows = [];
  for (let from = 0; ; from += FILTER_ROW_PAGE) {
    const { data, error } = await supabase
      .from("app_user")
      .select("university_id, college_id, college_other_name, current_sem, is_verified, is_admin")
      .range(from, from + FILTER_ROW_PAGE - 1);
    if (error) break;
    const batch = data ?? [];
    rows.push(...batch);
    if (batch.length < FILTER_ROW_PAGE) break;
  }

  const universityIds = [...new Set(rows.map((row) => row.university_id).filter(Boolean))];
  const collegeIds = [...new Set(rows.map((row) => row.college_id).filter((id) => id != null))];
  const otherNames = [
    ...new Set(rows.map((row) => row.college_other_name?.trim()).filter(Boolean)),
  ].sort((a, b) => a.localeCompare(b));
  const semesters = [...new Set(rows.map((row) => row.current_sem).filter((sem) => sem != null))].sort(
    (a, b) => Number(a) - Number(b),
  );

  const [universityResult, collegeResult] = await Promise.all([
    universityIds.length > 0
      ? supabase.from("university").select("id, name").in("id", universityIds)
      : Promise.resolve({ data: [] }),
    collegeIds.length > 0
      ? supabase.from("engineering_colleges").select("id, canonical_name").in("id", collegeIds)
      : Promise.resolve({ data: [] }),
  ]);

  const universities = (universityResult.data ?? [])
    .map((university) => ({ value: university.id, label: university.name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const colleges = [
    ...(collegeResult.data ?? [])
      .map((college) => ({ value: collegeIdValue(college.id), label: college.canonical_name }))
      .sort((a, b) => a.label.localeCompare(b.label)),
    ...otherNames.map((name) => ({ value: collegeNameValue(name), label: name })),
  ];

  return {
    universities,
    colleges,
    semesters: semesters.map((sem) => ({ value: Number(sem), label: `Semester ${sem}` })),
    verified: VERIFIED_OPTIONS.filter((option) =>
      option.value === "verified" ? rows.some((row) => row.is_verified) : rows.some((row) => !row.is_verified),
    ),
    roles: ROLE_OPTIONS.filter((option) =>
      option.value === "admin" ? rows.some((row) => row.is_admin) : rows.some((row) => !row.is_admin),
    ),
  };
}

const HEADER_COLUMNS = [
  "Name",
  "Phone",
  "University",
  "Program",
  "Branch",
  "Semester",
  "College",
  "Status",
  "Credits",
  "Devices",
  "Joined",
];

const TABLE_COLUMNS = (
  <colgroup>
    <col className="w-[10%]" />
    <col className="w-[7%]" />
    <col className="w-[9%]" />
    <col className="w-[8%]" />
    <col className="w-[8%]" />
    <col className="w-[6%]" />
    <col className="w-[9%]" />
    <col className="w-[9%]" />
    <col className="w-[9%]" />
    <col className="w-[12%]" />
    <col className="w-[13%]" />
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
// Remaining search credits (admin_get_user_search_credits). Admins are
// exempt from credits, so they show "Unlimited".
function CreditsCell({ user }) {
  if (user.is_admin) {
    return <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${BADGE_VARIANTS.violet}`}>Unlimited</span>;
  }
  const credits = user.credits ?? 0;
  return (
    <span
      className={`${BADGE} px-1.5 py-0.5 text-[10px] tabular-nums ${
        credits > 0 ? BADGE_VARIANTS.green : BADGE_VARIANTS.neutral
      }`}
      title={`${credits} search credits left`}
    >
      {credits} {credits === 1 ? "credit" : "credits"}
    </span>
  );
}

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

  const devices = justReset ? [] : (user.devices ?? []);
  const deviceCount = devices.length;

  return (
    <div className="flex min-w-0 flex-col items-start gap-1">
      <span
        className={`${BADGE} px-1.5 py-0.5 text-[10px] ${
          deviceCount >= maxDevices ? BADGE_VARIANTS.amber : BADGE_VARIANTS.neutral
        }`}
      >
        {deviceCount}/{maxDevices} devices
      </span>
      {devices.length > 0 ? (
        <HoverPopover
          width={420}
          className="!block w-full min-w-0 max-w-full"
          content={
            <div className="space-y-2">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Registered devices</p>
              <ul className="space-y-2">
                {devices.map((device, index) => {
                  const rawLabel = device.label?.trim() || "";
                  const deviceName = describeDevice(rawLabel);
                  return (
                    <li key={`${device.label ?? "device"}-${index}`}>
                      <p
                        className={`text-[10px] font-semibold uppercase tracking-wide ${
                          device.isActive ? "text-green-700" : "text-slate-400"
                        }`}
                      >
                        {device.isActive ? "Active" : "Device"}
                      </p>
                      <p className="text-[12px] font-medium leading-snug text-slate-800">{deviceName}</p>
                      {rawLabel && rawLabel !== deviceName ? (
                        <p className="mt-0.5 text-[11px] leading-snug text-slate-500">{rawLabel}</p>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          }
        >
          <ul className="w-full min-w-0 space-y-0.5">
            {devices.map((device, index) => (
              <li key={`${device.label ?? "device"}-${index}`} className="flex min-w-0 items-center gap-1">
                <span className="block min-w-0 flex-1 truncate text-[10px] leading-snug text-slate-600">
                  {describeDevice(device.label)}
                </span>
                {device.isActive ? (
                  <span className="shrink-0 text-[9px] font-semibold text-green-700">Active</span>
                ) : null}
              </li>
            ))}
          </ul>
        </HoverPopover>
      ) : null}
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
  const [selectedCollegeIds, setSelectedCollegeIds] = useState([]);
  const [selectedSemesters, setSelectedSemesters] = useState([]);
  const [selectedVerified, setSelectedVerified] = useState([]);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [creditAmount, setCreditAmount] = useState("5");
  const [creditGrantDialog, setCreditGrantDialog] = useState(null);
  const [creditGrantFeedback, setCreditGrantFeedback] = useState(null);
  const [grantSearchCredits, { isLoading: isGrantingCredits }] = useGrantAdminSearchCreditsMutation();
  const [setAllUsersCredits, { isLoading: isSettingAllCredits }] = useSetAllUsersSearchCreditsMutation();
  const [universityFilterOptions, setUniversityFilterOptions] = useState([]);
  const [collegeFilterOptions, setCollegeFilterOptions] = useState([]);
  const [semesterFilterOptions, setSemesterFilterOptions] = useState([]);
  const [verifiedFilterOptions, setVerifiedFilterOptions] = useState([]);
  const [roleFilterOptions, setRoleFilterOptions] = useState([]);

  const resetToFirstPage = useAdminPageReset(setPage);

  useEffect(() => {
    let mounted = true;
    loadStudentFilterFacets().then((facets) => {
      if (!mounted) return;
      setUniversityFilterOptions(facets.universities);
      setCollegeFilterOptions(facets.colleges);
      setSemesterFilterOptions(facets.semesters);
      setVerifiedFilterOptions(facets.verified);
      setRoleFilterOptions(facets.roles);
    });
    return () => {
      mounted = false;
    };
  }, []);

  const universityLabelById = useMemo(
    () => new Map(universityFilterOptions.map((option) => [option.value, option.label])),
    [universityFilterOptions],
  );

  const collegeLabelById = useMemo(
    () => new Map(collegeFilterOptions.map((option) => [option.value, option.label])),
    [collegeFilterOptions],
  );

  const { collegeIds: selectedListedCollegeIds, collegeOtherNames } = splitCollegeSelection(selectedCollegeIds);

  const verifiedLabelById = useMemo(
    () => new Map(verifiedFilterOptions.map((option) => [option.value, option.label])),
    [verifiedFilterOptions],
  );

  const roleLabelById = useMemo(
    () => new Map(roleFilterOptions.map((option) => [option.value, option.label])),
    [roleFilterOptions],
  );

  const isVerified = singleBooleanFromSelection(selectedVerified, "verified", "unverified");
  const isAdmin = singleBooleanFromSelection(selectedRoles, "admin", "student");

  const { data, isLoading, isFetching, isError } = useGetAdminUsersQuery({
    page,
    pageSize: PAGE_SIZE,
    search,
    universityIds: selectedUniversityIds.length > 0 ? selectedUniversityIds : undefined,
    collegeIds: selectedListedCollegeIds.length > 0 ? selectedListedCollegeIds : undefined,
    collegeOtherNames: collegeOtherNames.length > 0 ? collegeOtherNames : undefined,
    semesters: selectedSemesters.length > 0 ? selectedSemesters : undefined,
    isVerified,
    isAdmin,
  });
  const { data: securitySettings } = useGetSecuritySettingsQuery();
  const maxDevices = securitySettings?.maxRegisteredDevices ?? SECURITY_DEFAULTS.maxRegisteredDevices;

  const rows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;
  const parsedCreditAmount = Number(creditAmount);
  const validCreditAmount = Number.isInteger(parsedCreditAmount) && parsedCreditAmount >= 1 && parsedCreditAmount <= 10000;
  const showTableHeader = !isLoading && rows.length > 0;

  async function confirmCreditGrant() {
    if (!creditGrantDialog) return;

    if (creditGrantDialog.mode === "setAll") {
      const targetBalance = creditGrantDialog.balance ?? 2;
      try {
        const result = await setAllUsersCredits({ balance: targetBalance }).unwrap();
        const affectedUsers = Number(result?.affected_users ?? 0);
        setCreditGrantFeedback({
          type: "success",
          message: `Set search credits to ${targetBalance} for ${affectedUsers} ${affectedUsers === 1 ? "user" : "users"}.`,
        });
        setCreditGrantDialog(null);
      } catch (setError) {
        setCreditGrantFeedback({
          type: "error",
          message: setError?.message ?? "Could not set search credits. Please try again.",
        });
      }
      return;
    }

    if (!validCreditAmount) return;

    try {
      const result = await grantSearchCredits({
        userId: creditGrantDialog.user?.id ?? null,
        credits: parsedCreditAmount,
      }).unwrap();
      const affectedUsers = Number(result?.affected_users ?? 0);
      setCreditGrantFeedback({
        type: "success",
        message: `Added ${parsedCreditAmount} search credits to ${affectedUsers} ${affectedUsers === 1 ? "user" : "users"}.`,
      });
      setCreditGrantDialog(null);
    } catch (grantError) {
      setCreditGrantFeedback({
        type: "error",
        message: grantError?.message ?? "Could not grant search credits. Please try again.",
      });
    }
  }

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
    for (const collegeId of selectedCollegeIds) {
      chips.push({
        key: `college-${collegeId}`,
        label: `College: ${collegeLabelById.get(collegeId) ?? "Selected"}`,
        onRemove: () => {
          setSelectedCollegeIds((current) => current.filter((value) => value !== collegeId));
          setPage(1);
        },
      });
    }
    for (const semester of selectedSemesters) {
      chips.push({
        key: `semester-${semester}`,
        label: `Semester ${semester}`,
        onRemove: () => {
          setSelectedSemesters((current) => current.filter((value) => value !== semester));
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
    selectedCollegeIds,
    selectedSemesters,
    selectedVerified,
    selectedRoles,
    universityLabelById,
    collegeLabelById,
    verifiedLabelById,
    roleLabelById,
  ]);

  function clearAllFilters() {
    setSearch("");
    setSelectedUniversityIds([]);
    setSelectedCollegeIds([]);
    setSelectedSemesters([]);
    setSelectedVerified([]);
    setSelectedRoles([]);
    setPage(1);
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>{isError ? "Couldn't load students. Please refresh the page." : null}</Banner>
          {creditGrantFeedback && (
            <p
              className={`mb-1.5 rounded-md px-2 py-1 text-[11px] ${
                creditGrantFeedback.type === "success"
                  ? "bg-emerald-50 text-emerald-800"
                  : "bg-red-50 text-red-700"
              }`}
              role="status"
            >
              {creditGrantFeedback.message}
            </p>
          )}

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

            {collegeFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="College"
                options={collegeFilterOptions}
                selected={selectedCollegeIds}
                onChange={resetToFirstPage(setSelectedCollegeIds)}
                compact
                alwaysSearchable
              />
            ) : null}

            {semesterFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="Semester"
                options={semesterFilterOptions}
                selected={selectedSemesters}
                onChange={resetToFirstPage(setSelectedSemesters)}
                compact
              />
            ) : null}

            {verifiedFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="Status"
                options={verifiedFilterOptions}
                selected={selectedVerified}
                onChange={resetToFirstPage(setSelectedVerified)}
                compact
              />
            ) : null}

            {roleFilterOptions.length > 0 ? (
              <MultiSelectFilter
                label="Role"
                options={roleFilterOptions}
                selected={selectedRoles}
                onChange={resetToFirstPage(setSelectedRoles)}
                compact
              />
            ) : null}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-blue-100 bg-blue-50/70 px-2 py-1.5">
            <label htmlFor="admin-credit-amount" className="text-[11px] font-semibold text-slate-700">
              Credits per user
            </label>
            <input
              id="admin-credit-amount"
              type="number"
              min="1"
              max="10000"
              step="1"
              value={creditAmount}
              onChange={(event) => {
                setCreditAmount(event.target.value);
                setCreditGrantFeedback(null);
              }}
              className="w-20 rounded border border-slate-300 bg-white px-2 py-1 text-[11px]"
            />
            <AppButton
              type="button"
              size="xs"
              disabled={!validCreditAmount || isGrantingCredits || isSettingAllCredits}
              onClick={() => {
                setCreditGrantFeedback(null);
                setCreditGrantDialog({ scope: "all" });
              }}
            >
              Grant to all existing users
            </AppButton>
            <AppButton
              type="button"
              variant="secondary"
              size="xs"
              disabled={isGrantingCredits || isSettingAllCredits}
              onClick={() => {
                setCreditGrantFeedback(null);
                setCreditGrantDialog({ mode: "setAll", balance: 2 });
              }}
              data-testid="admin-set-all-credits-2-btn"
            >
              Set all users' credits to 2
            </AppButton>
            <span className="text-[10px] text-slate-500">Whole number, 1–10,000</span>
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
                      <AppButton
                        type="button"
                        variant="secondary"
                        size="xs"
                        className="mt-1 h-5 w-auto px-1.5 text-[9px]"
                        disabled={!validCreditAmount || isGrantingCredits}
                        onClick={() => {
                          setCreditGrantFeedback(null);
                          setCreditGrantDialog({ scope: "user", user });
                        }}
                      >
                        Add {validCreditAmount ? parsedCreditAmount : "credits"}
                      </AppButton>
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
                    <td className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-600">
                      {user.current_sem ? `Sem ${user.current_sem}` : "—"}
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
                    <td className="whitespace-nowrap px-3 py-2">
                      <CreditsCell user={user} />
                    </td>
                    <td className="min-w-0 px-3 py-2">
                      <DevicesCell user={user} maxDevices={maxDevices} />
                    </td>
                    <td className="whitespace-nowrap px-3 py-2 text-[11px] text-slate-500">
                      {formatDateTimeOrDash(user.created_at)}
                    </td>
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
      {creditGrantDialog && (
        <ConfirmDialog
          title={
            creditGrantDialog.mode === "setAll"
              ? `Set all users' credits to ${creditGrantDialog.balance ?? 2}?`
              : creditGrantDialog.scope === "all"
                ? "Grant credits to all users?"
                : "Grant search credits?"
          }
          message={
            creditGrantDialog.mode === "setAll"
              ? `Replace every existing user's search credit balance with ${creditGrantDialog.balance ?? 2} credits? This overwrites their current balance.`
              : creditGrantDialog.scope === "all"
                ? `Add ${parsedCreditAmount} search credits to every existing user account? This cannot be undone.`
                : `Add ${parsedCreditAmount} search credits to ${fullName(creditGrantDialog.user)}? This cannot be undone.`
          }
          confirmLabel={
            creditGrantDialog.mode === "setAll"
              ? `Set all to ${creditGrantDialog.balance ?? 2} credits`
              : "Grant credits"
          }
          loading={isGrantingCredits || isSettingAllCredits}
          onCancel={() => setCreditGrantDialog(null)}
          onConfirm={confirmCreditGrant}
        />
      )}
    </div>
  );
}
