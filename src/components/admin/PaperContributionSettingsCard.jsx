import { useState } from "react";
import AppButton from "../core/AppButton";
import AdminSettingsCard from "./AdminSettingsCard";

function UploadIcon(props) {
  return (
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
	  <path d="M12 16V4m0 0L7 9m5-5 5 5M5 15v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-4" />
	</svg>
  );
}

export default function PaperContributionSettingsCard({ settings, onSave, isSaving }) {
  const [enabled, setEnabled] = useState(Boolean(settings?.enabled));
  const [creditsPerPaper, setCreditsPerPaper] = useState(String(settings?.creditsPerPaper ?? 1));
  const isDirty = enabled !== Boolean(settings?.enabled) || Number(creditsPerPaper) !== Number(settings?.creditsPerPaper ?? 1);

  return (
	<AdminSettingsCard
	  tone="blue"
	  icon={UploadIcon}
	  compact
	  title="Student paper contributions"
	  description="Control uploads and the credit reward for accepted papers"
	  minimizedDescription={`${enabled ? "Uploads enabled" : "Uploads disabled"} · ${creditsPerPaper} credit${creditsPerPaper === "1" ? "" : "s"} per accepted paper`}
	>
	  <div className="flex flex-wrap items-end gap-3 px-3 py-3 text-xs">
		<label className="flex min-w-48 flex-1 items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
		  <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} />
		  <span><strong className="block text-slate-900">Enable student uploads</strong><small className="text-slate-500">Students can contribute PDF papers</small></span>
		</label>
		<label className="flex flex-col gap-1 font-semibold text-slate-700">
		  Credits per accepted paper
		  <select className="rounded-lg border border-slate-300 bg-white px-3 py-2" value={creditsPerPaper} onChange={(event) => setCreditsPerPaper(event.target.value)}>
			<option value="1">1 credit</option>
			<option value="2">2 credits</option>
		  </select>
		</label>
		<AppButton type="button" size="xs" onClick={() => onSave({ enabled, creditsPerPaper: Number(creditsPerPaper) })} disabled={!isDirty || isSaving}>
		  {isSaving ? "Saving…" : "Save settings"}
		</AppButton>
	  </div>
	</AdminSettingsCard>
  );
}
