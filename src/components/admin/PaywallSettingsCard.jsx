import { useState } from "react";
import AppButton from "../core/AppButton";
import AdminNumberField from "./AdminNumberField";
import AdminSettingsCard from "./AdminSettingsCard";
import { PAYWALL_DEFAULTS } from "../../config/paywallDefaults";

function ShieldIcon(props) {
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
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function settingsEqual(a, b) {
  return (
    Boolean(a.paymentsEnabled) === Boolean(b.paymentsEnabled) &&
    Number(a.freeQuestionLimit) === Number(b.freeQuestionLimit) &&
    Number(a.freeTopicsCount) === Number(b.freeTopicsCount) &&
    Number(a.freeKeywordsCount) === Number(b.freeKeywordsCount) &&
    Number(a.freeQuestionsPerSection) === Number(b.freeQuestionsPerSection) &&
    Number(a.freePapersCount) === Number(b.freePapersCount)
  );
}

export default function PaywallSettingsCard({ settings, onSave, isSaving, className = "" }) {
  const initial = settings ?? PAYWALL_DEFAULTS;
  const [paymentsEnabled, setPaymentsEnabled] = useState(Boolean(initial.paymentsEnabled));
  const [freeQuestionLimit, setFreeQuestionLimit] = useState(String(initial.freeQuestionLimit));
  const [freeTopicsCount, setFreeTopicsCount] = useState(String(initial.freeTopicsCount));
  const [freeKeywordsCount, setFreeKeywordsCount] = useState(String(initial.freeKeywordsCount));
  const [freeQuestionsPerSection, setFreeQuestionsPerSection] = useState(
    String(initial.freeQuestionsPerSection),
  );
  const [freePapersCount, setFreePapersCount] = useState(String(initial.freePapersCount));
  const [prevSettings, setPrevSettings] = useState(initial);

  if (settings && settings !== prevSettings) {
    setPrevSettings(settings);
    setPaymentsEnabled(Boolean(settings.paymentsEnabled));
    setFreeQuestionLimit(String(settings.freeQuestionLimit));
    setFreeTopicsCount(String(settings.freeTopicsCount));
    setFreeKeywordsCount(String(settings.freeKeywordsCount));
    setFreeQuestionsPerSection(String(settings.freeQuestionsPerSection));
    setFreePapersCount(String(settings.freePapersCount));
  }

  const numericFields = [
    freeQuestionLimit,
    freeTopicsCount,
    freeKeywordsCount,
    freeQuestionsPerSection,
    freePapersCount,
  ];
  const isValid = numericFields.every((value) => value !== "" && !Number.isNaN(Number(value)) && Number(value) >= 0);

  const nextSettings = {
    paymentsEnabled,
    freeQuestionLimit: Number(freeQuestionLimit),
    freeTopicsCount: Number(freeTopicsCount),
    freeKeywordsCount: Number(freeKeywordsCount),
    freeQuestionsPerSection: Number(freeQuestionsPerSection),
    freePapersCount: Number(freePapersCount),
  };
  const isDirty = isValid && !settingsEqual(nextSettings, initial);

  function handleReset() {
    setPaymentsEnabled(Boolean(initial.paymentsEnabled));
    setFreeQuestionLimit(String(initial.freeQuestionLimit));
    setFreeTopicsCount(String(initial.freeTopicsCount));
    setFreeKeywordsCount(String(initial.freeKeywordsCount));
    setFreeQuestionsPerSection(String(initial.freeQuestionsPerSection));
    setFreePapersCount(String(initial.freePapersCount));
  }

  return (
    <AdminSettingsCard
      tone="amber"
      icon={ShieldIcon}
      compact
      defaultMinimized={false}
      title="Free preview & payments"
      description="Paywall master switch and free-preview limits"
      minimizedDescription={paymentsEnabled ? "Payments on" : "Payments off · everything unlocked"}
      className={className}
    >
      <div className="space-y-2 px-3 py-2.5 text-[12px] leading-snug">
        <label className="flex items-center gap-2 rounded-lg border border-amber-100 bg-amber-50/60 px-2.5 py-1.5">
          <input
            type="checkbox"
            checked={paymentsEnabled}
            onChange={(event) => setPaymentsEnabled(event.target.checked)}
            className="h-3.5 w-3.5 rounded border-slate-300 text-amber-600 focus:ring-amber-500/20"
          />
          <span className="min-w-0">
            <span className="block text-[12px] font-semibold text-slate-900">Payments enabled</span>
            <span className="block text-[10px] text-slate-500">
              Off unlocks everything for all students
            </span>
          </span>
        </label>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <AdminNumberField
            id="paywall-free-questions"
            compact
            label="Top Qs"
            value={freeQuestionLimit}
            onChange={(event) => setFreeQuestionLimit(event.target.value)}
          />
          <AdminNumberField
            id="paywall-free-topics"
            compact
            label="Topics"
            value={freeTopicsCount}
            onChange={(event) => setFreeTopicsCount(event.target.value)}
          />
          <AdminNumberField
            id="paywall-free-keywords"
            compact
            label="Keywords"
            value={freeKeywordsCount}
            onChange={(event) => setFreeKeywordsCount(event.target.value)}
          />
          <AdminNumberField
            id="paywall-free-per-section"
            compact
            label="Qs / section"
            value={freeQuestionsPerSection}
            onChange={(event) => setFreeQuestionsPerSection(event.target.value)}
          />
          <AdminNumberField
            id="paywall-free-papers"
            compact
            label="Papers"
            value={freePapersCount}
            onChange={(event) => setFreePapersCount(event.target.value)}
          />
          <div className="ml-auto flex flex-wrap items-center gap-1.5">
            <AppButton
              type="button"
              size="xs"
              className="h-6 w-auto px-2.5 text-[10px]"
              onClick={() => onSave(nextSettings)}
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
      </div>
    </AdminSettingsCard>
  );
}
