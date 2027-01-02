import { useMemo, useState } from "react";
import AppButton from "../core/AppButton";
import {
  useGetPredictedQuestionsSettingsQuery,
  useGetSearchCreditPacksQuery,
  useSubmitCreditUpiRequestMutation,
} from "../../store/contentApi";
import { formatCurrency } from "../../utils/currency";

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
      setUpiReference("");
      setNote("");
      onSubmitted?.(result);
    } catch (err) {
      setError(err?.data?.message || err?.message || "Could not submit your UPI reference. Please try again.");
    }
  }

  if (submitted) {
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900" role="status">
        <p className="font-bold">UPI request received</p>
        <p className="mt-1 leading-relaxed">
          We&apos;ll verify your payment of {formatCurrency(submitted.amount, "INR")} and add{" "}
          {submitted.credits} credit{submitted.credits === 1 ? "" : "s"} to your account shortly. Your request ID is{" "}
          <span className="font-mono text-xs">{String(submitted.id).slice(0, 8)}</span>.
        </p>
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
              added after we verify the payment, usually within a few hours.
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
