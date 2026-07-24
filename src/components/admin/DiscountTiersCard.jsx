import { useState } from "react";
import AppButton from "../core/AppButton";
import { FORM_INPUT_COMPACT } from "../../styles/ui";
import AdminSettingsCard from "./AdminSettingsCard";

function TrashIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    </svg>
  );
}

function TagIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M20.6 12.5l-8.4 8.4a2 2 0 0 1-2.8 0l-6.4-6.4a2 2 0 0 1 0-2.8L11.4 3.3a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v6.4a2 2 0 0 1-.4 1.4z" />
      <circle cx="15.5" cy="7.5" r="1.5" />
    </svg>
  );
}

function tiersEqual(a, b) {
  if (a.length !== b.length) return false;
  return a.every(
    (row, i) => row.minSubjects === b[i].minSubjects && row.discountPercent === b[i].discountPercent,
  );
}

export default function DiscountTiersCard({ tiers, onSave, isSaving, className = "" }) {
  const [rows, setRows] = useState(tiers ?? []);
  const [prevTiers, setPrevTiers] = useState(tiers);

  if (tiers !== prevTiers) {
    setPrevTiers(tiers);
    setRows(tiers ?? []);
  }

  const isValid = rows.every(
    (r) =>
      r.minSubjects !== "" &&
      !Number.isNaN(Number(r.minSubjects)) &&
      r.discountPercent !== "" &&
      !Number.isNaN(Number(r.discountPercent)),
  );
  const normalized = rows.map((r) => ({
    minSubjects: Number(r.minSubjects),
    discountPercent: Number(r.discountPercent),
  }));
  const isDirty =
    isValid &&
    !tiersEqual(
      normalized,
      (tiers ?? []).map((t) => ({ minSubjects: t.minSubjects, discountPercent: t.discountPercent })),
    );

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
    <AdminSettingsCard
      tone="violet"
      icon={TagIcon}
      compact
      title="Multi-subject discount"
      description="Checkout discount by cart size"
      minimizedDescription={rows.length ? `${rows.length} tier${rows.length === 1 ? "" : "s"}` : "No tiers"}
      className={className}
    >
      <div className="space-y-1.5 px-3 py-2.5 text-[12px] leading-snug">
        {rows.length === 0 ? <p className="text-[11px] text-slate-400">No tiers — 0% off for every purchase.</p> : null}
        {rows.map((row, index) => (
          <div key={index} className="flex flex-nowrap items-center gap-1 rounded-lg bg-slate-50 px-2 py-1.5">
            <span className="shrink-0 text-[10px] font-medium text-slate-500">≥</span>
            <input
              type="number"
              min="1"
              value={row.minSubjects}
              onChange={(e) => updateRow(index, "minSubjects", e.target.value)}
              className={`${FORM_INPUT_COMPACT} h-6 w-11 shrink-0 py-0 text-[11px]`}
              aria-label="Minimum subjects"
            />
            <span className="shrink-0 text-[10px] font-medium text-slate-500">subjects →</span>
            <input
              type="number"
              min="0"
              max="100"
              value={row.discountPercent}
              onChange={(e) => updateRow(index, "discountPercent", e.target.value)}
              className={`${FORM_INPUT_COMPACT} h-6 w-11 shrink-0 py-0 text-[11px] font-semibold text-violet-700`}
              aria-label="Discount percent"
            />
            <span className="shrink-0 text-[10px] font-medium text-slate-500">% off</span>
            <button
              type="button"
              onClick={() => removeRow(index)}
              className="ml-auto shrink-0 cursor-pointer rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
              aria-label="Remove tier"
            >
              <TrashIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <AppButton type="button" variant="link" className="h-auto px-0 text-[11px]" onClick={addRow}>
            + Add tier
          </AppButton>
          <div className="flex-1" />
          <AppButton
            type="button"
            variant="secondary"
            size="xs"
            className="h-6 w-auto px-2 text-[10px]"
            onClick={() => setRows(tiers ?? [])}
            disabled={!isDirty}
          >
            Reset
          </AppButton>
          <AppButton
            type="button"
            size="xs"
            className="h-6 w-auto px-2.5 text-[10px]"
            onClick={() => onSave(normalized)}
            disabled={!isDirty || !isValid || isSaving}
          >
            {isSaving ? "Saving…" : "Save"}
          </AppButton>
        </div>
      </div>
    </AdminSettingsCard>
  );
}
