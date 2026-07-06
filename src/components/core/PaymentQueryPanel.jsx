import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import AppButton from "./AppButton";
import Loader from "./Loader";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { useSubmitPaymentQueryMutation } from "../../store/contentApi";
import { PAYMENT_QUERY_CATEGORIES_UI } from "../../store/contentApi/endpoints/paymentQueries";
import {
  PAYMENT_QUERY_ATTACHMENT_MAX_BYTES,
  validatePaymentQueryAttachment,
} from "../../utils/paymentQueryAttachment";
import { FORM_INPUT } from "../../styles/ui";
import "../../styles/core/FeedbackWidget.scss";

const DETAILS_PLACEHOLDER = "Please describe what went wrong with this payment.";

function formatFileSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function ReceiptIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...props}>
      <path d="M6 2h12v20l-3-2-3 2-3-2-3 2V2z" />
      <path d="M9 7h6M9 11h6M9 15h4" />
    </svg>
  );
}

function FieldError({ id, message }) {
  if (!message) return null;
  return (
    <p id={id} className="feedback-widget__field-error" role="alert">
      {message}
    </p>
  );
}

export default function PaymentQueryPanel({ prefill = null, onClose }) {
  const { user } = useAuth();
  const { showToast } = useToast();
  const [submitPaymentQuery, { isLoading: submitting }] = useSubmitPaymentQueryMutation();
  const fileInputRef = useRef(null);

  const paymentOnFile = Boolean(prefill?.paymentOnFile);
  const orderReferenceLocked = Boolean(prefill?.orderReference?.trim());

  const [category, setCategory] = useState(prefill?.category ?? "dispute");
  const [message, setMessage] = useState("");
  const [orderReference, setOrderReference] = useState(prefill?.orderReference ?? "");
  const [attachment, setAttachment] = useState(null);
  const [fieldErrors, setFieldErrors] = useState({});

  useEffect(() => {
    setCategory(prefill?.category ?? "dispute");
    setMessage("");
    setOrderReference(prefill?.orderReference ?? "");
    setAttachment(null);
    setFieldErrors({});
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [prefill]);

  function clearFieldError(key) {
    setFieldErrors((prev) => {
      if (!prev[key]) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
  }

  function handleAttachmentChange(event) {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      setAttachment(null);
      return;
    }

    const validationError = validatePaymentQueryAttachment(file);
    if (validationError) {
      setFieldErrors((prev) => ({ ...prev, attachment: validationError }));
      setAttachment(null);
      event.target.value = "";
      return;
    }

    clearFieldError("attachment");
    setAttachment(file);
  }

  function clearAttachment() {
    setAttachment(null);
    clearFieldError("attachment");
    if (fileInputRef.current) fileInputRef.current.value = "";
  }

  function validateForm() {
    const errors = {};
    const trimmed = message.trim();

    if (!category) {
      errors.category = "Please choose an issue type.";
    }
    if (trimmed.length < 10) {
      errors.message = "Please write at least 10 characters.";
    }

    return errors;
  }

  async function handleSubmit(event) {
    event.preventDefault();
    setFieldErrors({});

    const trimmed = message.trim();
    const errors = validateForm();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    try {
      await submitPaymentQuery({
        userId: user.id,
        category,
        message: trimmed,
        orderReference,
        attachmentFile: paymentOnFile ? null : attachment,
        linkedPaymentId: paymentOnFile ? prefill?.linkedPaymentId ?? null : null,
        linkedPaymentKind: paymentOnFile ? prefill?.linkedPaymentKind ?? null : null,
      }).unwrap();
      setMessage("");
      setOrderReference("");
      clearAttachment();
      showToast("Thanks — we received your payment query. Our team will review it soon.");
      onClose();
    } catch (err) {
      setFieldErrors({ submit: err?.message ?? "Could not send your query." });
    }
  }

  function handleClose() {
    if (submitting) return;
    onClose();
  }

  return createPortal(
    <>
      <button
        type="button"
        className="feedback-widget__backdrop"
        aria-label="Close payment help panel"
        onClick={handleClose}
      />
      <aside
        id="payment-query-widget-panel"
        className="feedback-widget__panel"
        aria-label="Payment help"
      >
        <header className="feedback-widget__panel-head">
          <div>
            <h2 className="feedback-widget__panel-title">Payment help</h2>
            <p className="feedback-widget__panel-lead">
              Report a payment dispute, missing access after payment, wrong charges, or refund
              requests. We review every query.
            </p>
          </div>
          <button
            type="button"
            className="feedback-widget__panel-close"
            aria-label="Close"
            onClick={handleClose}
            disabled={submitting}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M18 6L6 18M6 6l12 12" />
            </svg>
          </button>
        </header>

        <div className={`feedback-widget__panel-body${submitting ? " feedback-widget__panel-body--busy" : ""}`}>
          {submitting && (
            <div className="feedback-widget__panel-overlay" role="status" aria-live="polite">
              <Loader size="md" label="Sending your query…" />
            </div>
          )}

          <form onSubmit={handleSubmit} className="feedback-widget__panel-scroll">
            <section className="feedback-widget__form-section" aria-labelledby="payment-query-type-title">
              <h3 id="payment-query-type-title" className="feedback-widget__section-title">
                What went wrong?
              </h3>
              <p className="feedback-widget__section-lead">
                Choose the option that best describes your payment issue.
              </p>

              <div
                className="feedback-widget__categories"
                role="group"
                aria-label="Payment issue type"
                aria-describedby={fieldErrors.category ? "payment-query-category-error" : undefined}
              >
                {PAYMENT_QUERY_CATEGORIES_UI.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`feedback-widget__category${
                      category === item.id ? " feedback-widget__category--active" : ""
                    }`}
                    onClick={() => {
                      setCategory(item.id);
                      clearFieldError("category");
                    }}
                    aria-pressed={category === item.id}
                    disabled={submitting}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
              <FieldError id="payment-query-category-error" message={fieldErrors.category} />

              <div className="feedback-widget__field">
                <p className="feedback-widget__section-title feedback-widget__field-heading">
                  Order or payment ID
                  {!orderReferenceLocked && <span className="feedback-widget__field-optional"> (optional)</span>}
                </p>
                <input
                  type="text"
                  value={orderReference}
                  onChange={(e) => setOrderReference(e.target.value)}
                  placeholder="Razorpay order ID, receipt number, etc."
                  className={`${FORM_INPUT} w-full${orderReferenceLocked ? " feedback-widget__input--readonly" : ""}`}
                  maxLength={120}
                  readOnly={orderReferenceLocked}
                  disabled={submitting || orderReferenceLocked}
                />
              </div>

              <div className="feedback-widget__field">
                <p className="feedback-widget__section-title feedback-widget__field-heading">
                  Details <span className="feedback-widget__field-required">*</span>
                </p>
                <textarea
                  value={message}
                  onChange={(e) => {
                    setMessage(e.target.value);
                    clearFieldError("message");
                  }}
                  placeholder={DETAILS_PLACEHOLDER}
                  className={`${FORM_INPUT} feedback-widget__textarea w-full${
                    fieldErrors.message ? " feedback-widget__input--invalid" : ""
                  }`}
                  aria-invalid={Boolean(fieldErrors.message)}
                  aria-describedby={fieldErrors.message ? "payment-query-message-error" : undefined}
                  disabled={submitting}
                />
                <FieldError id="payment-query-message-error" message={fieldErrors.message} />
              </div>

              <div className="feedback-widget__field">
                <p className="feedback-widget__section-title feedback-widget__field-heading">
                  Receipt or screenshot
                  {!paymentOnFile && <span className="feedback-widget__field-optional"> (optional)</span>}
                </p>

                {paymentOnFile ? (
                  <div className="feedback-widget__payment-on-file" role="status">
                    <ReceiptIcon className="feedback-widget__payment-on-file-icon" />
                    <div>
                      <p className="feedback-widget__payment-on-file-title">We already have this receipt</p>
                      <p className="feedback-widget__payment-on-file-detail">{prefill.paymentSummary}</p>
                      <p className="feedback-widget__payment-on-file-note">
                        Your completed payment is linked to this dispute — no need to upload again.
                      </p>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="feedback-widget__section-lead feedback-widget__attachment-hint">
                      PDF or image, up to {formatFileSize(PAYMENT_QUERY_ATTACHMENT_MAX_BYTES)}.
                    </p>
                    <input
                      ref={fileInputRef}
                      id="payment-query-attachment"
                      type="file"
                      accept="application/pdf,image/jpeg,image/png,image/webp,image/gif"
                      className="feedback-widget__attachment-input"
                      onChange={handleAttachmentChange}
                      disabled={submitting}
                      aria-describedby={fieldErrors.attachment ? "payment-query-attachment-error" : undefined}
                    />
                    <div className="feedback-widget__attachment-picker">
                      <AppButton
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => fileInputRef.current?.click()}
                        disabled={submitting}
                      >
                        Choose file
                      </AppButton>
                      <span className="feedback-widget__section-lead feedback-widget__attachment-placeholder">
                        {attachment ? attachment.name : "No file selected"}
                      </span>
                    </div>
                    <FieldError id="payment-query-attachment-error" message={fieldErrors.attachment} />
                    {attachment && (
                      <div className="feedback-widget__attachment-file">
                        <span className="feedback-widget__attachment-name">{attachment.name}</span>
                        <span className="feedback-widget__attachment-size">{formatFileSize(attachment.size)}</span>
                        <button
                          type="button"
                          className="feedback-widget__attachment-remove"
                          onClick={clearAttachment}
                          disabled={submitting}
                        >
                          Remove
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            </section>
          </form>

          <footer className="feedback-widget__panel-footer">
            <FieldError id="payment-query-submit-error" message={fieldErrors.submit} />
            <AppButton type="button" fullWidth disabled={submitting} onClick={handleSubmit}>
              {submitting ? "Sending…" : "Submit payment query"}
            </AppButton>
          </footer>
        </div>
      </aside>
    </>,
    document.body,
  );
}
