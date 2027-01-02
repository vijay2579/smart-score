import { useMemo, useState } from "react";
import AppButton from "../core/AppButton";
import {
  useGetPredictedQuestionsSettingsQuery,
  useGetSearchCreditPacksQuery,
  useSubmitCreditUpiRequestMutation,
} from "../../store/contentApi";
import { formatCurrency } from "../../utils/currency";
import { normalizeWhatsappNumber } from "../../utils/whatsapp";

const MAX_CREDITS = 5;

/**
 * Buy syllabus-search / predicted-questions credits via UPI QR.
 * Students pick a pack (1–5 credits), scan the QR, then submit their UPI UTR.
 * An admin verifies the UTR and adds the credits manually (Admin → Credit payments).
 */
export default function CreditPacksUpiBuyer({ defaultCredits = 1, onSubmitted }) {
  const { data: allPacks = [], isLoading: packsLoading } = useGetSearchCreditPacksQuery();
  const { data: settings } = useGetPredictedQuestionsSettingsQuery();
  const [submitRequest, { isLoading: isSubmitting }] = useSubmitCreditUpiRequestMutation();

  const packs = useMemo(
    () => [...allPacks]
      .filter((pack) => Number(pack.credits) >= 1 && Number(pack.credits) <= MAX_CREDITS)
      .sort((a, b) => Number(a.credits) - Number(b.credits)),
    [allPacks],
  );
  const [selectedId, setSelectedId] = useState(null);
  const selected = packs.find((pack) => pack.id === selectedId)
    ?? packs.find((pack) => Number(pack.credits) === defaultCredits)
    ?? packs[0]
    ?? null;
  const [upiReference, setUpiReference] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(null);
  const [submittedUtr, setSubmittedUtr] = useState("");

  // NOTE: this component renders inside the Predict by Syllabus page's
  // <form>, and browsers ignore nested forms — a submit-type button in a
  // nested <form> never fires its onSubmit. Use a plain <div> and call
  // this from the button's onClick instead so submissions always work.
  async function handleSubmit(event) {
    event?.preventDefault();
    setError("");
    if (!selected) {
      setError("Choose a credit pack first.");
      return;
    }
    try {
      const result = await submitRequest({
        packId: selected.id,
        upiReference,
        studentNote: note,
      }).unwrap();
      setSubmitted(result);
      setSubmittedUtr(upiReference.trim());
      setUpiReference("");
      setNote("");
      onSubmitted?.(result);
    } catch (err) {
      setError(err?.data?.message || err?.message || "Could not submit your UPI reference. Please try again.");
    }
  }

  if (submitted) {
    const whatsappDigits = normalizeWhatsappNumber(settings?.contactWhatsapp);
    const whatsappMessage = [
      `Hi Smart Score team, I paid ${formatCurrency(submitted.amount, "INR")} via UPI QR for ${submitted.credits} credit${submitted.credits === 1 ? "" : "s"}.`,
      submittedUtr ? `UPI UTR / Transaction ID: ${submittedUtr}` : null,
      `Request ID: ${String(submitted.id).slice(0, 8)}`,
      "Please add the credits to my account.",
    ]
      .filter(Boolean)
      .join("\n");
    const whatsappHref = whatsappDigits
      ? `https://wa.me/${whatsappDigits}?text=${encodeURIComponent(whatsappMessage)}`
      : null;
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
        <p className="font-bold">UPI request received</p>
        <p className="mt-1 leading-relaxed">
          Thank you! We&apos;ll verify your payment of {formatCurrency(submitted.amount, "INR")} and add{" "}
          {submitted.credits} credit{submitted.credits === 1 ? "" : "s"} to your account{" "}
          <strong>within half an hour</strong>. Your request ID is{" "}
          <span className="font-mono text-xs">{String(submitted.id).slice(0, 8)}</span>.
        </p>
        {whatsappHref ? (
          <a
            href={whatsappHref}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#25D366] px-4 py-2.5 text-sm font-bold text-white shadow-sm transition hover:brightness-95 sm:w-auto"
            data-testid="credit-upi-whatsapp"
          >
            <svg viewBox="0 0 24 24" className="h-4 w-4" fill="currentColor" aria-hidden="true">
              <path d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" />
            </svg>
            Send UTR on WhatsApp for faster activation
          </a>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-4" data-testid="credit-packs-upi-buyer">
      <div>
        <p className="mb-2 text-sm font-bold text-slate-900">Choose a credit pack</p>
        {packsLoading ? (
          <p className="text-sm text-slate-500">Loading packs…</p>
        ) : packs.length === 0 ? (
          <p className="text-sm text-slate-500">No credit packs are available right now.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
            {packs.map((pack) => {
              const active = selected?.id === pack.id;
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => setSelectedId(pack.id)}
                  aria-pressed={active}
                  className={`rounded-xl border px-3 py-3 text-center transition ${
                    active
                      ? "border-indigo-600 bg-indigo-50 ring-2 ring-indigo-200"
                      : "border-slate-200 bg-white hover:border-indigo-300"
                  }`}
                  data-testid={`credit-pack-${pack.credits}`}
                >
                  <span className="block text-base font-extrabold text-slate-900">
                    {pack.credits} credit{Number(pack.credits) === 1 ? "" : "s"}
                  </span>
                  <span className="block text-sm font-semibold text-indigo-700">
                    {formatCurrency(pack.amount, pack.currency || "INR")}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selected ? (
        <>
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-4">
            <p className="text-sm font-bold text-indigo-950">
              Pay {formatCurrency(selected.amount, selected.currency || "INR")} for {selected.credits} credit
              {Number(selected.credits) === 1 ? "" : "s"} via UPI
            </p>
            {settings?.qrImageUrl ? (
              <img
                src={settings.qrImageUrl}
                alt="UPI QR code for credit pack payment"
                className="mx-auto mt-3 w-full max-w-[260px] rounded-xl bg-white p-2 shadow-sm"
              />
            ) : null}
            {settings?.upiId ? (
              <p className="mt-3 text-center text-xs text-indigo-900">
                UPI ID: <code className="rounded bg-white px-1.5 py-0.5">{settings.upiId}</code>
              </p>
            ) : null}
            <p className="mt-2 text-center text-xs leading-relaxed text-indigo-800">
              Scan with any UPI app (GPay, PhonePe, Paytm), pay, then enter the UTR / transaction ID below. Credits are
              added after we verify the payment, usually within half an hour.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block text-sm">
              <span className="font-semibold text-slate-800">UPI UTR / Transaction ID</span>
              <input
                value={upiReference}
                onChange={(event) => setUpiReference(event.target.value.slice(0, 64))}
                placeholder="e.g. 123456789012"
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                data-testid="credit-upi-reference"
              />
            </label>
            <label className="block text-sm">
              <span className="font-semibold text-slate-800">Note (optional)</span>
              <input
                value={note}
                onChange={(event) => setNote(event.target.value.slice(0, 200))}
                placeholder="Phone number used to pay, etc."
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </label>
          </div>
          {error ? <p className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800" role="alert">{error}</p> : null}
          <AppButton type="button" fullWidth disabled={isSubmitting} onClick={handleSubmit} data-testid="credit-upi-submit">
            {isSubmitting ? "Submitting…" : `I have paid · Add ${selected.credits} credit${Number(selected.credits) === 1 ? "" : "s"}`}
          </AppButton>
        </>
      ) : null}
    </div>
  );
}
