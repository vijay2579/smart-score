import { useMemo, useState } from "react";
import { STUDENT_PAGES } from "../../lib/pageAccess";
import {
  useGetPageAccessSettingsQuery,
  useSavePageAccessSettingsMutation,
} from "../../store/contentApi";
import AppButton from "../core/AppButton";
import Loader from "../core/Loader";
import AdminSettingsCard from "./AdminSettingsCard";

const PUBLIC_DEFAULTS = Object.fromEntries(STUDENT_PAGES.map(({ key }) => [key, false]));

function AccessIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v13a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 18.5z" />
      <path d="M8 7h8M8 11h8M8 15h4" />
    </svg>
  );
}

function errorMessage(error) {
  return error?.data?.message || error?.message || error?.error || "Could not save page access settings.";
}

function equalMaps(left, right) {
  return STUDENT_PAGES.every(({ key }) => Boolean(left?.[key]) === Boolean(right?.[key]));
}

export default function PageAccessSettingsCard() {
  const { data, isLoading, isFetching, isError, error: queryError, refetch } = useGetPageAccessSettingsQuery(undefined, {
    refetchOnMountOrArgChange: true,
  });
  const [savePageAccessSettings, saveState] = useSavePageAccessSettingsMutation();
  const [draft, setDraft] = useState(PUBLIC_DEFAULTS);
  const [loadedPolicy, setLoadedPolicy] = useState(null);

  if (data && data !== loadedPolicy) {
    setLoadedPolicy(data);
    setDraft({ ...PUBLIC_DEFAULTS, ...data });
  }

  const isReady = Boolean(data);
  const isDirty = isReady && !equalMaps(draft, data);
  const statusText = useMemo(() => {
    if (isLoading && !data) return "Loading access policy…";
    if (isFetching) return "Refreshing…";
    if (isError && !data) return errorMessage(queryError);
    return "All student pages are public until you turn on a requirement.";
  }, [data, isError, isFetching, isLoading, queryError]);

  function setPageAccess(key, loginRequired) {
    setDraft((current) => ({ ...current, [key]: loginRequired }));
  }

  function makeAllPublic() {
    setDraft({ ...PUBLIC_DEFAULTS });
  }

  async function save() {
    try {
      await savePageAccessSettings(draft).unwrap();
      await refetch();
    } catch {
      // The mutation error is rendered below; do not discard the dirty draft.
    }
  }

  return (
    <AdminSettingsCard
      tone="blue"
      icon={AccessIcon}
      title="Page login requirements"
      description="Choose which student page views require an account"
      minimizedDescription="All student pages public by default"
      defaultMinimized={false}
      minimizable={false}
      className="mb-2"
    >
      <div className="space-y-2 px-3 py-2.5 text-[12px] leading-snug">
        <p className="text-[11px] text-slate-500">{statusText}</p>
        <p className="text-[11px] text-slate-500">
          These switches control page views only. Personal records, saved reports, payments and AI report generation still require the appropriate account access.
        </p>
        {isLoading && !data ? (
          <div className="py-3">
            <Loader label="Loading page access…" size="sm" />
          </div>
        ) : null}
        <div className="grid grid-cols-1 gap-1.5 md:grid-cols-2">
          {STUDENT_PAGES.map((page) => (
            <label
              key={page.key}
              className="flex min-h-12 items-center gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2 hover:border-blue-100 hover:bg-blue-50/30"
            >
              <input
                type="checkbox"
                checked={Boolean(draft[page.key])}
                onChange={(event) => setPageAccess(page.key, event.target.checked)}
                disabled={!isReady || saveState.isLoading}
                aria-label={`${page.label}: require login`}
                className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500/20"
              />
              <span className="min-w-0">
                <span className="block font-semibold text-slate-800">{page.label}</span>
                <span className="block text-[10px] text-slate-500">
                  {page.key === "dashboard" || ["mostAppeared", "predictionAnalysis", "mostTopics", "mostKeywords", "predicted", "browsePaper", "syllabusSearch"].includes(page.key)
                    ? "Academic browsing"
                    : "Account action or personal records"}
                </span>
              </span>
            </label>
          ))}
        </div>
        {saveState.isError ? <p className="text-[11px] text-rose-600">{errorMessage(saveState.error)}</p> : null}
        <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-slate-100 pt-2">
          <AppButton
            type="button"
            variant="secondary"
            size="xs"
            className="h-7 w-auto px-2.5 text-[10px]"
            onClick={makeAllPublic}
            disabled={!isReady || saveState.isLoading || !Object.values(draft).some(Boolean)}
          >
            Make all public
          </AppButton>
          <AppButton
            type="button"
            size="xs"
            className="h-7 w-auto px-3 text-[10px]"
            onClick={save}
            disabled={!isDirty || saveState.isLoading}
          >
            {saveState.isLoading ? "Saving…" : "Save"}
          </AppButton>
        </div>
      </div>
    </AdminSettingsCard>
  );
}
