import { useState } from "react";
import { BTN_PRIMARY, FORM_INPUT } from "../../styles/ui";

const DEFAULT_VALIDITY_DAYS = 180;

function WandIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M12.2 6.2L11 5M12.2 11.8L11 13" />
      <path d="M3 21l9-9M12.5 8.5l3 3L6 21H3v-3z" />
    </svg>
  );
}

// A one-shot "stamp this amount + validity onto every subject"
// action for fast initial setup, so an admin doesn't have to open and
// save dozens of individual subject cards below just to get every
// subject priced the same to start. `unpricedCount`/`totalCount` are
// supplied by the parent so this card doesn't need its own copy of
// the subject list.
export default function DefaultPricingCard({ currency, unpricedCount, totalCount, onApply, isApplying }) {
  const [amount, setAmount] = useState("");
  const [days, setDays] = useState(String(DEFAULT_VALIDITY_DAYS));
  const [overwriteAll, setOverwriteAll] = useState(false);

  const isValid = amount !== "" && !Number.isNaN(Number(amount)) && Number(amount) > 0 && days !== "" && Number(days) > 0;
  const targetCount = overwriteAll ? totalCount : unpricedCount;

  function handleApply() {
    if (!isValid || targetCount === 0) return;
    if (overwriteAll) {
      const confirmed = window.confirm(
        `This will overwrite the price on ALL ${totalCount} subjects, including ones already priced individually. Continue?`,
      );
      if (!confirmed) return;
    }
    onApply({ baseAmount: Number(amount), validityDays: Number(days), overwriteAll });
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-start gap-3 border-b border-slate-100 bg-gradient-to-br from-blue-50 to-white px-5 py-4">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm shadow-blue-200">
          <WandIcon className="h-4.5 w-4.5" />
        </div>
        <div>
          <h2 className="text-sm font-bold text-slate-900">Default pricing for all subjects</h2>
          <p className="mt-0.5 text-xs text-slate-500">
            Quickly stamp one amount and validity window onto every subject — a fast starting point you can still fine-tune
            per subject below.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3 px-5 py-4">
        <div className="w-32">
          <label className="mb-1 block text-[11px] font-semibold text-slate-500">Amount ({currency})</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="e.g. 199"
            className={`${FORM_INPUT} py-1.5 text-sm`}
          />
        </div>
        <div className="w-32">
          <label className="mb-1 block text-[11px] font-semibold text-slate-500">Valid for (days)</label>
          <input
            type="number"
            min="1"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            className={`${FORM_INPUT} py-1.5 text-sm`}
          />
        </div>

        <label className="flex cursor-pointer items-center gap-2 pb-1.5 text-xs font-medium text-slate-600">
          <input
            type="checkbox"
            checked={overwriteAll}
            onChange={(e) => setOverwriteAll(e.target.checked)}
            className="h-3.5 w-3.5 cursor-pointer rounded border-slate-300 text-blue-600 focus:ring-blue-500/40"
          />
          Overwrite subjects that already have a price
        </label>

        <div className="flex-1" />

        <button
          type="button"
          onClick={handleApply}
          disabled={!isValid || targetCount === 0 || isApplying}
          className={`${BTN_PRIMARY} w-auto px-5 py-2 text-sm`}
        >
          {isApplying ? "Applying…" : `Apply to ${targetCount} subject${targetCount === 1 ? "" : "s"}`}
        </button>
      </div>
    </div>
  );
}
