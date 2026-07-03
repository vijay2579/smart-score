import { useState } from "react";
import { BTN_PRIMARY, FORM_INPUT } from "../../styles/ui";
import { formatValidity } from "../../utils/pricing";

const DEFAULT_AMOUNT = 99;
const DEFAULT_VALIDITY_DAYS = 90;

function WandIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M12.2 6.2L11 5M12.2 11.8L11 13" />
      <path d="M3 21l9-9M12.5 8.5l3 3L6 21H3v-3z" />
    </svg>
  );
}

// Stamps one amount + validity onto every subject. `totalCount` is
// supplied by the parent so this card can disable Save when there are
// no subjects to update.
export default function DefaultPricingCard({ currency, totalCount, onApply, isApplying }) {
  const [amount, setAmount] = useState(String(DEFAULT_AMOUNT));
  const [days, setDays] = useState(String(DEFAULT_VALIDITY_DAYS));

  const isValid = amount !== "" && !Number.isNaN(Number(amount)) && Number(amount) > 0 && days !== "" && Number(days) > 0;

  function handleSave() {
    if (!isValid || totalCount === 0) return;
    onApply({ baseAmount: Number(amount), validityDays: Number(days) });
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
            Set the amount and validity window applied to every subject — defaults to ₹99 for 3 months.
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-start gap-3 px-5 py-4">
        <div className="w-32">
          <label className="mb-1 block text-[11px] font-semibold text-slate-500">Amount ({currency})</label>
          <input
            type="number"
            min="0"
            step="0.01"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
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
          {formatValidity(Number(days)) && (
            <p className="mt-1 text-[11px] font-medium text-slate-400">{formatValidity(Number(days))}</p>
          )}
        </div>

        <div>
          <span className="mb-1 block text-[11px] font-semibold text-transparent select-none" aria-hidden="true">
            Save
          </span>
          <button
            type="button"
            onClick={handleSave}
            disabled={!isValid || totalCount === 0 || isApplying}
            className={`${BTN_PRIMARY} w-auto px-5 py-1.5 text-sm`}
          >
            {isApplying ? "Saving…" : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}
