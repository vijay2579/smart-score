import { useState } from "react";
import AppButton from "../core/AppButton";
import { FORM_INPUT_COMPACT } from "../../styles/ui";
import AdminNumberField from "./AdminNumberField";
import AdminSettingsCard from "./AdminSettingsCard";

function CoinIcon(props) {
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
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9.5c0-1 1-1.5 2.5-1.5S14 8.5 14 9.5c0 2-4.5 1.5-4.5 3.5 0 1 1.2 1.5 2.5 1.5s2.5-.5 2.5-1.5" />
      <path d="M12 6.5v11" />
    </svg>
  );
}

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

function packsEqual(a, b) {
  if (a.length !== b.length) return false;
  return a.every(
    (row, i) =>
      Number(row.credits) === Number(b[i].credits) &&
      Number(row.amount) === Number(b[i].amount) &&
      Boolean(row.isActive) === Boolean(b[i].isActive),
  );
}

export default function SearchCreditPacksCard({
  packs,
  creditsPerSubject: initialCreditsPerSubject = 5,
  freeIncludedCredits: initialFreeIncluded = 1,
  reportPaywallEnabled: initialReportPaywallEnabled = true,
  reportPriceAmount: initialReportPriceAmount = 49,
  onSave,
  isSaving,
  className = "",
}) {
  const [rows, setRows] = useState(packs ?? []);
  const [creditsPerSubject, setCreditsPerSubject] = useState(String(initialCreditsPerSubject));
  const [freeIncludedCredits, setFreeIncludedCredits] = useState(String(initialFreeIncluded));
  const [reportPaywallEnabled, setReportPaywallEnabled] = useState(Boolean(initialReportPaywallEnabled));
  const [reportPriceAmount, setReportPriceAmount] = useState(String(initialReportPriceAmount));
  const [prevPacks, setPrevPacks] = useState(packs);
  const [prevPerSubject, setPrevPerSubject] = useState(initialCreditsPerSubject);
  const [prevFreeIncluded, setPrevFreeIncluded] = useState(initialFreeIncluded);
  const [prevReportPaywall, setPrevReportPaywall] = useState(initialReportPaywallEnabled);
  const [prevReportPrice, setPrevReportPrice] = useState(initialReportPriceAmount);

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
  if (initialReportPaywallEnabled !== prevReportPaywall) {
    setPrevReportPaywall(initialReportPaywallEnabled);
    setReportPaywallEnabled(Boolean(initialReportPaywallEnabled));
  }
  if (initialReportPriceAmount !== prevReportPrice) {
    setPrevReportPrice(initialReportPriceAmount);
    setReportPriceAmount(String(initialReportPriceAmount));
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
  const reportPriceValid =
    reportPriceAmount !== "" && !Number.isNaN(Number(reportPriceAmount)) && Number(reportPriceAmount) >= 0;
  const isValid = packsValid && perSubjectValid && freeIncludedValid && reportPriceValid;

  const normalizedPacks = rows.map((r) => ({
    id: r.id,
    credits: Number(r.credits),
    amount: Number(r.amount),
    currency: r.currency ?? "INR",
    isActive: r.isActive !== false,
  }));

  const isDirty =
    isValid &&
    (Number(creditsPerSubject) !== Number(initialCreditsPerSubject) ||
      Number(freeIncludedCredits) !== Number(initialFreeIncluded) ||
      Boolean(reportPaywallEnabled) !== Boolean(initialReportPaywallEnabled) ||
      Number(reportPriceAmount) !== Number(initialReportPriceAmount) ||
      !packsEqual(
        normalizedPacks,
        (packs ?? []).map((p) => ({
          credits: Number(p.credits),
          amount: Number(p.amount),
          isActive: p.isActive !== false,
        })),
      ));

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
    setReportPaywallEnabled(Boolean(initialReportPaywallEnabled));
    setReportPriceAmount(String(initialReportPriceAmount));
  }

  function handleReportPriceChange(value) {
    setReportPriceAmount(value);
    // Keep the 1-credit pack aligned with the per-report price.
    setRows((current) =>
      current.map((row) => (Number(row.credits) === 1 ? { ...row, amount: value } : row)),
    );
  }

  return (
    <AdminSettingsCard
      tone="emerald"
      icon={CoinIcon}
      compact
      title="Report generation & credit packs"
      description="Control ₹49 report generation pricing, free credits, and buyable packs"
      minimizedDescription={`${initialReportPaywallEnabled ? `Paid ₹${initialReportPriceAmount}` : "Free"} · ${rows.length} pack${rows.length === 1 ? "" : "s"} · ${initialFreeIncluded} free`}
      className={className}
    >
      <div className="space-y-2 px-3 py-2.5 text-[12px] leading-snug">
        <label className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50/70 px-2.5 py-2">
          <input
            type="checkbox"
            checked={reportPaywallEnabled}
            onChange={(e) => setReportPaywallEnabled(e.target.checked)}
            className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500/20"
            data-testid="toggle-report-generation-paywall"
          />
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold text-slate-900">
              Charge for report generation (₹{reportPriceAmount || 49} / credit)
            </span>
            <span className="block text-[10px] text-slate-600">
              ON: Students need 1 credit (₹{reportPriceAmount || 49} or paper upload) per prediction. OFF: Prediction generation is free.
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-emerald-100 bg-emerald-50/50 px-2.5 py-1.5">
          <AdminNumberField
            id="credit-report-price"
            compact
            label="Report price (₹)"
            min={0}
            value={reportPriceAmount}
            onChange={(e) => handleReportPriceChange(e.target.value)}
          />
          <AdminNumberField
            id="credit-free-included"
            compact
            label="Free credits"
            min={0}
            value={freeIncludedCredits}
            onChange={(e) => setFreeIncludedCredits(e.target.value)}
          />
          <AdminNumberField
            id="credit-per-subject"
            compact
            label="Per unlock"
            min={0}
            value={creditsPerSubject}
            onChange={(e) => setCreditsPerSubject(e.target.value)}
          />
        </div>

        {rows.length === 0 ? (
          <p className="text-[11px] text-slate-400">No packs — students can’t buy extra credits.</p>
        ) : null}
        {rows.map((row, index) => (
          <div key={index} className="flex flex-nowrap items-center gap-1 rounded-lg bg-slate-50 px-2 py-1.5">
            <input
              type="number"
              min="1"
              value={row.credits}
              onChange={(e) => updateRow(index, "credits", e.target.value)}
              className={`${FORM_INPUT_COMPACT} h-6 w-14 shrink-0 py-0 text-[11px]`}
              aria-label="Credits"
              placeholder="5"
            />
            <span className="shrink-0 text-[10px] font-medium text-slate-500">credits · INR ₹</span>
            <input
              type="number"
              min="0"
              step="1"
              value={row.amount}
              onChange={(e) => updateRow(index, "amount", e.target.value)}
              className={`${FORM_INPUT_COMPACT} h-6 w-14 shrink-0 py-0 text-[11px] font-semibold text-emerald-700`}
              aria-label="Amount INR"
              placeholder="29"
            />
            <button
              type="button"
              onClick={() => removeRow(index)}
              className="ml-auto shrink-0 cursor-pointer rounded p-1 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600"
              aria-label="Remove pack"
            >
              <TrashIcon className="h-3.5 w-3.5" />
            </button>
          </div>
        ))}

        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <AppButton type="button" variant="link" className="h-auto px-0 text-[11px]" onClick={addRow}>
            + Add pack
          </AppButton>
          <div className="flex-1" />
          <AppButton
            type="button"
            size="xs"
            className="h-6 w-auto px-2.5 text-[10px]"
            onClick={() =>
              onSave({
                packs: normalizedPacks,
                creditsPerSubject: Number(creditsPerSubject),
                freeIncludedCredits: Number(freeIncludedCredits),
                reportPaywallEnabled,
                reportPriceAmount: Number(reportPriceAmount),
              })
            }
            disabled={!isDirty || !isValid || isSaving}
          >
            {isSaving ? "Saving…" : "Save"}
          </AppButton>
          {isDirty ? (
            <AppButton
              type="button"
              variant="secondary"
              size="xs"
              className="h-6 w-auto px-2 text-[10px]"
              onClick={handleReset}
              disabled={isSaving}
            >
              Reset
            </AppButton>
          ) : null}
        </div>
      </div>
    </AdminSettingsCard>
  );
}
