import { useState } from "react";
import AppButton from "../core/AppButton";
import { FORM_INPUT } from "../../styles/ui";
import { formatCurrency } from "../../utils/currency";

function CoinIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9.5c0-1 1-1.5 2.5-1.5S14 8.5 14 9.5c0 2-4.5 1.5-4.5 3.5 0 1 1.2 1.5 2.5 1.5s2.5-.5 2.5-1.5" />
      <path d="M12 6.5v11" />
    </svg>
  );
}

function TrashIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M3 6h18" />
      <path d="M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2" />
      <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
    </svg>
  );
}

function packsEqual(a, b) {
  if (a.length !== b.length) return false;
  return a.every(
    (row, i) =>
      Number(row.credits) === Number(b[i].credits) &&
      Number(row.amount) === Number(b[i].amount) &&
      Boolean(row.isActive) === Boolean(b[i].isActive),
  );
}

// Admin editor for syllabus-search credit settings: credits granted per
// subject unlock, plus buyable packs (e.g. ₹29 for 5 searches).
export default function SearchCreditPacksCard({
  packs,
  creditsPerSubject: initialCreditsPerSubject = 5,
  freeIncludedCredits: initialFreeIncluded = 1,
  onSave,
  isSaving,
}) {
  const [rows, setRows] = useState(packs ?? []);
  const [creditsPerSubject, setCreditsPerSubject] = useState(String(initialCreditsPerSubject));
  const [freeIncludedCredits, setFreeIncludedCredits] = useState(String(initialFreeIncluded));
  const [prevPacks, setPrevPacks] = useState(packs);
  const [prevPerSubject, setPrevPerSubject] = useState(initialCreditsPerSubject);
  const [prevFreeIncluded, setPrevFreeIncluded] = useState(initialFreeIncluded);

  if (packs !== prevPacks) {
    setPrevPacks(packs);
    setRows(packs ?? []);
  }
  if (initialCreditsPerSubject !== prevPerSubject) {
    setPrevPerSubject(initialCreditsPerSubject);
    setCreditsPerSubject(String(initialCreditsPerSubject));
  }
  if (initialFreeIncluded !== prevFreeIncluded) {
    setPrevFreeIncluded(initialFreeIncluded);
    setFreeIncludedCredits(String(initialFreeIncluded));
  }

  const packsValid = rows.every(
    (r) =>
      r.credits !== "" &&
      !Number.isNaN(Number(r.credits)) &&
      Number(r.credits) > 0 &&
      r.amount !== "" &&
      !Number.isNaN(Number(r.amount)) &&
      Number(r.amount) >= 0,
  );
  const perSubjectValid =
    creditsPerSubject !== "" && !Number.isNaN(Number(creditsPerSubject)) && Number(creditsPerSubject) >= 0;
  const freeIncludedValid =
    freeIncludedCredits !== "" && !Number.isNaN(Number(freeIncludedCredits)) && Number(freeIncludedCredits) >= 0;
  const isValid = packsValid && perSubjectValid && freeIncludedValid;

  const normalizedPacks = rows.map((r) => ({
    id: r.id,
    credits: Number(r.credits),
    amount: Number(r.amount),
    isActive: r.isActive !== false,
  }));
  const packsDirty = !packsEqual(
    normalizedPacks,
    (packs ?? []).map((p) => ({
      credits: p.credits,
      amount: p.amount,
      isActive: p.isActive !== false,
    })),
  );
  const settingsDirty =
    Number(creditsPerSubject) !== Number(initialCreditsPerSubject) ||
    Number(freeIncludedCredits) !== Number(initialFreeIncluded);
  const isDirty = isValid && (packsDirty || settingsDirty);

  function updateRow(index, field, value) {
    setRows((current) => current.map((row, i) => (i === index ? { ...row, [field]: value } : row)));
  }

  function removeRow(index) {
    setRows((current) => current.filter((_, i) => i !== index));
  }

  function addRow() {
    setRows((current) => [...current, { credits: "", amount: "", isActive: true }]);
  }

  function handleReset() {
    setRows(packs ?? []);
    setCreditsPerSubject(String(initialCreditsPerSubject));
    setFreeIncludedCredits(String(initialFreeIncluded));
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 border-b border-slate-100 bg-gradient-to-br from-emerald-50 to-white px-5 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-600 text-white shadow-sm shadow-emerald-200">
          <CoinIcon className="h-4.5 w-4.5" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Syllabus search credits</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Configure free included searches, credits per subject unlock, and buyable packs sold on the syllabus search
            page.
          </p>
        </div>
      </div>

      <div className="space-y-3 px-5 py-4">
        <div className="grid grid-cols-2 gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 px-3 py-3">
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">Free user credits</label>
            <input
              type="number"
              min="0"
              step="1"
              value={freeIncludedCredits}
              onChange={(e) => setFreeIncludedCredits(e.target.value)}
              className={`${FORM_INPUT} bg-white py-1.5 text-sm font-semibold text-emerald-700`}
            />
            <p className="mt-1 text-[11px] text-slate-400">Granted once to every new account</p>
          </div>
          <div className="min-w-0">
            <label className="mb-1 block text-[11px] font-semibold text-slate-500">Credits per subject unlock</label>
            <input
              type="number"
              min="0"
              step="1"
              value={creditsPerSubject}
              onChange={(e) => setCreditsPerSubject(e.target.value)}
              className={`${FORM_INPUT} bg-white py-1.5 text-sm font-semibold text-emerald-700`}
            />
            <p className="mt-1 text-[11px] text-slate-400">
              e.g. 3 subjects → {(Number(creditsPerSubject) || 0) * 3} credits
            </p>
          </div>
        </div>

        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Buyable packs</p>
        {rows.length === 0 && <p className="text-sm text-slate-400">No packs yet — students won&apos;t be able to buy extra credits.</p>}
        {rows.map((row, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2 rounded-xl bg-slate-50 px-3 py-2">
            <div className="w-20">
              <input
                type="number"
                min="1"
                value={row.credits}
                onChange={(e) => updateRow(index, "credits", e.target.value)}
                className={`${FORM_INPUT} bg-white py-1.5 text-center text-sm`}
                aria-label="Credits"
                placeholder="5"
              />
            </div>
            <span className="text-xs font-medium text-slate-500">credits for</span>
            <div className="w-24">
              <input
                type="number"
                min="0"
                step="1"
                value={row.amount}
                onChange={(e) => updateRow(index, "amount", e.target.value)}
                className={`${FORM_INPUT} bg-white py-1.5 text-center text-sm font-semibold text-emerald-700`}
                aria-label="Amount INR"
                placeholder="29"
              />
            </div>
            <span className="text-xs font-medium text-slate-500">INR</span>
            {row.credits && row.amount && !Number.isNaN(Number(row.amount)) && (
              <span className="text-xs text-slate-400">{formatCurrency(row.amount, "INR")}</span>
            )}
            <div className="flex-1" />
            <button
              type="button"
              onClick={() => removeRow(index)}
              className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
              aria-label="Remove pack"
            >
              <TrashIcon className="h-4 w-4" />
            </button>
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <AppButton type="button" variant="link" onClick={addRow}>
            + Add pack
          </AppButton>
          <div className="flex-1" />
          <AppButton
            type="button"
            size="sm"
            className="w-auto px-5"
            onClick={() =>
              onSave({
                packs: normalizedPacks,
                creditsPerSubject: Number(creditsPerSubject),
                freeIncludedCredits: Number(freeIncludedCredits),
              })
            }
            disabled={!isDirty || !isValid || isSaving}
          >
            {isSaving ? "Saving…" : "Save"}
          </AppButton>
          {isDirty && (
            <AppButton
              type="button"
              variant="secondary"
              size="sm"
              className="w-auto px-4"
              onClick={handleReset}
              disabled={isSaving}
            >
              Reset
            </AppButton>
          )}
        </div>
      </div>
    </div>
  );
}
