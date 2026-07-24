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
      title="Free preview & payments"
      description="Control Razorpay paywalls and how much content unpaid students can preview before unlocking a subject."
      className={className}
      defaultMinimized={false}
    >
      <div className="space-y-4 px-5 py-4">
        <label className="flex items-start gap-3 rounded-xl border border-amber-100 bg-amber-50/60 px-3 py-3">
          <input
            type="checkbox"
            checked={paymentsEnabled}
            onChange={(event) => setPaymentsEnabled(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-slate-300 text-amber-600 focus:ring-amber-500/20"
          />
          <span className="min-w-0">
            <span className="block text-sm font-semibold text-slate-900">Payments enabled</span>
            <span className="mt-0.5 block text-xs text-slate-500">
              Turn off to unlock everything for all students — useful before Razorpay goes live.
            </span>
          </span>
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <AdminNumberField
            id="paywall-free-questions"
            label="Top questions preview"
            hint="Flat question lists (Top Questions, Units & Modules)"
            value={freeQuestionLimit}
            onChange={(event) => setFreeQuestionLimit(event.target.value)}
          />
          <AdminNumberField
            id="paywall-free-topics"
            label="Key topics shown"
            hint="Topic rows visible before unlock"
            value={freeTopicsCount}
            onChange={(event) => setFreeTopicsCount(event.target.value)}
          />
          <AdminNumberField
            id="paywall-free-keywords"
            label="Keywords shown"
            hint="Keyword rows visible before unlock"
            value={freeKeywordsCount}
            onChange={(event) => setFreeKeywordsCount(event.target.value)}
          />
          <AdminNumberField
            id="paywall-free-per-section"
            label="Questions per topic/keyword"
            hint="Inside each unlocked topic or keyword row"
            value={freeQuestionsPerSection}
            onChange={(event) => setFreeQuestionsPerSection(event.target.value)}
          />
          <AdminNumberField
            id="paywall-free-papers"
            label="Paper archive papers"
            hint="Most recent papers in the picker before unlock"
            value={freePapersCount}
            onChange={(event) => setFreePapersCount(event.target.value)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <div className="flex-1" />
          <AppButton
            type="button"
            size="sm"
            className="w-auto px-5"
            onClick={() => onSave(nextSettings)}
            disabled={!isDirty || !isValid || isSaving}
          >
            {isSaving ? "Saving…" : "Save"}
          </AppButton>
          {isDirty ? (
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
          ) : null}
        </div>
      </div>
    </AdminSettingsCard>
  );
}
