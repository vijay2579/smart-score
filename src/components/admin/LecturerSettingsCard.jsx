import { useState } from "react";
import AppButton from "../core/AppButton";
import AdminNumberField from "./AdminNumberField";
import AdminSettingsCard from "./AdminSettingsCard";
import { LECTURER_DEFAULTS } from "../../config/lecturerDefaults";

function GraduationIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} {...props}>
      <path d="M22 10v6M2 10l10-5 10 5-10 5z" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M6 12v5c0 2 3 3 6 3s6-1 6-3v-5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function settingsEqual(a, b) {
  return Object.keys(LECTURER_DEFAULTS).every((key) => {
    if (key === "royaltyCurrency") return String(a[key]) === String(b[key]);
    if (typeof LECTURER_DEFAULTS[key] === "boolean") {
      return Boolean(a[key]) === Boolean(b[key]);
    }
    return Number(a[key]) === Number(b[key]);
  });
}

function useSyncedState(settings) {
  const initial = settings ?? LECTURER_DEFAULTS;
  const [state, setState] = useState(() => ({ ...initial }));
  const [prev, setPrev] = useState(initial);

  if (settings && settings !== prev) {
    setPrev(settings);
    setState({ ...settings });
  }

  return [state, setState, initial];
}

function isNumericValid(value) {
  return value !== "" && !Number.isNaN(Number(value)) && Number(value) >= 0;
}

export default function LecturerSettingsCard({ settings, onSave, isSaving }) {
  const [state, setState, initial] = useSyncedState(settings);
  const set = (key) => (event) => setState((s) => ({ ...s, [key]: event.target.value }));
  const setBool = (key) => (event) => setState((s) => ({ ...s, [key]: event.target.checked }));

  const numericKeys = [
    "maxAnswersPerQuestion",
    "approvalsRequired",
    "maxAnswerParts",
    "publishedAnswersForFullAccess",
    "pointsOnPublish",
    "pointsOnApprovalGiven",
    "pointsOnSuggestion",
    "pointsPerLike",
    "royaltyAmountPerView",
    "badgeBronzeThreshold",
    "badgeSilverThreshold",
    "badgeGoldThreshold",
    "badgeExpertThreshold",
    "loyaltyBronzeLikes",
    "loyaltySilverLikes",
    "loyaltyGoldLikes",
    "loyaltyPlatinumLikes",
  ];

  const isValid = numericKeys.every((key) => isNumericValid(state[key]));

  const nextSettings = {
    lecturerAnswersEnabled: Boolean(state.lecturerAnswersEnabled),
    ...numericKeys.reduce((acc, key) => {
      acc[key] = Number(state[key]);
      return acc;
    }, {}),
    royaltyCurrency: state.royaltyCurrency || LECTURER_DEFAULTS.royaltyCurrency,
  };

  const isDirty = isValid && !settingsEqual(nextSettings, initial);

  function handleReset() {
    setState({ ...initial });
  }

  return (
    <div className="space-y-3">
      <AdminSettingsCard
        tone="emerald"
        icon={GraduationIcon}
        title="Lecturer answers master switch"
        description="When disabled, lecturer workflows and student-facing answers are hidden app-wide."
        compact
      >
        <div className="px-4 py-3">
          <label className="flex items-start gap-2.5 rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2.5">
            <input
              type="checkbox"
              checked={Boolean(state.lecturerAnswersEnabled)}
              onChange={setBool("lecturerAnswersEnabled")}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500/20"
            />
            <span className="min-w-0">
              <span className="block text-sm font-semibold text-slate-900">Lecturer answers enabled</span>
              <span className="mt-0.5 block text-xs text-slate-500">
                Lecturers can submit answers; students with an active subject unlock can view and like published answers.
              </span>
            </span>
          </label>
        </div>
      </AdminSettingsCard>

      <AdminSettingsCard
        tone="blue"
        title="Answer workflow & subject access"
        description="Peer-review rules and when lecturers unlock full browse access to their specializations."
        compact
      >
        <div className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-2 lg:grid-cols-4">
          <AdminNumberField
            id="lecturer-max-answers"
            label="Max answers per question"
            hint="Hard cap across all lecturers"
            value={String(state.maxAnswersPerQuestion)}
            onChange={set("maxAnswersPerQuestion")}
            min={1}
          />
          <AdminNumberField
            id="lecturer-approvals"
            label="Approvals to publish"
            hint="Distinct lecturer approvals required"
            value={String(state.approvalsRequired)}
            onChange={set("approvalsRequired")}
            min={1}
          />
          <AdminNumberField
            id="lecturer-max-parts"
            label="Max answer parts"
            hint="Marks-aware sections per submission"
            value={String(state.maxAnswerParts)}
            onChange={set("maxAnswerParts")}
            min={1}
          />
          <AdminNumberField
            id="lecturer-published-access"
            label="Published answers for full access"
            hint="Published answers visible to students before paywall-free browse (unverified lecturers only; verified lecturers get immediate access)"
            value={String(state.publishedAnswersForFullAccess)}
            onChange={set("publishedAnswersForFullAccess")}
            min={0}
          />
        </div>
      </AdminSettingsCard>

      <AdminSettingsCard
        tone="amber"
        title="Points & royalty"
        description="Gamification points and royalty when a paid student views an answer."
        compact
      >
        <div className="grid grid-cols-1 gap-2 px-4 py-3 sm:grid-cols-2 lg:grid-cols-3">
          <AdminNumberField
            id="lecturer-points-publish"
            label="Points on publish"
            value={String(state.pointsOnPublish)}
            onChange={set("pointsOnPublish")}
          />
          <AdminNumberField
            id="lecturer-points-approval"
            label="Points per approval given"
            value={String(state.pointsOnApprovalGiven)}
            onChange={set("pointsOnApprovalGiven")}
          />
          <AdminNumberField
            id="lecturer-points-suggestion"
            label="Points per suggestion"
            value={String(state.pointsOnSuggestion)}
            onChange={set("pointsOnSuggestion")}
          />
          <AdminNumberField
            id="lecturer-points-like"
            label="Points per like"
            value={String(state.pointsPerLike)}
            onChange={set("pointsPerLike")}
          />
          <AdminNumberField
            id="lecturer-royalty-view"
            label="Royalty per view"
            hint="Logged when a paid student views a published answer (once per student per answer)"
            value={String(state.royaltyAmountPerView)}
            onChange={set("royaltyAmountPerView")}
            step={0.01}
          />
          <div className="min-w-0">
            <label htmlFor="lecturer-royalty-currency" className="mb-1 block text-[11px] font-semibold text-slate-500">
              Royalty currency
            </label>
            <input
              id="lecturer-royalty-currency"
              type="text"
              maxLength={3}
              value={state.royaltyCurrency ?? LECTURER_DEFAULTS.royaltyCurrency}
              onChange={set("royaltyCurrency")}
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold uppercase text-slate-800"
            />
          </div>
        </div>
      </AdminSettingsCard>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
        <AdminSettingsCard
          tone="blue"
          title="Lifetime badges"
          description="Total points thresholds (bronze → expert)."
          compact
        >
          <div className="grid grid-cols-2 gap-2 px-4 py-3">
            <AdminNumberField
              id="lecturer-badge-bronze"
              label="Bronze"
              value={String(state.badgeBronzeThreshold)}
              onChange={set("badgeBronzeThreshold")}
            />
            <AdminNumberField
              id="lecturer-badge-silver"
              label="Silver"
              value={String(state.badgeSilverThreshold)}
              onChange={set("badgeSilverThreshold")}
            />
            <AdminNumberField
              id="lecturer-badge-gold"
              label="Gold"
              value={String(state.badgeGoldThreshold)}
              onChange={set("badgeGoldThreshold")}
            />
            <AdminNumberField
              id="lecturer-badge-expert"
              label="Expert"
              value={String(state.badgeExpertThreshold)}
              onChange={set("badgeExpertThreshold")}
            />
          </div>
        </AdminSettingsCard>

        <AdminSettingsCard
          tone="emerald"
          title="Annual loyalty (student likes)"
          description="Resets each calendar year; tiers from total likes received."
          compact
        >
          <div className="grid grid-cols-2 gap-2 px-4 py-3">
            <AdminNumberField
              id="lecturer-loyalty-bronze"
              label="Bronze likes"
              value={String(state.loyaltyBronzeLikes)}
              onChange={set("loyaltyBronzeLikes")}
            />
            <AdminNumberField
              id="lecturer-loyalty-silver"
              label="Silver likes"
              value={String(state.loyaltySilverLikes)}
              onChange={set("loyaltySilverLikes")}
            />
            <AdminNumberField
              id="lecturer-loyalty-gold"
              label="Gold likes"
              value={String(state.loyaltyGoldLikes)}
              onChange={set("loyaltyGoldLikes")}
            />
            <AdminNumberField
              id="lecturer-loyalty-platinum"
              label="Platinum likes"
              value={String(state.loyaltyPlatinumLikes)}
              onChange={set("loyaltyPlatinumLikes")}
            />
          </div>
        </AdminSettingsCard>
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
          {isSaving ? "Saving…" : "Save lecturer settings"}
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
  );
}
