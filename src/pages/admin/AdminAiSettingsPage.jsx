import { useMemo, useState } from "react";
import Banner from "../../components/core/Banner";
import AppButton from "../../components/core/AppButton";
import Loader from "../../components/core/Loader";
import { useGetAdminAiSettingsQuery, useSaveAdminAiSettingsMutation } from "../../store/contentApi";
import { useToast } from "../../context/ToastContext";
import { BADGE, BADGE_VARIANTS, PAGE_CONTAINER, FORM_LABEL } from "../../styles/ui";

const SELECT = "min-h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-[13px]";
const NUMBER_INPUT = "min-h-9 w-28 rounded-md border border-slate-300 bg-white px-2 text-[13px]";
const TEXT_INPUT = "min-h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-[13px]";
const CARD = "rounded-2xl border border-slate-200 bg-white p-4 shadow-sm";

const THINKING_OPTIONS = ["low", "medium", "high", "xhigh"];
const INR = 88;

const FEATURE_ORDER = [
  "questionExtraction",
  "headerRead",
  "predictionReport",
  "modelQuestionPaper",
  "questionComparison",
  "syllabusReport",
];

function inr(usd) {
  return `₹${(Number(usd) * INR).toFixed(usd < 1 ? 1 : 0)}`;
}

function ModelSelect({ label, hint, value, onChange, models }) {
  const current = models.find((m) => m.id === value);
  return (
    <label className="block">
      <span className={FORM_LABEL}>{label}</span>
      <select className={SELECT} value={value} onChange={(e) => onChange(e.target.value)}>
        {models.map((m) => (
          <option key={m.id} value={m.id}>
            {m.label} — ${m.inputUsd} / ${m.outputUsd} per 1M ({m.tier})
          </option>
        ))}
      </select>
      {current && <span className="mt-1 block text-[12px] text-slate-500">{current.note}</span>}
      {hint && <span className="mt-1 block text-[12px] text-slate-500">{hint}</span>}
    </label>
  );
}

function ThinkingSelect({ label, value, onChange }) {
  return (
    <label className="block">
      <span className={FORM_LABEL}>{label}</span>
      <select className={SELECT} value={value || ""} onChange={(e) => onChange(e.target.value)}>
        <option value="">Default (model decides)</option>
        {THINKING_OPTIONS.map((t) => (
          <option key={t} value={t}>
            {t}
          </option>
        ))}
      </select>
    </label>
  );
}

function Toggle({ label, hint, checked, onChange }) {
  return (
    <label className="flex items-start gap-3 rounded-xl border border-slate-200 p-3">
      <input type="checkbox" className="mt-0.5 h-4 w-4" checked={!!checked} onChange={(e) => onChange(e.target.checked)} />
      <span>
        <span className="block text-[13px] font-semibold text-slate-800">{label}</span>
        {hint && <span className="block text-[12px] text-slate-500">{hint}</span>}
      </span>
    </label>
  );
}

const AUTO_PLAN = {
  questionExtraction: "Short/calculation papers (≤5 pages): Gemini 3.1 Flash-Lite first, checked for missing 4b/5c, failed pages, short text and wording vs the subject's own papers; anything that fails is re-read with Gemini 4 Hydrogen. Long papers (6+ pages), handwritten/tables-heavy papers, writing/English subjects, or subjects where the cheap model was rejected in 2+ of its last 10 papers go straight to Gemini 4 Hydrogen. Model choice is saved with each paper's cost.",
  headerRead: "Gemini 3.1 Flash-Lite first (headers are printed, short and cheap to read); if it fails, Gemini 4 Hydrogen reads the header.",
  reports: "Gemini 4 Hydrogen with low thinking: best question quality at a fraction of the cost of Carbon/Neon.",
};

function ModeToggle({ value, onChange, manualLabel = "Manual" }) {
  const options = [
    { id: "auto", label: "Auto", hint: "SmartScore picks models" },
    { id: "manual", label: manualLabel, hint: "Choose every setting" },
  ];
  return (
    <div className="mt-3 grid grid-cols-2 gap-2 sm:max-w-md" role="radiogroup">
      {options.map((o) => {
        const active = (value || "auto") === o.id;
        return (
          <button
            key={o.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(o.id)}
            className={`rounded-xl border p-3 text-left transition ${
              active ? "border-indigo-400 bg-indigo-50 ring-1 ring-indigo-300" : "border-slate-200 bg-white hover:border-slate-300"
            }`}
          >
            <span className="block text-[13px] font-semibold text-slate-900">{o.label}</span>
            <span className="block text-[12px] text-slate-500">{o.hint}</span>
          </button>
        );
      })}
    </div>
  );
}

function AutoNote({ children }) {
  return (
    <div className="mt-3 rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 text-[13px] text-indigo-950">
      <span className="font-semibold">Auto plan: </span>
      {children}
    </div>
  );
}

function ReportFeatureCard({ featureKey, labels, value, models, onChange }) {
  const meta = labels[featureKey];
  const auto = (value.mode || "auto") === "auto";
  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-slate-900">{meta.title}</h2>
        <span className={`${BADGE} ${auto ? BADGE_VARIANTS.green : BADGE_VARIANTS.neutral}`}>{auto ? "Auto" : "Manual"}</span>
      </div>
      <p className="mt-1 text-[13px] text-slate-600">{meta.description}</p>
      <ModeToggle value={value.mode} onChange={(mode) => onChange({ ...value, mode })} />
      {auto ? (
        <AutoNote>{featureKey === "headerRead" ? AUTO_PLAN.headerRead : AUTO_PLAN.reports}</AutoNote>
      ) : (
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <ModelSelect
          label="Model"
          value={value.model}
          models={models}
          onChange={(model) => onChange({ ...value, model })}
        />
        <ThinkingSelect
          label="Thinking level"
          value={value.thinkingLevel}
          onChange={(thinkingLevel) => onChange({ ...value, thinkingLevel })}
        />
      </div>
      )}
      <p className="mt-2 text-[12px] text-slate-400">Used by: {meta.usedBy}</p>
    </section>
  );
}

function ExtractionCard({ labels, value, models, defaults, onChange }) {
  const meta = labels.questionExtraction;
  const set = (patch) => onChange({ ...value, ...patch });
  const expensive = value.primaryModel !== defaults.primaryModel || value.escalateModel !== defaults.escalateModel;
  const auto = (value.mode || "auto") === "auto";
  return (
    <section className={CARD}>
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-[15px] font-semibold text-slate-900">{meta.title}</h2>
        {auto ? (
          <span className={`${BADGE} ${BADGE_VARIANTS.green}`}>Auto</span>
        ) : value.cheapFirstEnabled ? (
          <span className={`${BADGE} ${BADGE_VARIANTS.green}`}>Cheap-first on</span>
        ) : (
          <span className={`${BADGE} ${BADGE_VARIANTS.neutral}`}>Cheap-first off</span>
        )}
        {expensive && <span className={`${BADGE} ${BADGE_VARIANTS.amber}`}>Non-default models</span>}
      </div>
      <p className="mt-1 text-[13px] text-slate-600">{meta.description}</p>
      <ModeToggle value={value.mode} onChange={(mode) => set({ mode })} manualLabel="Manual rules" />
      {auto && (
        <>
          <AutoNote>{AUTO_PLAN.questionExtraction}</AutoNote>
          <p className="mt-2 text-[12px] text-slate-500">
            Switching to Manual fills the form below from the last Auto run. Saved prices per paper still apply to every model.
          </p>
        </>
      )}

      <div className={`mt-4 grid gap-3 sm:grid-cols-3 ${auto ? "hidden" : ""}`}>
        <ModelSelect label="Primary model" value={value.primaryModel} models={models} onChange={(primaryModel) => set({ primaryModel })} />
        <ModelSelect
          label="Fallback (primary fails or recitation block)"
          value={value.fallbackModel}
          models={models}
          onChange={(fallbackModel) => set({ fallbackModel })}
        />
        <ThinkingSelect label="Primary thinking level" value={value.primaryThinkingLevel} onChange={(primaryThinkingLevel) => set({ primaryThinkingLevel })} />
      </div>

      <div className={`${auto ? "hidden" : ""}`}>
      <div className="mt-5 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
        <Toggle
          label="Try the cheap model first"
          hint="Short/calculation papers come out the same on a cheap model (~7x cheaper). Each result is checked below; failing papers are re-read with the primary model."
          checked={value.cheapFirstEnabled}
          onChange={(cheapFirstEnabled) => set({ cheapFirstEnabled })}
        />
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <ModelSelect
            label="Cheap model"
            value={value.cheapModel}
            models={models.filter((m) => m.tier === "cheap")}
            onChange={(cheapModel) => set({ cheapModel })}
          />
          <ModelSelect
            label="Upgrade to (when a check fails)"
            hint="A paper is re-read with this model only if a check below fails."
            value={value.escalateModel}
            models={models}
            onChange={(escalateModel) => set({ escalateModel })}
          />
        </div>
      </div>

      <h3 className="mt-5 text-[13px] font-semibold uppercase tracking-wide text-slate-500">Upgrade checks</h3>
      <div className="mt-2 grid gap-2 sm:grid-cols-2">
        <Toggle
          label="Whole question numbers missing"
          hint="e.g. the paper jumps 3 → 6 even after a recovery pass."
          checked={value.escalateOnMissingWholeNumbers}
          onChange={(escalateOnMissingWholeNumbers) => set({ escalateOnMissingWholeNumbers })}
        />
        <Toggle
          label="Sub-questions missing"
          hint="e.g. 4a and 4c found but 4b is missing, or the OR-alternate 5 has different parts than 4."
          checked={value.escalateOnMissingSubParts}
          onChange={(escalateOnMissingSubParts) => set({ escalateOnMissingSubParts })}
        />
        <Toggle
          label="A page could not be read"
          checked={value.escalateOnFailedPages}
          onChange={(escalateOnFailedPages) => set({ escalateOnFailedPages })}
        />
        <Toggle
          label="Questions mostly empty or very short"
          checked={value.escalateOnShortText}
          onChange={(escalateOnShortText) => set({ escalateOnShortText })}
        />
      </div>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={FORM_LABEL}>Max share of short questions (0–1)</span>
          <input
            type="number"
            min="0"
            max="1"
            step="0.05"
            className={NUMBER_INPUT}
            value={value.maxShortTextShare}
            disabled={!value.escalateOnShortText}
            onChange={(e) => set({ maxShortTextShare: Number(e.target.value) })}
          />
        </label>
        <Toggle
          label="Wording much shorter than this subject's papers"
          hint="Catches paraphrasing: if questions are far shorter than the subject's already-processed papers."
          checked={value.escalateOnShortVsHistory}
          onChange={(escalateOnShortVsHistory) => set({ escalateOnShortVsHistory })}
        />
        <label className="block">
          <span className={FORM_LABEL}>Minimum words ratio vs history (0.1–2)</span>
          <input
            type="number"
            min="0.1"
            max="2"
            step="0.05"
            className={NUMBER_INPUT}
            value={value.minWordsRatioVsHistory}
            disabled={!value.escalateOnShortVsHistory}
            onChange={(e) => set({ minWordsRatioVsHistory: Number(e.target.value) })}
          />
        </label>
      </div>

      <h3 className="mt-5 text-[13px] font-semibold uppercase tracking-wide text-slate-500">Always use the primary model for</h3>
      <label className="mt-2 block">
        <span className="block text-[12px] text-slate-500">
          Comma-separated subject keywords (case-insensitive). Writing/English papers are paraphrased by the cheap model.
        </span>
        <textarea
          className={`${TEXT_INPUT} mt-1 min-h-16 py-2`}
          value={value.alwaysPrimarySubjects}
          onChange={(e) => set({ alwaysPrimarySubjects: e.target.value })}
        />
      </label>

      <div className="mt-5 grid gap-3 sm:grid-cols-2">
        <ModelSelect
          label="Helper model (visual regions, question numbers)"
          value={value.helperModel}
          models={models}
          onChange={(helperModel) => set({ helperModel })}
        />
        <ModelSelect
          label="Recitation recovery model"
          hint="Used when a page is blocked as copyrighted."
          value={value.recitationRecoveryModel}
          models={models}
          onChange={(recitationRecoveryModel) => set({ recitationRecoveryModel })}
        />
      </div>
      </div>
      <p className="mt-2 text-[12px] text-slate-400">Used by: {meta.usedBy}</p>
    </section>
  );
}

export default function AdminAiSettingsPage() {
  const { showToast } = useToast();
  const { data, isLoading, isError, error, refetch } = useGetAdminAiSettingsQuery();
  const [save, { isLoading: isSaving }] = useSaveAdminAiSettingsMutation();
  // `edited` holds unsaved changes; until then the page always renders the
  // server copy, so a refetch or save never needs an effect to sync.
  const [edited, setEdited] = useState(null);
  const draft = edited ?? data?.settings ?? null;
  const setDraft = (next) => setEdited(typeof next === "function" ? next(draft) : next);

  const dirty = useMemo(
    () => !!(draft && data?.settings) && JSON.stringify(draft) !== JSON.stringify(data.settings),
    [draft, data],
  );

  const updateFeature = (key, value) => setDraft((d) => ({ ...d, [key]: value }));

  const onSave = async () => {
    try {
      await save(draft).unwrap();
      setEdited(null);
      showToast("AI settings saved. New papers use them within 30 seconds.", { type: "success" });
    } catch (err) {
      showToast(err?.message || "Could not save AI settings.", { type: "error" });
    }
  };

  if (isLoading) {
    return (
      <div className={PAGE_CONTAINER}>
        <Loader />
      </div>
    );
  }
  if (isError || !draft) {
    return (
      <div className={PAGE_CONTAINER}>
        <Banner variant="error">{error?.message || "Could not load AI settings."}</Banner>
        <AppButton variant="outline" className="mt-3" onClick={refetch}>
          Retry
        </AppButton>
      </div>
    );
  }

  const { models = [], labels = {}, defaults = {} } = data;

  return (
    <div className={PAGE_CONTAINER}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-slate-900">AI models</h1>
          <p className="mt-1 text-[13px] text-slate-600">
            Auto (default) lets SmartScore pick the cheapest model that keeps quality; switch a feature to Manual to set models yourself.
            Gemini Helium is not offered: it gave no cost or quality benefit over Hydrogen in tests.
          </p>
        </div>
        <div className="flex gap-2">
          {dirty && (
            <AppButton variant="outline" onClick={() => setEdited(null)}>
              Discard
            </AppButton>
          )}
          <AppButton onClick={onSave} disabled={!dirty || isSaving}>
            {isSaving ? "Saving…" : "Save changes"}
          </AppButton>
        </div>
      </div>

      <div className="mt-4 overflow-x-auto rounded-2xl border border-slate-200">
        <table className="w-full text-left text-[13px]">
          <thead className="bg-slate-50 text-[12px] uppercase tracking-wide text-slate-500">
            <tr>
              <th className="px-3 py-2">Model</th>
              <th className="px-3 py-2">Tier</th>
              <th className="px-3 py-2">Input / 1M</th>
              <th className="px-3 py-2">Output / 1M</th>
              <th className="px-3 py-2">Thinking</th>
            </tr>
          </thead>
          <tbody>
            {models.map((m) => (
              <tr key={m.id} className="border-t border-slate-100">
                <td className="px-3 py-2 font-medium text-slate-800">{m.label}</td>
                <td className="px-3 py-2">
                  <span
                    className={`${BADGE} ${
                      m.tier === "cheap" ? BADGE_VARIANTS.green : m.tier === "premium" ? BADGE_VARIANTS.red : BADGE_VARIANTS.blue
                    }`}
                  >
                    {m.tier}
                  </span>
                </td>
                <td className="px-3 py-2">
                  ${m.inputUsd} <span className="text-slate-400">({inr(m.inputUsd)})</span>
                </td>
                <td className="px-3 py-2">
                  ${m.outputUsd} <span className="text-slate-400">({inr(m.outputUsd)})</span>
                </td>
                <td className="px-3 py-2 text-slate-600">{m.thinkingLevels?.length ? m.thinkingLevels.join(", ") : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="mt-4 space-y-4">
        {FEATURE_ORDER.map((key) =>
          key === "questionExtraction" ? (
            <ExtractionCard
              key={key}
              labels={labels}
              value={draft[key]}
              models={models}
              defaults={defaults[key]}
              onChange={(v) => updateFeature(key, v)}
            />
          ) : key === "headerRead" && (draft[key].mode || "auto") === "auto" ? (
            <ReportFeatureCard
              key={key}
              featureKey={key}
              labels={labels}
              value={draft[key]}
              models={models}
              onChange={(v) => updateFeature(key, v)}
            />
          ) : (
            <ReportFeatureCard
              key={key}
              featureKey={key}
              labels={labels}
              value={draft[key]}
              models={models}
              onChange={(v) => updateFeature(key, v)}
            />
          ),
        )}
      </div>

      {dirty && (
        <div className="sticky bottom-3 z-10 mt-4 flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 px-4 py-2 text-[13px] text-amber-900 shadow">
          <span>Unsaved changes</span>
          <AppButton size="sm" onClick={onSave} disabled={isSaving}>
            {isSaving ? "Saving…" : "Save changes"}
          </AppButton>
        </div>
      )}
    </div>
  );
}
