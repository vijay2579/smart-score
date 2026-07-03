import { useState } from "react";
import { BTN_PRIMARY, BTN_SECONDARY, FORM_INPUT, LINK_BUTTON } from "../../styles/ui";

function TrashIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    </svg>
  );
}

function TagIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M20.6 12.5l-8.4 8.4a2 2 0 0 1-2.8 0l-6.4-6.4a2 2 0 0 1 0-2.8L11.4 3.3a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v6.4a2 2 0 0 1-.4 1.4z" />
      <circle cx="15.5" cy="7.5" r="1.5" />
    </svg>
  );
}

function tiersEqual(a, b) {
  if (a.length !== b.length) return false;
  return a.every((row, i) => row.minSubjects === b[i].minSubjects && row.discountPercent === b[i].discountPercent);
}

// A small editable ladder of "buy at least N DIFFERENT subjects
// together, save X%" rules — evaluated fresh at checkout time against
// however many subjects are in a student's cart (see tierPercentFor
// in utils/pricing.js). This is a property of the purchase, never of
// any single subject — a subject like DBMS having 8 papers doesn't
// change its own price or discount.
export default function DiscountTiersCard({ tiers, onSave, isSaving }) {
  const [rows, setRows] = useState(tiers ?? []);
  const [prevTiers, setPrevTiers] = useState(tiers);

  // Sync to the latest confirmed server value (e.g. after a successful
  // save re-fetches it) — done during render, per React's guidance for
  // adjusting state from props, rather than in an effect.
  if (tiers !== prevTiers) {
    setPrevTiers(tiers);
    setRows(tiers ?? []);
  }

  const isValid = rows.every(
    (r) => r.minSubjects !== "" && !Number.isNaN(Number(r.minSubjects)) && r.discountPercent !== "" && !Number.isNaN(Number(r.discountPercent)),
  );
  const normalized = rows.map((r) => ({ minSubjects: Number(r.minSubjects), discountPercent: Number(r.discountPercent) }));
  const isDirty =
    isValid && !tiersEqual(normalized, (tiers ?? []).map((t) => ({ minSubjects: t.minSubjects, discountPercent: t.discountPercent })));

  function updateRow(index, field, value) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }

  function removeRow(index) {
    setRows((current) => current.filter((_, i) => i !== index));
  }

  function addRow() {
    setRows((current) => [...current, { minSubjects: "", discountPercent: "" }]);
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 border-b border-slate-100 bg-gradient-to-br from-violet-50 to-white px-5 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-violet-600 text-white shadow-sm shadow-violet-200">
          <TagIcon className="h-4.5 w-4.5" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Multi-subject discount</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Applied automatically when a student unlocks several different subjects together in one checkout — e.g. CN + WT
            together, or CN + WT + DBMS together. Never based on how many papers a single subject has.
          </p>
        </div>
      </div>

      <div className="space-y-2 px-5 py-4">
        {rows.length === 0 && <p className="text-sm text-slate-400">No tiers yet — every purchase gets 0% off.</p>}
        {rows.map((row, index) => (
          <div key={index} className="flex items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
            <span className="text-xs font-medium text-slate-500">Buy at least</span>
            <div className="w-16">
              <input
                type="number"
                min="1"
                value={row.minSubjects}
                onChange={(e) => updateRow(index, "minSubjects", e.target.value)}
                className={`${FORM_INPUT} bg-white py-1.5 text-center text-sm`}
                aria-label="Minimum subjects"
              />
            </div>
            <span className="text-xs font-medium text-slate-500">subjects together</span>
            <svg viewBox="0 0 24 24" className="h-3.5 w-3.5 shrink-0 text-slate-300" fill="none" stroke="currentColor" strokeWidth={2}>
              <path d="M5 12h14M13 6l6 6-6 6" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
            <div className="w-16">
              <input
                type="number"
                min="0"
                max="100"
                value={row.discountPercent}
                onChange={(e) => updateRow(index, "discountPercent", e.target.value)}
                className={`${FORM_INPUT} bg-white py-1.5 text-center text-sm font-semibold text-violet-700`}
                aria-label="Discount percent"
              />
            </div>
            <span className="text-xs font-medium text-slate-500">% off</span>
            <div className="flex-1" />
            <button
              type="button"
              onClick={() => removeRow(index)}
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
              aria-label="Remove tier"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-5 py-3">
        <button type="button" onClick={addRow} className={LINK_BUTTON}>
          + Add tier
        </button>
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setRows(tiers ?? [])}
          disabled={!isDirty}
          className={`${BTN_SECONDARY} w-auto px-4 py-2 text-sm disabled:opacity-40`}
        >
          Reset
        </button>
        <button
          type="button"
          onClick={() => onSave(normalized)}
          disabled={!isDirty || !isValid || isSaving}
          className={`${BTN_PRIMARY} w-auto px-6 py-2 text-sm`}
        >
          {isSaving ? "Saving…" : "Save tiers"}
        </button>
      </div>
    </div>
  );
}
