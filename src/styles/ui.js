// Reusable Tailwind utility strings shared across form components.
// Keeps class lists DRY without reaching for `@apply` (which would
// fight the "utilities in JSX" approach) or duplicating the same long
// string in every form.
export const FORM_LABEL = "block text-sm font-semibold text-slate-700 mb-1";

export const FORM_INPUT =
  "block w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-900 " +
  "transition focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/15 " +
  "disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400";

export const BTN_PRIMARY =
  "w-full cursor-pointer rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition " +
  "hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";

export const BTN_SECONDARY =
  "cursor-pointer rounded-lg bg-slate-200 px-4 py-2 text-sm font-semibold text-slate-900 transition " +
  "hover:bg-slate-300 disabled:cursor-not-allowed disabled:opacity-60";

export const BTN_GOOGLE =
  "w-full cursor-pointer rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 " +
  "transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60";

export const LINK_BUTTON = "cursor-pointer font-semibold text-blue-600 hover:underline";

export const BANNER_ERROR =
  "rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700";

export const BANNER_SUCCESS =
  "rounded-xl border border-green-200 bg-green-50 px-3.5 py-3 text-sm text-green-700";

export const BANNER_WARNING =
  "rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800";

export const PAGE_CONTAINER = "mx-auto max-w-5xl px-4 py-3 sm:py-4";

// Full-width page shell used on analytics/list pages — 1rem inset from
// the sidebar (left) and viewport edge (right), minimal vertical pad.
export const PAGE_SHELL = "w-full pl-4 pr-4 py-3 sm:py-4";

// Primary content card on those pages (question lists, accordions, etc.).
export const CONTENT_CARD = "rounded-xl border border-slate-200 bg-white p-4 shadow-sm";

export const PAGE_TITLE = "text-2xl font-bold text-slate-900";

export const PAGE_SUBTITLE = "mt-1 text-sm text-slate-500";

export const CARD = "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm";

export const BADGE = "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold";

export const BADGE_VARIANTS = {
  neutral: "bg-slate-100 text-slate-700",
  blue: "bg-blue-50 text-blue-700",
  green: "bg-green-50 text-green-700",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-red-50 text-red-700",
  violet: "bg-violet-50 text-violet-700",
};

export const EMPTY_STATE = "rounded-2xl border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-sm text-slate-500";
