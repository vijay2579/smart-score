// Reusable Tailwind utility strings shared across form components.
// Keeps class lists DRY without reaching for `@apply` (which would
// fight the "utilities in JSX" approach) or duplicating the same long
// string in every form.
export const FORM_LABEL = "block text-sm font-semibold text-slate-700 mb-1.5";

export const FORM_INPUT =
  "block w-full rounded-xl border border-slate-300 bg-white px-3.5 py-2.5 text-slate-900 " +
  "transition focus:outline-none focus:border-blue-500 focus:ring-4 focus:ring-blue-500/15 " +
  "disabled:cursor-not-allowed disabled:bg-slate-100 disabled:text-slate-400";

export const BTN_PRIMARY =
  "w-full rounded-xl bg-blue-600 px-4 py-2.5 font-semibold text-white transition " +
  "hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60";

export const BTN_SECONDARY =
  "rounded-xl bg-slate-200 px-4 py-2.5 font-semibold text-slate-900 transition " +
  "hover:bg-slate-300 disabled:cursor-not-allowed disabled:opacity-60";

export const BTN_GOOGLE =
  "w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 font-semibold text-slate-900 " +
  "transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60";

export const LINK_BUTTON = "font-semibold text-blue-600 hover:underline";

export const BANNER_ERROR =
  "rounded-xl border border-red-200 bg-red-50 px-3.5 py-3 text-sm text-red-700";

export const BANNER_SUCCESS =
  "rounded-xl border border-green-200 bg-green-50 px-3.5 py-3 text-sm text-green-700";

export const BANNER_WARNING =
  "rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-3 text-sm text-amber-800";

export const TOAST_BASE = "flex items-start gap-3 rounded-xl px-4 py-3 text-sm font-medium shadow-lg";

export const TOAST_VARIANTS = {
  success: "bg-slate-900 text-white",
  error: "bg-red-600 text-white",
};
