import { useState } from "react";
import AppButton from "../core/AppButton";
import AdminNumberField from "./AdminNumberField";
import AdminSettingsCard from "./AdminSettingsCard";
import { formatValidity } from "../../utils/pricing";

const FALLBACK_AMOUNT = 99;
const FALLBACK_VALIDITY_DAYS = 90;

function WandIcon(props) {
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
      <path d="M15 4V2M15 16v-2M8 9h2M20 9h2M17.8 11.8L19 13M17.8 6.2L19 5M12.2 6.2L11 5M12.2 11.8L11 13" />
      <path d="M3 21l9-9M12.5 8.5l3 3L6 21H3v-3z" />
    </svg>
  );
}

export default function DefaultPricingCard({
  currency,
  initialAmount,
  initialValidityDays,
  onApply,
  isApplying,
  className = "",
}) {
  const [amount, setAmount] = useState(String(initialAmount ?? FALLBACK_AMOUNT));
  const [days, setDays] = useState(String(initialValidityDays ?? FALLBACK_VALIDITY_DAYS));
  const [prevAmount, setPrevAmount] = useState(initialAmount);
  const [prevDays, setPrevDays] = useState(initialValidityDays);

  if (initialAmount !== prevAmount) {
    setPrevAmount(initialAmount);
    setAmount(String(initialAmount ?? FALLBACK_AMOUNT));
  }
  if (initialValidityDays !== prevDays) {
    setPrevDays(initialValidityDays);
    setDays(String(initialValidityDays ?? FALLBACK_VALIDITY_DAYS));
  }

  const isValid =
    amount !== "" && !Number.isNaN(Number(amount)) && Number(amount) > 0 && days !== "" && Number(days) > 0;

  function handleSave() {
    if (!isValid) return;
    onApply({ baseAmount: Number(amount), validityDays: Number(days) });
  }

  return (
    <AdminSettingsCard
      tone="blue"
      icon={WandIcon}
      compact
      title="Default subject pricing"
      description={`Amount (${currency}) + validity for all subjects`}
      minimizedDescription={`${currency} ${initialAmount ?? FALLBACK_AMOUNT} · ${initialValidityDays ?? FALLBACK_VALIDITY_DAYS} days`}
      className={className}
    >
      <div className="flex flex-wrap items-center gap-2 px-3 py-2.5 text-[12px]">
        <AdminNumberField
          id="default-price-amount"
          compact
          label={`Amt (${currency})`}
          min={0}
          step={0.01}
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
        />
        <AdminNumberField
          id="default-price-days"
          compact
          label="Days"
          min={1}
          value={days}
          onChange={(e) => setDays(e.target.value)}
        />
        {formatValidity(Number(days)) ? (
          <span className="text-[10px] text-slate-400">{formatValidity(Number(days))}</span>
        ) : null}
        <AppButton
          type="button"
          size="xs"
          className="ml-auto h-6 w-auto px-2.5 text-[10px]"
          onClick={handleSave}
          disabled={!isValid || isApplying}
        >
          {isApplying ? "Saving…" : "Save"}
        </AppButton>
      </div>
    </AdminSettingsCard>
  );
}
