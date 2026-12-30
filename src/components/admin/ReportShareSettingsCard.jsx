import { useState } from "react";
import AppButton from "../core/AppButton";
import AdminSettingsCard from "./AdminSettingsCard";

function ShareIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M12 3v12M7 8l5-5 5 5" />
    </svg>
  );
}

/** Admin switch for "Share predicted questions" links (report_share_settings). */
export default function ReportShareSettingsCard({ settings, onSave, isSaving }) {
  const saved = settings ? Boolean(settings.enabled) : true;
  const [enabled, setEnabled] = useState(saved);
  const isDirty = enabled !== saved;

  return (
    <AdminSettingsCard
      tone="blue"
      icon={ShareIcon}
      compact
      title="Report share links"
      description="Let students share their Predicted Questions reports as public preview links"
      minimizedDescription={enabled ? "Sharing enabled for everyone" : "Sharing turned off"}
    >
      <div className="flex flex-wrap items-end gap-3 px-3 py-3 text-xs">
        <label className="flex min-w-48 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
          <span>
            <strong className="block text-slate-900">Allow anyone to share links</strong>
            <small className="text-slate-500">
              Off = students can't create new share links (existing links keep working until stopped)
            </small>
          </span>
        </label>
        <AppButton type="button" size="xs" onClick={() => onSave({ enabled })} disabled={!isDirty || isSaving}>
          {isSaving ? "Saving…" : "Save settings"}
        </AppButton>
      </div>
    </AdminSettingsCard>
  );
}
