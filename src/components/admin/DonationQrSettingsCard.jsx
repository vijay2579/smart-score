import { useEffect, useMemo, useState } from "react";
import AppButton from "../core/AppButton";
import AdminSettingsCard from "./AdminSettingsCard";

const MAX_QR_BYTES = 5 * 1024 * 1024;
const ALLOWED_QR_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const ALLOWED_QR_EXTS = /\.(png|jpe?g|webp)$/i;

function DonationIcon(props) {
  return (
	<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" {...props}>
	  <path d="M12 21s-7-4.35-7-10a4 4 0 0 1 7-2.65A4 4 0 0 1 19 11c0 5.65-7 10-7 10Z" />
	  <path d="M12 11v5m-2-2h4" />
	</svg>
  );
}

export default function DonationQrSettingsCard({
  qrUrl,
  donationButtonEnabled = true,
  onSave,
  isSaving,
  onSaveButtonVisibility,
  isSavingButtonVisibility,
}) {
  const [file, setFile] = useState(null);
  const [buttonEnabled, setButtonEnabled] = useState(donationButtonEnabled);
  const [previousVisibility, setPreviousVisibility] = useState(donationButtonEnabled);
  const [validationError, setValidationError] = useState("");
  const previewUrl = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);

  if (donationButtonEnabled !== previousVisibility) {
    setPreviousVisibility(donationButtonEnabled);
    setButtonEnabled(donationButtonEnabled);
  }

  const isVisibilityDirty = buttonEnabled !== donationButtonEnabled;

  async function handleSaveButtonVisibility() {
    const saved = await onSaveButtonVisibility(buttonEnabled);
    if (saved) setPreviousVisibility(buttonEnabled);
  }

  useEffect(() => {
	if (!previewUrl) return undefined;
	return () => {
	  URL.revokeObjectURL(previewUrl);
	};
  }, [previewUrl]);

  function handleFileChange(event) {
	const nextFile = event.target.files?.[0] ?? null;
	event.target.value = "";
	setValidationError("");
	if (!nextFile) return;
	const mimeOk = ALLOWED_QR_TYPES.has(String(nextFile.type || "").toLowerCase());
	const extOk = ALLOWED_QR_EXTS.test(String(nextFile.name || ""));
	if (!mimeOk && !extOk) {
	  setValidationError("Choose a PNG, JPEG, or WebP QR-code image.");
	  return;
	}
	if (nextFile.size > MAX_QR_BYTES) {
	  setValidationError("The QR-code image must be 5 MB or smaller.");
	  return;
	}
	setFile(nextFile);
  }

  return (
	<AdminSettingsCard
	  tone="emerald"
	  icon={DonationIcon}
	  compact
	  title="Donations"
	  description="Manage the QR code and Donate button visibility"
	  minimizedDescription={`${donationButtonEnabled ? "Donate button shown" : "Donate button hidden"} · ${qrUrl ? "QR active" : "No QR uploaded"}`}
	>
	  <div className="flex flex-col gap-3 px-3 py-3 text-[12px]">
		<div className="flex items-center gap-2 rounded-lg border border-emerald-100 bg-emerald-50/60 px-2.5 py-1.5">
		  <input
			id="donation-button-enabled"
			type="checkbox"
			checked={buttonEnabled}
			onChange={(event) => setButtonEnabled(event.target.checked)}
			className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500/20"
		  />
		  <label htmlFor="donation-button-enabled" className="min-w-0 flex-1 cursor-pointer">
			<span className="block text-[12px] font-semibold text-slate-900">Show Donate button</span>
			<span className="block text-[10px] text-slate-500">{buttonEnabled ? "Visible to users" : "Hidden from users"}</span>
		  </label>
		  <AppButton type="button" size="xs" className="h-6 w-auto px-2.5 text-[10px]" onClick={handleSaveButtonVisibility} disabled={!isVisibilityDirty || isSavingButtonVisibility}>
			{isSavingButtonVisibility ? "Saving…" : "Save"}
		  </AppButton>
		</div>
		<div className="flex flex-col gap-3 sm:flex-row sm:items-center">
		<div className="flex min-h-32 w-32 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2">
		  {(previewUrl || qrUrl) ? (
			<img className="max-h-28 max-w-28 object-contain" src={previewUrl || qrUrl} alt="Donation QR code preview" />
		  ) : (
			<span className="text-center text-[11px] text-slate-500">Upload a QR-code image to show it to users.</span>
		  )}
		</div>
		<div className="flex min-w-0 flex-1 flex-col items-start gap-2">
		  <p className="text-slate-600">When the Donate button is enabled, users can scan this code from the bottom-right of the app.</p>
		  <label className="cursor-pointer rounded-lg border border-slate-200 bg-white px-3 py-2 font-semibold text-slate-700 hover:bg-slate-50">
			Choose QR image
			<input className="sr-only" type="file" accept="image/png,image/jpeg,image/webp" onChange={handleFileChange} disabled={isSaving} />
		  </label>
		  {file && <span className="max-w-full truncate text-[11px] text-slate-500">Selected: {file.name}</span>}
		  {validationError && <p className="text-xs text-red-600" role="alert">{validationError}</p>}
		  <AppButton type="button" size="xs" className="h-7 w-auto px-3 text-[11px]" onClick={() => onSave(file)} disabled={!file || isSaving}>
			{isSaving ? "Uploading…" : qrUrl ? "Update QR code" : "Upload QR code"}
		  </AppButton>
		</div>
		</div>
	  </div>
	</AdminSettingsCard>
  );
}
