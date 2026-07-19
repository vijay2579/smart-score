/** Human-readable subject title — full name when we have it, else the code. */
export function subjectDisplayName(subject) {
  return subject?.full_name?.trim() || subject?.canonical_name?.trim() || "Subject";
}

/** Primary line is the student-facing name; secondary is the internal code when it differs. */
export function subjectDisplayLines(subject) {
  const code = subject?.canonical_name?.trim() || null;
  const name = subject?.full_name?.trim() || null;

  if (code && name && name !== code) {
    return { primary: name, secondary: code };
  }

  return { primary: name ?? code ?? "Subject", secondary: null };
}

export function subjectPaymentLabel(subject) {
  const { primary, secondary } = subjectDisplayLines(subject);
  return secondary ? `${primary} (${secondary})` : primary;
}

export function subjectInvoiceLines(subject, validityDays = 180) {
  const { primary, secondary } = subjectDisplayLines(subject);
  const access = `${validityDays} days access`;
  return {
    description: primary,
    descriptionSub: secondary ? `${secondary} — ${access}` : access,
  };
}
