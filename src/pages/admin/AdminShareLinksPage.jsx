import { useState } from "react";
import AdminPagination from "../../components/admin/AdminPagination";
import AdminSearchInput, { ADMIN_PAGE_SIZE, useAdminPageReset } from "../../components/admin/adminTableUtils";
import AppButton from "../../components/core/AppButton";
import Banner from "../../components/core/Banner";
import Loader from "../../components/core/Loader";
import { useToast } from "../../context/ToastContext";
import { useGetAdminReportShareLinksQuery, useRevokeAdminReportShareLinkMutation } from "../../store/contentApi";
import { BADGE, BADGE_VARIANTS, EMPTY_STATE } from "../../styles/ui";
import { formatDateTimeOrDash } from "../../utils/date";
import { reportSharePath } from "../../utils/reportShare";

// Admin control over shared Predicted Questions links (see
// supabase/migrations/20261218103000_admin_report_share_links.sql).
const STATUS_FILTERS = [
  { value: "active", label: "Active" },
  { value: "expired", label: "Expired" },
  { value: "not_shared", label: "Not shared" },
  { value: "all", label: "All reports" },
];

function linkStatus(row) {
  if (!row.share_token) return "not_shared";
  const now = new Date();
  const expired =
    !row.report_is_active ||
    (row.report_expires_at && new Date(row.report_expires_at) <= now) ||
    !row.share_expires_at ||
    new Date(row.share_expires_at) <= now;
  return expired ? "expired" : "active";
}

const STATUS_BADGE = {
  active: BADGE_VARIANTS.green,
  expired: BADGE_VARIANTS.amber,
  not_shared: BADGE_VARIANTS.neutral,
};

const STATUS_LABEL = { active: "Active", expired: "Expired", not_shared: "Not shared" };

function ownerLabel(row) {
  return row.user_name || row.user_phone || "Deleted user";
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    let ok;
    try {
      ok = document.execCommand("copy");
    } catch {
      ok = false;
    }
    document.body.removeChild(area);
    return ok;
  }
}

export default function AdminShareLinksPage() {
  const { showToast } = useToast();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("active");
  const [confirming, setConfirming] = useState(null);
  const resetToFirstPage = useAdminPageReset(setPage);

  const { data, isLoading, isFetching, isError } = useGetAdminReportShareLinksQuery({
    page,
    pageSize: ADMIN_PAGE_SIZE,
    search,
    status,
  });
  const [revokeLink, { isLoading: revoking }] = useRevokeAdminReportShareLinkMutation();

  const rows = data?.rows ?? [];
  const totalCount = data?.totalCount ?? 0;
  const showTable = !isLoading && rows.length > 0;

  async function handleCopy(row) {
    const url = `${window.location.origin}${reportSharePath(row.share_token)}`;
    const ok = await copyText(url);
    showToast(ok ? "Share link copied" : "Couldn't copy the link.", ok ? undefined : { type: "error" });
  }

  async function handleRevoke(row) {
    try {
      await revokeLink(row.report_id).unwrap();
      showToast(`Sharing stopped for "${row.subject_name}". The old link no longer works.`);
    } catch (error) {
      showToast(error?.message || "Couldn't stop sharing. Please try again.", { type: "error" });
    } finally {
      setConfirming(null);
    }
  }

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="sticky top-0 z-20 shrink-0 border-b border-slate-200/90 bg-slate-50/95 backdrop-blur-sm">
        <div className="px-3 pt-2 pb-1.5 lg:px-5">
          <Banner>{isError ? "Couldn't load share links. Please refresh the page." : null}</Banner>

          <div className="flex flex-wrap items-center gap-1.5">
            <AdminSearchInput
              value={search}
              onChange={(e) => resetToFirstPage(setSearch)(e.target.value)}
              placeholder="Subject, student, USN, token…"
              className="w-52"
              compact
            />
            <div className="flex flex-wrap gap-1">
              {STATUS_FILTERS.map((option) => (
                <AppButton
                  key={option.value}
                  type="button"
                  size="xs"
                  variant="filter"
                  active={status === option.value}
                  onClick={() => resetToFirstPage(setStatus)(option.value)}
                >
                  {option.label}
                </AppButton>
              ))}
            </div>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            {status === "not_shared"
              ? "Reports nobody is sharing. They can still be shared again from the app."
              : "Every report a student has turned into a public preview link. Stopping a link kills it everywhere immediately."}
          </p>
        </div>
      </div>

      <div className={`min-h-0 flex-1 overflow-y-auto px-3 lg:px-5 ${showTable ? "pb-2" : "py-2"}`}>
        {isLoading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading share links…" />
          </div>
        ) : rows.length === 0 ? (
          <div className={`${EMPTY_STATE} text-xs`}>No reports match your filters.</div>
        ) : (
          <div
            className={`overflow-hidden border border-slate-200 bg-white shadow-sm ${isFetching ? "opacity-60" : ""}`}
          >
            <table className="w-full table-fixed text-left text-[12px]">
              <thead className="bg-slate-100/95 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="w-[38%] px-2.5 py-1.5 sm:w-[30%] sm:px-3">Subject</th>
                  <th className="w-[30%] px-2.5 py-1.5 sm:w-[20%] sm:px-3">Student</th>
                  <th className="w-[14%] px-2.5 py-1.5 sm:px-3">Status</th>
                  <th className="hidden px-3 py-1.5 md:table-cell">Shared</th>
                  <th className="px-3 py-1.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const st = linkStatus(row);
                  const isConfirming = confirming === row.report_id;
                  return (
                    <tr key={row.report_id} className="align-top">
                      <td className="px-2.5 py-2 sm:px-3">
                        <p className="line-clamp-2 font-medium text-slate-900 sm:truncate">{row.subject_name || "Untitled subject"}</p>
                        <p className="truncate text-[11px] text-slate-500">
                          {row.question_count || 0} questions
                          {row.share_token ? ` · …${row.share_token.slice(-6)}` : ""}
                        </p>
                      </td>
                      <td className="px-2.5 py-2 sm:px-3">
                        <p className="truncate text-slate-800">{ownerLabel(row)}</p>
                        {row.user_phone && <p className="truncate text-[11px] text-slate-500">{row.user_phone}</p>}
                      </td>
                      <td className="px-2.5 py-2 sm:px-3">
                        <span className={`${BADGE} px-1.5 py-0.5 text-[10px] ${STATUS_BADGE[st]}`}>
                          {STATUS_LABEL[st]}
                        </span>
                        <p className="mt-0.5 truncate text-[10px] text-slate-400">
                          link exp. {formatDateTimeOrDash(row.share_expires_at)}
                        </p>
                      </td>
                      <td className="hidden px-3 py-2 text-[11px] text-slate-500 md:table-cell">
                        {row.share_token ? formatDateTimeOrDash(row.link_updated_at) : "—"}
                      </td>
                      <td className="px-2.5 py-2 sm:px-3">
                        {st !== "active" ? (
                          <span className="block text-right text-[11px] text-slate-400">—</span>
                        ) : isConfirming ? (
                          <div className="flex flex-wrap justify-end gap-1">
                            <AppButton size="xs" variant="danger" disabled={revoking} onClick={() => handleRevoke(row)}>
                              {revoking ? "Stopping…" : "Confirm"}
                            </AppButton>
                            <AppButton size="xs" variant="secondary" disabled={revoking} onClick={() => setConfirming(null)}>
                              Cancel
                            </AppButton>
                          </div>
                        ) : (
                          <div className="flex flex-col items-end gap-1 sm:flex-row sm:flex-wrap sm:justify-end">
                            <AppButton size="xs" variant="outline" onClick={() => handleCopy(row)}>
                              Copy
                            </AppButton>
                            <AppButton size="xs" variant="danger" onClick={() => setConfirming(row.report_id)}>
                              Stop
                            </AppButton>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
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
