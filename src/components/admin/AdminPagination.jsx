/** Build page tokens: numbers and `"ellipsis"` for a compact pager. */
export function getVisiblePages(page, totalPages) {
  if (totalPages <= 1) return [1];
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  const set = new Set([1, totalPages]);
  if (page <= 3) {
    for (let value = 1; value <= 5; value += 1) set.add(value);
  } else if (page >= totalPages - 2) {
    for (let value = totalPages - 4; value <= totalPages; value += 1) set.add(value);
  } else {
    for (let value = page - 1; value <= page + 1; value += 1) set.add(value);
  }

  const sorted = [...set].filter((value) => value >= 1 && value <= totalPages).sort((a, b) => a - b);
  const items = [];
  for (let index = 0; index < sorted.length; index += 1) {
    if (index > 0 && sorted[index] - sorted[index - 1] > 1) {
      items.push("ellipsis");
    }
    items.push(sorted[index]);
  }
  return items;
}

function Chevron({ direction }) {
  return (
    <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2.25} aria-hidden="true">
      {direction === "prev" ? (
        <path d="M15 6l-6 6 6 6" strokeLinecap="round" strokeLinejoin="round" />
      ) : (
        <path d="M9 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
      )}
    </svg>
  );
}

// Numbered pager: ‹ 1 2 3 4 5 … N › — used by admin list consoles.
export default function AdminPagination({ page, pageSize, totalCount, onPageChange, className = "" }) {
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  const from = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(page * pageSize, totalCount);
  const items = getVisiblePages(page, totalPages);
  const atStart = page <= 1;
  const atEnd = page >= totalPages;

  return (
    <div className={`mt-5 flex flex-wrap items-center justify-between gap-3 ${className}`.trim()}>
      <p className="text-[11px] text-slate-500">
        {totalCount === 0 ? "No results" : `Showing ${from}–${to} of ${totalCount}`}
      </p>

      <nav className="flex items-center gap-1" aria-label="Pagination">
        <button
          type="button"
          onClick={() => onPageChange(page - 1)}
          disabled={atStart}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
            atStart
              ? "cursor-default text-slate-300"
              : "cursor-pointer text-slate-500 hover:bg-blue-50 hover:text-blue-700"
          }`}
          aria-label="Previous page"
        >
          <Chevron direction="prev" />
        </button>

        {items.map((item, index) =>
          item === "ellipsis" ? (
            <span key={`ellipsis-${index}`} className="px-1 text-[12px] font-medium text-slate-400" aria-hidden="true">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              aria-label={`Page ${item}`}
              aria-current={item === page ? "page" : undefined}
              className={`inline-flex h-7 min-w-7 items-center justify-center rounded-md px-1.5 text-[12px] font-semibold transition-colors ${
                item === page
                  ? "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-200"
                  : "cursor-pointer text-slate-600 hover:bg-blue-50 hover:text-blue-700"
              }`}
            >
              {item}
            </button>
          ),
        )}

        <button
          type="button"
          onClick={() => onPageChange(page + 1)}
          disabled={atEnd}
          className={`inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors ${
            atEnd
              ? "cursor-default text-slate-300"
              : "cursor-pointer text-slate-500 hover:bg-blue-50 hover:text-blue-700"
          }`}
          aria-label="Next page"
        >
          <Chevron direction="next" />
        </button>
      </nav>
    </div>
  );
}
