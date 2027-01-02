import { useEffect, useMemo, useState } from "react";
import AppButton from "../core/AppButton";
import AdminNumberField from "./AdminNumberField";
import AdminSettingsCard from "./AdminSettingsCard";

const MAX_QR_BYTES = 5 * 1024 * 1024;
const ALLOWED_QR_TYPES = new Set(["image/png", "image/jpeg", "image/jpg", "image/webp"]);
const ALLOWED_QR_EXTS = /\.(png|jpe?g|webp)$/i;

const DEFAULTS = {
  questionsOnlyPaywallEnabled: true,
  answersPaywallEnabled: true,
  questionsOnlyAmount: 99,
  questionsWithAnswersAmount: 249,
  freeQuestionsCount: 5,
  validityDays: 180,
  refundGuaranteeMarks: 110,
  refundGuaranteeTotalMarks: 200,
  refundWindowHours: 24,
  refundGuaranteeVisible: true,
  upiId: "",
  contactEmail: "ashwinidn1994@gmail.com",
  contactWhatsapp: "",
  qrInstructions:
    "Scan the QR code to pay via UPI, then contact us with your payment screenshot / UTR reference and account email so we can enable access.",
};

function SparkleIcon(props) {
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
      <path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z" />
      <path d="M5 19l.9 2.1L8 22l-2.1.9L5 25" transform="scale(0.85) translate(16 -2)" />
    </svg>
  );
}

function settingsEqual(a, b) {
  return (
    Boolean(a.questionsOnlyPaywallEnabled) === Boolean(b.questionsOnlyPaywallEnabled) &&
    Boolean(a.answersPaywallEnabled) === Boolean(b.answersPaywallEnabled) &&
    Number(a.questionsOnlyAmount) === Number(b.questionsOnlyAmount) &&
    Number(a.questionsWithAnswersAmount) === Number(b.questionsWithAnswersAmount) &&
    Number(a.freeQuestionsCount) === Number(b.freeQuestionsCount) &&
    Number(a.validityDays) === Number(b.validityDays) &&
    Number(a.refundGuaranteeMarks) === Number(b.refundGuaranteeMarks) &&
    Number(a.refundGuaranteeTotalMarks) === Number(b.refundGuaranteeTotalMarks) &&
    Number(a.refundWindowHours) === Number(b.refundWindowHours) &&
    Boolean(a.refundGuaranteeVisible ?? true) === Boolean(b.refundGuaranteeVisible ?? true) &&
    String(a.upiId || "").trim() === String(b.upiId || "").trim() &&
    String(a.contactEmail || "").trim() === String(b.contactEmail || "").trim() &&
    String(a.contactWhatsapp || "").trim() === String(b.contactWhatsapp || "").trim() &&
    String(a.qrInstructions || "").trim() === String(b.qrInstructions || "").trim()
  );
}

export default function PredictedQuestionsSettingsCard({
  settings,
  onSave,
  isSaving,
  onSaveQr,
  isSavingQr,
}) {
  const initial = settings ?? DEFAULTS;

  const [questionsOnlyPaywallEnabled, setQuestionsOnlyPaywallEnabled] = useState(
    Boolean(initial.questionsOnlyPaywallEnabled),
  );
  const [answersPaywallEnabled, setAnswersPaywallEnabled] = useState(
    Boolean(initial.answersPaywallEnabled),
  );
  const [questionsOnlyAmount, setQuestionsOnlyAmount] = useState(String(initial.questionsOnlyAmount));
  const [questionsWithAnswersAmount, setQuestionsWithAnswersAmount] = useState(
    String(initial.questionsWithAnswersAmount),
  );
  const [freeQuestionsCount, setFreeQuestionsCount] = useState(String(initial.freeQuestionsCount));
  const [validityDays, setValidityDays] = useState(String(initial.validityDays));
  const [refundGuaranteeMarks, setRefundGuaranteeMarks] = useState(
    String(initial.refundGuaranteeMarks ?? 110),
  );
  const [refundGuaranteeTotalMarks, setRefundGuaranteeTotalMarks] = useState(
    String(initial.refundGuaranteeTotalMarks ?? 200),
  );
  const [refundWindowHours, setRefundWindowHours] = useState(
    String(initial.refundWindowHours ?? 24),
  );
  const [refundGuaranteeVisible, setRefundGuaranteeVisible] = useState(
    initial.refundGuaranteeVisible !== false,
  );
  const [upiId, setUpiId] = useState(initial.upiId || "");
  const [contactEmail, setContactEmail] = useState(initial.contactEmail || DEFAULTS.contactEmail);
  const [contactWhatsapp, setContactWhatsapp] = useState(initial.contactWhatsapp || "");
  const [qrInstructions, setQrInstructions] = useState(
    initial.qrInstructions || DEFAULTS.qrInstructions,
  );
  const [prevSettings, setPrevSettings] = useState(initial);

  const [qrFile, setQrFile] = useState(null);
  const [qrError, setQrError] = useState("");
  const previewUrl = useMemo(() => (qrFile ? URL.createObjectURL(qrFile) : ""), [qrFile]);

  if (settings && settings !== prevSettings) {
    setPrevSettings(settings);
    setQuestionsOnlyPaywallEnabled(Boolean(settings.questionsOnlyPaywallEnabled));
    setAnswersPaywallEnabled(Boolean(settings.answersPaywallEnabled));
    setQuestionsOnlyAmount(String(settings.questionsOnlyAmount));
    setQuestionsWithAnswersAmount(String(settings.questionsWithAnswersAmount));
    setFreeQuestionsCount(String(settings.freeQuestionsCount));
    setValidityDays(String(settings.validityDays));
    setRefundGuaranteeMarks(String(settings.refundGuaranteeMarks ?? 110));
    setRefundGuaranteeTotalMarks(String(settings.refundGuaranteeTotalMarks ?? 200));
    setRefundWindowHours(String(settings.refundWindowHours ?? 24));
    setRefundGuaranteeVisible(settings.refundGuaranteeVisible !== false);
    setUpiId(settings.upiId || "");
    setContactEmail(settings.contactEmail || DEFAULTS.contactEmail);
    setContactWhatsapp(settings.contactWhatsapp || "");
    setQrInstructions(settings.qrInstructions || DEFAULTS.qrInstructions);
  }

  useEffect(() => {
    if (!previewUrl) return undefined;
    return () => {
      URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const numericOk =
    questionsOnlyAmount !== "" &&
    !Number.isNaN(Number(questionsOnlyAmount)) &&
    Number(questionsOnlyAmount) >= 0 &&
    questionsWithAnswersAmount !== "" &&
    !Number.isNaN(Number(questionsWithAnswersAmount)) &&
    Number(questionsWithAnswersAmount) >= 0 &&
    freeQuestionsCount !== "" &&
    !Number.isNaN(Number(freeQuestionsCount)) &&
    Number(freeQuestionsCount) >= 0 &&
    Number(freeQuestionsCount) <= 40 &&
    validityDays !== "" &&
    !Number.isNaN(Number(validityDays)) &&
    Number(validityDays) > 0 &&
    refundGuaranteeTotalMarks !== "" &&
    !Number.isNaN(Number(refundGuaranteeTotalMarks)) &&
    Number(refundGuaranteeTotalMarks) > 0 &&
    refundGuaranteeMarks !== "" &&
    !Number.isNaN(Number(refundGuaranteeMarks)) &&
    Number(refundGuaranteeMarks) >= 0 &&
    Number(refundGuaranteeMarks) <= Number(refundGuaranteeTotalMarks) &&
    refundWindowHours !== "" &&
    !Number.isNaN(Number(refundWindowHours)) &&
    Number(refundWindowHours) > 0;

  const nextSettings = {
    questionsOnlyPaywallEnabled,
    answersPaywallEnabled,
    questionsOnlyAmount: Number(questionsOnlyAmount),
    questionsWithAnswersAmount: Number(questionsWithAnswersAmount),
    freeQuestionsCount: Number(freeQuestionsCount),
    validityDays: Number(validityDays),
    refundGuaranteeMarks: Number(refundGuaranteeMarks),
    refundGuaranteeTotalMarks: Number(refundGuaranteeTotalMarks),
    refundWindowHours: Number(refundWindowHours),
    refundGuaranteeVisible,
    qrImagePath: settings?.qrImagePath ?? null,
    upiId: upiId.trim(),
    contactEmail: contactEmail.trim() || DEFAULTS.contactEmail,
    contactWhatsapp: contactWhatsapp.trim(),
    qrInstructions: qrInstructions.trim() || DEFAULTS.qrInstructions,
  };

  const isDirty = numericOk && !settingsEqual(nextSettings, initial);

  function handleReset() {
    setQuestionsOnlyPaywallEnabled(Boolean(initial.questionsOnlyPaywallEnabled));
    setAnswersPaywallEnabled(Boolean(initial.answersPaywallEnabled));
    setQuestionsOnlyAmount(String(initial.questionsOnlyAmount));
    setQuestionsWithAnswersAmount(String(initial.questionsWithAnswersAmount));
    setFreeQuestionsCount(String(initial.freeQuestionsCount));
    setValidityDays(String(initial.validityDays));
    setRefundGuaranteeMarks(String(initial.refundGuaranteeMarks ?? 110));
    setRefundGuaranteeTotalMarks(String(initial.refundGuaranteeTotalMarks ?? 200));
    setRefundWindowHours(String(initial.refundWindowHours ?? 24));
    setRefundGuaranteeVisible(initial.refundGuaranteeVisible !== false);
    setUpiId(initial.upiId || "");
    setContactEmail(initial.contactEmail || DEFAULTS.contactEmail);
    setContactWhatsapp(initial.contactWhatsapp || "");
    setQrInstructions(initial.qrInstructions || DEFAULTS.qrInstructions);
  }

  function handleQrFileChange(event) {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    setQrError("");
    if (!file) return;
    const mimeOk = ALLOWED_QR_TYPES.has(String(file.type || "").toLowerCase());
    const extOk = ALLOWED_QR_EXTS.test(String(file.name || ""));
    if (!mimeOk && !extOk) {
      setQrError("Choose a PNG, JPEG, or WebP QR-code image.");
      return;
    }
    if (file.size > MAX_QR_BYTES) {
      setQrError("The QR-code image must be 5 MB or smaller.");
      return;
    }
    setQrFile(file);
  }

  const minimizedSummary = [
    questionsOnlyPaywallEnabled ? `Questions ₹${questionsOnlyAmount}` : "Questions Free",
    answersPaywallEnabled ? `With Answers ₹${questionsWithAnswersAmount}` : "Answers Free",
    `${freeQuestionsCount} free preview`,
    refundGuaranteeVisible
      ? `${refundGuaranteeMarks}+/${refundGuaranteeTotalMarks} refund guarantee`
      : "Refund guarantee hidden",
  ].join(" · ");

  return (
    <AdminSettingsCard
      tone="indigo"
      icon={SparkleIcon}
      compact
      defaultMinimized={false}
      title="Predicted Questions pricing & UPI QR"
      description="Separate paywall switches and amounts for Questions Only vs Questions and Answers, plus QR code checkout"
      minimizedDescription={minimizedSummary}
    >
      <div className="space-y-3 px-3 py-2.5 text-[12px] leading-snug">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="flex items-start gap-2 rounded-lg border border-indigo-100 bg-indigo-50/60 px-2.5 py-2">
            <input
              type="checkbox"
              checked={questionsOnlyPaywallEnabled}
              onChange={(event) => setQuestionsOnlyPaywallEnabled(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500/20"
              data-testid="toggle-predicted-questions-only-paywall"
            />
            <span className="min-w-0">
              <span className="block text-[12px] font-semibold text-slate-900">
                Apply amount to Questions Only
              </span>
              <span className="block text-[10px] text-slate-600">
                ON: First {freeQuestionsCount || 0} questions free, rest require ₹{questionsOnlyAmount || 0}. OFF: All 40 predicted questions are free.
              </span>
            </span>
          </label>

          <label className="flex items-start gap-2 rounded-lg border border-emerald-100 bg-emerald-50/60 px-2.5 py-2">
            <input
              type="checkbox"
              checked={answersPaywallEnabled}
              onChange={(event) => setAnswersPaywallEnabled(event.target.checked)}
              className="mt-0.5 h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500/20"
              data-testid="toggle-predicted-answers-paywall"
            />
            <span className="min-w-0">
              <span className="block text-[12px] font-semibold text-slate-900">
                Apply amount to Questions and Answers
              </span>
              <span className="block text-[10px] text-slate-600">
                ON: Questions and Answers tier requires ₹{questionsWithAnswersAmount || 0}. OFF: All answers are open to students.
              </span>
            </span>
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <AdminNumberField
            id="predicted-questions-only-amount"
            compact
            label="Questions Only (₹)"
            value={questionsOnlyAmount}
            onChange={(event) => setQuestionsOnlyAmount(event.target.value)}
          />
          <AdminNumberField
            id="predicted-questions-answers-amount"
            compact
            label="Questions and Answers (₹)"
            value={questionsWithAnswersAmount}
            onChange={(event) => setQuestionsWithAnswersAmount(event.target.value)}
          />
          <AdminNumberField
            id="predicted-free-count"
            compact
            label="Free preview Qs"
            value={freeQuestionsCount}
            onChange={(event) => setFreeQuestionsCount(event.target.value)}
          />
          <AdminNumberField
            id="predicted-validity-days"
            compact
            label="Validity (days)"
            value={validityDays}
            onChange={(event) => setValidityDays(event.target.value)}
          />
        </div>

        <div className="rounded-lg border border-emerald-200 bg-emerald-50/50 p-2.5 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="text-[11px] font-semibold text-emerald-900">
              100% Refund Guarantee (applies to both Questions Only &amp; Questions and Answers)
            </div>
            <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-semibold text-emerald-900">
              <input
                type="checkbox"
                checked={refundGuaranteeVisible}
                onChange={(event) => setRefundGuaranteeVisible(event.target.checked)}
                className="h-3.5 w-3.5 rounded border-emerald-300 text-emerald-600 focus:ring-emerald-500/20"
                data-testid="toggle-predicted-refund-guarantee-visible"
              />
              <span>{refundGuaranteeVisible ? "Shown to students" : "Hidden from students"}</span>
            </label>
          </div>
          {refundGuaranteeVisible ? (
            <>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                <AdminNumberField
                  id="predicted-refund-guarantee-marks"
                  compact
                  label="Guarantee Marks"
                  value={refundGuaranteeMarks}
                  onChange={(event) => setRefundGuaranteeMarks(event.target.value)}
                />
                <AdminNumberField
                  id="predicted-refund-total-marks"
                  compact
                  label="Out of Marks"
                  value={refundGuaranteeTotalMarks}
                  onChange={(event) => setRefundGuaranteeTotalMarks(event.target.value)}
                />
                <AdminNumberField
                  id="predicted-refund-window-hours"
                  compact
                  label="Refund Within (hrs)"
                  value={refundWindowHours}
                  onChange={(event) => setRefundWindowHours(event.target.value)}
                />
              </div>
              <p className="text-[10px] text-emerald-800">
                Shown to students: &ldquo;If you don&apos;t get {refundGuaranteeMarks || 110}+ marks out of {refundGuaranteeTotalMarks || 200}, your entire amount will be returned within {refundWindowHours || 24} hours — available for both Questions Only and Questions and Answers.&rdquo;
              </p>
            </>
          ) : (
            <p className="text-[10px] text-slate-600">
              Hidden on the Predicted Questions page and unlock modal. Turn this on anytime to show the refund guarantee to students.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] font-semibold text-slate-700">UPI ID (shown in QR tab)</span>
            <input
              type="text"
              value={upiId}
              onChange={(event) => setUpiId(event.target.value)}
              placeholder="e.g. smartscore@upi"
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] font-semibold text-slate-700">Contact Email</span>
            <input
              type="email"
              value={contactEmail}
              onChange={(event) => setContactEmail(event.target.value)}
              placeholder="ashwinidn1994@gmail.com"
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-0.5">
            <span className="text-[11px] font-semibold text-slate-700">Contact WhatsApp (optional)</span>
            <input
              type="text"
              value={contactWhatsapp}
              onChange={(event) => setContactWhatsapp(event.target.value)}
              placeholder="e.g. 9876543210 or +91 9876543210"
              className="rounded-md border border-slate-200 bg-white px-2 py-1 text-[12px] text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </label>
        </div>

        <label className="flex flex-col gap-0.5">
          <span className="text-[11px] font-semibold text-slate-700">QR payment instructions</span>
          <textarea
            rows={2}
            value={qrInstructions}
            onChange={(event) => setQrInstructions(event.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2 py-1.5 text-[12px] text-slate-900 focus:border-indigo-500 focus:outline-none"
          />
        </label>

        <div className="flex flex-wrap items-center justify-end gap-1.5 border-b border-slate-100 pb-2.5">
          {isDirty ? (
            <AppButton
              type="button"
              variant="secondary"
              size="xs"
              className="h-6 w-auto px-2.5 text-[10px]"
              onClick={handleReset}
              disabled={isSaving}
            >
              Reset
            </AppButton>
          ) : null}
          <AppButton
            type="button"
            size="xs"
            className="h-6 w-auto px-3 text-[10px]"
            onClick={() => onSave(nextSettings)}
            disabled={!isDirty || !numericOk || isSaving}
            data-testid="save-predicted-settings-btn"
          >
            {isSaving ? "Saving…" : "Save Predicted Questions Pricing"}
          </AppButton>
        </div>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
          <div className="flex min-h-28 w-28 shrink-0 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2">
            {previewUrl || settings?.qrImageUrl ? (
              <img
                src={previewUrl || settings.qrImageUrl}
                alt="Predicted Questions UPI QR code"
                className="max-h-24 max-w-24 object-contain"
              />
            ) : (
              <span className="text-center text-[10px] text-slate-500">
                No UPI QR uploaded
              </span>
            )}
          </div>
          <div className="flex min-w-0 flex-1 flex-col items-start gap-1.5">
            <p className="text-[11px] text-slate-600">
              Upload a UPI QR code image shown inside the Predicted Questions unlock modal.
              {settings?.usingFallbackDonationQr
                ? " Currently showing the Donations QR as a fallback until you upload a dedicated image."
                : ""}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <label className="cursor-pointer rounded-md border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-50">
                Choose QR image
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  className="sr-only"
                  onChange={handleQrFileChange}
                  disabled={isSavingQr}
                />
              </label>
              <AppButton
                type="button"
                size="xs"
                className="h-6 w-auto px-2.5 text-[10px]"
                onClick={async () => {
                  const ok = await onSaveQr({ file: qrFile });
                  if (ok) setQrFile(null);
                }}
                disabled={!qrFile || isSavingQr}
              >
                {isSavingQr ? "Uploading…" : "Upload QR"}
              </AppButton>
              {settings?.qrImagePath ? (
                <AppButton
                  type="button"
                  variant="secondary"
                  size="xs"
                  className="h-6 w-auto px-2.5 text-[10px]"
                  onClick={() => onSaveQr({ remove: true })}
                  disabled={isSavingQr}
                >
                  Remove custom QR
                </AppButton>
              ) : null}
            </div>
            {qrFile ? (
              <span className="max-w-full truncate text-[10px] text-slate-500">
                Selected: {qrFile.name}
              </span>
            ) : null}
            {qrError ? (
              <p className="text-[11px] text-red-600" role="alert">
                {qrError}
              </p>
            ) : null}
          </div>
        </div>
      </div>
    </AdminSettingsCard>
  );
}
