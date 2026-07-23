import { SearchIcon } from "../icons";
import { BADGE_VARIANTS, FORM_INPUT } from "../../styles/ui";

export default function AdminSearchInput({
  value,
  onChange,
  placeholder,
  className = "w-64",
  compact = false,
}) {
  return (
    <div className={`relative shrink-0 ${className}`}>
      <SearchIcon
        className={`pointer-events-none absolute top-1/2 -translate-y-1/2 text-slate-400 ${
          compact ? "left-2 h-3 w-3" : "left-3 h-4 w-4"
        }`}
      />
      <input
        type="text"
        value={value}
        onChange={onChange}
        placeholder={placeholder}
        className={`${FORM_INPUT} ${compact ? "h-6 py-0.5 pl-7 text-[10px] leading-tight" : "pl-9 text-sm"}`}
      />
    </div>
  );
}

/** Reset pagination to page 1 when a filter changes. */
export function useAdminPageReset(setPage) {
  return (setter) => (value) => {
    setter(value);
    setPage(1);
  };
}

export const ADMIN_PAGE_SIZE = 15;

export const ADMIN_ORDER_STATUS_BADGE = {
  pending: BADGE_VARIANTS.amber,
  completed: BADGE_VARIANTS.green,
  failed: BADGE_VARIANTS.red,
  expired: BADGE_VARIANTS.neutral,
};

export const ADMIN_STATUS_FILTER_OPTIONS = [
  { value: "pending", label: "Pending" },
  { value: "completed", label: "Completed" },
  { value: "failed", label: "Failed" },
  { value: "expired", label: "Expired" },
];
