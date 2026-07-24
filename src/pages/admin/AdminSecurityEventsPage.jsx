import { useMemo, useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import { AdminDateFilter, AdminFilterChip } from "../../components/admin/adminListUi";
import AdminSearchInput, { ADMIN_PAGE_SIZE, useAdminPageReset } from "../../components/admin/adminTableUtils";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import HoverPopover from "../../components/core/HoverPopover";
import Loader from "../../components/core/Loader";
import MultiSelectFilter from "../../components/core/MultiSelectFilter";
import { useGetAdminSecurityEventsQuery } from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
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

  const showTable = !isLoading && rows.length > 0;

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>{isError ? "Couldn't load security activity. Please refresh the page." : null}</Banner>

          <div className="flex flex-wrap items-center gap-1.5">
            <AdminSearchInput
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              placeholder="User, device…"
              className="w-44"
              compact
            />

            <MultiSelectFilter
              label="Event"
              options={EVENT_TYPE_FILTER_OPTIONS}
              selected={selectedEventTypes}
              onChange={resetToFirstPage(setSelectedEventTypes)}
              compact
            />

            <AdminDateFilter label="From" value={dateFrom} onChange={resetToFirstPage(setDateFrom)} />
            <AdminDateFilter label="To" value={dateTo} onChange={resetToFirstPage(setDateTo)} />
          </div>

          {activeFilterChips.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap items-center gap-1">
              {activeFilterChips.map((chip) => (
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
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto px-3 lg:px-5 ${showTable ? "pb-2" : "py-2"}`}>
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading security activity…" />
          </div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>No unusual activity matches your filters.</div>
        ) : (
          <div
            className={`overflow-hidden border border-slate-200 bg-white shadow-sm ${
              isFetching ? "opacity-60" : ""
            }`}
          >
            <table className="w-full table-fixed text-left text-[12px]">
              <thead className="bg-slate-100/95 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-3 py-1.5">Date</th>
                  <th className="px-3 py-1.5">User</th>
                  <th className="px-3 py-1.5">Event</th>
                  <th className="px-3 py-1.5">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => (
                  <tr key={row.id} className="align-top">
                    <td className="max-w-[8rem] truncate px-3 py-2 text-[11px] text-slate-500">
                      {formatDateTimeOrDash(row.created_at)}
                    </td>
                    <td className="max-w-[10rem] truncate px-3 py-2 text-[12px] font-medium text-slate-900">
                      {userLabel(row)}
                    </td>
                    <td className="px-3 py-2">
                      <span
                        className={`${BADGE} px-1.5 py-0.5 text-[10px] ${
                          EVENT_TYPE_BADGE_VARIANTS[row.event_type] ?? BADGE_VARIANTS.neutral
                        }`}
                      >
                        {EVENT_TYPE_LABELS[row.event_type] ?? row.event_type}
                      </span>
                    </td>
                    <td className="max-w-[26rem] px-3 py-2">
                      <div className="flex items-start gap-1.5">
                        <p className="min-w-0 flex-1 truncate text-[11px] text-slate-600">{row.detail}</p>
                        <HoverPopover
                          content={
                            <div className="space-y-1.5 text-[12px]">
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
                          <span aria-hidden="true" className="shrink-0 cursor-default text-slate-400">
                            ⓘ
                          </span>
                        </HoverPopover>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="border-t border-slate-100 px-3 py-2">
              <AdminPagination page={page} pageSize={ADMIN_PAGE_SIZE} totalCount={totalCount} onPageChange={setPage} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
