import { useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import AdminSearchInput, { ADMIN_PAGE_SIZE, useAdminPageReset } from "../../components/admin/adminTableUtils";
import Banner from "../../components/core/Banner";
import HoverPopover from "../../components/core/HoverPopover";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import { useGetAdminSecurityEventsQuery } from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE, FORM_INPUT } from "../../styles/ui";
import { formatDate, formatDateTimeOrDash } from "../../utils/date";

// Populated by register_device() (02_permissions.sql) — see comments
// there and on the user_device/security_event tables (01_schema.sql)
// for the registered-device login cap design this feeds.
const EVENT_TYPE_LABELS = {
  blocked_third_device: "Blocked over device limit",
  device_signed_out: "Device signed out by new login",
};

const EVENT_TYPE_BADGE_VARIANTS = {
  blocked_third_device: BADGE_VARIANTS.red,
  device_signed_out: BADGE_VARIANTS.amber,
};

const EVENT_TYPE_FILTER_OPTIONS = Object.entries(EVENT_TYPE_LABELS).map(([value, label]) => ({ value, label }));

function userLabel(row) {
  return row.user?.full_name || row.user?.phone || (row.user_id ? "Unknown user" : "Deleted user");
}

function FilterChip({ label, onRemove }) {
  return (
    <button
      type="button"
      onClick={onRemove}
      className="inline-flex items-center gap-1 rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
    >
      <span>{label}</span>
      <span aria-hidden="true" className="text-slate-400">×</span>
    </button>
  );
}

export default function AdminSecurityEventsPage() {
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [selectedEventTypes, setSelectedEventTypes] = useState([]);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");

  const resetToFirstPage = useAdminPageReset(setPage);

  const { data, isLoading, isFetching, isError } = useGetAdminSecurityEventsQuery({
    page,
    pageSize: ADMIN_PAGE_SIZE,
    eventTypes: selectedEventTypes.length > 0 ? selectedEventTypes : undefined,
    dateFrom: dateFrom ? new Date(dateFrom).toISOString() : undefined,
    dateTo: dateTo ? new Date(`${dateTo}T23:59:59.999`).toISOString() : undefined,
  });

  const allRows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;

  // Search is client-side (against this page's rows) since it spans a
  // joined user's name/phone plus free-text device labels — no single
  // indexed column PostgREST could filter on server-side cheaply here,
  // and this admin feed is low-volume enough that it doesn't need to be.
  const trimmedSearch = search.trim().toLowerCase();
  const rows = trimmedSearch
    ? allRows.filter((row) =>
        [userLabel(row), row.device_label, row.other_device_label, row.detail]
          .filter(Boolean)
          .some((text) => text.toLowerCase().includes(trimmedSearch)),
      )
    : allRows;

  const activeFilterChips = useMemo(() => {
    const chips = [];

    for (const value of selectedEventTypes) {
      chips.push({
        key: `event-${value}`,
        label: `Event: ${EVENT_TYPE_LABELS[value] ?? value}`,
        onRemove: () => resetToFirstPage(setSelectedEventTypes)(selectedEventTypes.filter((item) => item !== value)),
      });
    }

    if (dateFrom) {
      chips.push({ key: "date-from", label: `From: ${formatDate(dateFrom)}`, onRemove: () => resetToFirstPage(setDateFrom)("") });
    }

    if (dateTo) {
      chips.push({ key: "date-to", label: `To: ${formatDate(dateTo)}`, onRemove: () => resetToFirstPage(setDateTo)("") });
    }

    if (search.trim()) {
      chips.push({ key: "search", label: `Search: ${search.trim()}`, onRemove: () => resetToFirstPage(setSearch)("") });
    }

    return chips;
  }, [dateFrom, dateTo, resetToFirstPage, search, selectedEventTypes]);

  function clearAllFilters() {
    setPage(1);
    setSearch("");
    setSelectedEventTypes([]);
    setDateFrom("");
    setDateTo("");
  }

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold text-slate-900">Security activity</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-600">
          Unusual login activity for the registered-device limit — blocked sign-ins once the cap is reached,
          and devices signed out because the account was signed in elsewhere.
        </p>
      </div>

      <Banner>{isError ? "Couldn't load security activity. Please refresh the page." : null}</Banner>

      <div className="mb-3 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-slate-50/60 p-3">
        <AdminSearchInput
          value={search}
          onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
          placeholder="Search user, device…"
          className="w-full sm:w-64"
        />

        <MultiSelectFilter
          label="Event"
          options={EVENT_TYPE_FILTER_OPTIONS}
          selected={selectedEventTypes}
          onChange={resetToFirstPage(setSelectedEventTypes)}
          alwaysSearchable
          showSelectedSummary
        />

        <label className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500">
          From
          <input
            type="date"
            value={dateFrom}
            onChange={(e) => resetToFirstPage(setDateFrom)(e.target.value)}
            className={`${FORM_INPUT} w-40 text-sm`}
          />
        </label>

        <label className="flex shrink-0 items-center gap-1.5 text-xs font-medium text-slate-500">
          To
          <input
            type="date"
            value={dateTo}
            onChange={(e) => resetToFirstPage(setDateTo)(e.target.value)}
            className={`${FORM_INPUT} w-40 text-sm`}
          />
        </label>
      </div>

      {activeFilterChips.length > 0 && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {activeFilterChips.map((chip) => (
            <FilterChip key={chip.key} label={chip.label} onRemove={chip.onRemove} />
          ))}
          <button
            type="button"
            onClick={clearAllFilters}
            className="text-xs font-medium text-slate-500 hover:text-slate-700"
          >
            Clear all
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="mt-10 flex justify-center">
          <Loader label="Loading security activity…" />
        </div>
      ) : rows.length === 0 ? (
        <div className={`${EMPTY_STATE} mt-6`}>No unusual activity matches your filters.</div>
      ) : (
        <div className={`mt-6 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm ${isFetching ? "opacity-60" : ""}`}>
          <div className="overflow-x-hidden">
            <table className="w-full table-fixed text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5">Date</th>
                  <th className="px-4 py-2.5">User</th>
                  <th className="px-4 py-2.5">Event</th>
                  <th className="px-4 py-2.5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="align-top hover:bg-slate-50/70">
                    <td className="max-w-[8rem] truncate px-4 py-2.5 text-xs text-slate-500">
                      {formatDateTimeOrDash(row.created_at)}
                    </td>
                    <td className="max-w-[10rem] truncate px-4 py-2.5 font-medium text-slate-900">
                      {userLabel(row)}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className={`${BADGE} ${EVENT_TYPE_BADGE_VARIANTS[row.event_type] ?? BADGE_VARIANTS.neutral}`}>
                        {EVENT_TYPE_LABELS[row.event_type] ?? row.event_type}
                      </span>
                    </td>
                    <td className="max-w-[26rem] px-4 py-2.5">
                      <div className="flex items-start gap-1.5">
                        <p className="min-w-0 flex-1 truncate text-slate-600">{row.detail}</p>
                        <HoverPopover
                          content={
                            <div className="space-y-1.5">
                              <p>{row.detail}</p>
                              {row.device_label && (
                                <p className="break-all text-slate-500">Device: {row.device_label}</p>
                              )}
                              {row.other_device_label && (
                                <p className="break-all text-slate-500">Other device: {row.other_device_label}</p>
                              )}
                            </div>
                          }
                        >
                          <span aria-hidden="true" className="shrink-0 cursor-default text-slate-400">ⓘ</span>
                        </HoverPopover>
                      </div>
                    </td>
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
