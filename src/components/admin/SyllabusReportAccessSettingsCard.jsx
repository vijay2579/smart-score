import { useEffect, useState } from "react";
import { useGetSyllabusReportSettingsQuery, useSaveSyllabusReportAccessMutation } from "../../store/contentApi";
import AppButton from "../core/AppButton";
import Loader from "../core/Loader";
import AdminSettingsCard from "./AdminSettingsCard";

function AccessIcon(props) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}><path d="M7 10V7a5 5 0 0 1 10 0v3" /><rect x="4" y="10" width="16" height="10" rx="2" /><path d="M12 14v2" /></svg>;
}

function errorMessage(error) {
  return error?.data?.message || error?.data?.error || error?.message || error?.error || "Could not save syllabus report access settings.";
}

export default function SyllabusReportAccessSettingsCard() {
  const { data, isLoading, isFetching, isError, error, refetch } = useGetSyllabusReportSettingsQuery(undefined, { refetchOnMountOrArgChange: true });
  const [save, saveState] = useSaveSyllabusReportAccessMutation();
  const [draft, setDraft] = useState(null);
  const [loadedValue, setLoadedValue] = useState(null);
  const [success, setSuccess] = useState("");

  useEffect(() => {
    if (!data || data === loadedValue) return;
    // Server policy hydrates the editable draft only after a fresh read.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoadedValue(data);
    setDraft(Boolean(data.signinRequired));
    setSuccess("");
  }, [data, loadedValue]);

  const ready = typeof draft === "boolean";
  const dirty = ready && data && draft !== Boolean(data.signinRequired);
  const status = isLoading && !data ? "Loading report access policy…" : isFetching ? "Refreshing saved policy…" : draft ? "ON: visitors see up to 6 questions, then sign in to view the full report up to 40." : "OFF: visitors can view the full read-only report up to 40 questions.";

  async function handleSave() {
    setSuccess("");
    try {
      await save({ signinRequired: draft }).unwrap();
      await refetch();
      setSuccess("Syllabus report access setting saved.");
    } catch {
      // Keep the dirty draft visible; the mutation error explains the failure.
    }
  }

  return (
    <div data-testid="syllabus-report-access-settings">
      <AdminSettingsCard tone="indigo" icon={AccessIcon} title="Syllabus report access" description="Control sign-in for the full read-only syllabus report" minimizedDescription="Full report sign-in is required by default" defaultMinimized={false} minimizable={false} className="mb-2" compact>
        <div className="space-y-2 px-3 py-2.5 text-[12px] leading-snug">
        <p className="text-[11px] text-slate-500">{status}</p>
        <p className="text-[11px] text-slate-500">This switch is separate from whole-page login requirements. Paid/private actions, credits, saved AI reports and personal records remain protected.</p>
        {isLoading && !data ? <div className="py-2"><Loader label="Loading report access…" size="sm" /></div> : null}
        {isError && !data ? <p className="text-[11px] text-rose-600">{errorMessage(error)}</p> : null}
        <label className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/70 px-2.5 py-2.5 hover:border-indigo-100 hover:bg-indigo-50/30">
          <input type="checkbox" checked={Boolean(draft)} onChange={(event) => { setDraft(event.target.checked); setSuccess(""); }} disabled={!ready || saveState.isLoading} aria-label="Require sign-in to view the full syllabus report" className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/20" />
          <span className="font-semibold text-slate-800">Require sign-in to view the full syllabus report</span>
        </label>
        {saveState.isError ? <p className="text-[11px] text-rose-600">{errorMessage(saveState.error)}</p> : null}
        {success ? <p className="text-[11px] text-emerald-700" role="status">{success}</p> : null}
        <div className="flex justify-end border-t border-slate-100 pt-2">
          <AppButton type="button" size="xs" className="h-7 w-auto px-3 text-[10px]" onClick={handleSave} disabled={!dirty || saveState.isLoading}>{saveState.isLoading ? "Saving…" : "Save"}</AppButton>
        </div>
        </div>
      </AdminSettingsCard>
    </div>
  );
}
