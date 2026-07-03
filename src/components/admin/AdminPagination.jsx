import { BTN_SECONDARY } from "../../styles/ui";

// Shared Prev/Next + "Page X of Y" control for the admin Users/Payments
// consoles — both keep pagination state as local useState in their own
// page component, so this only needs the current page/total and a
// change handler, no data-fetching of its own.
export default function AdminPagination({ page, pageSize, totalCount, onPageChange }) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const from = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalCount);

  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-xs text-slate-500">
        {totalCount === 0 ? "No results" : `Showing ${from}–${to} of ${totalCount}`}
      </p>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={page <= 1}
          className={`${BTN_SECONDARY} w-auto px-3 py-1.5 text-xs`}
        >
          Prev
        </button>
        <span className="text-xs font-semibold text-slate-600">
          Page {page} of {totalPages}
        </span>
        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={page >= totalPages}
          className={`${BTN_SECONDARY} w-auto px-3 py-1.5 text-xs`}
        >
          Next
        </button>
      </div>
    </div>
  );
}
