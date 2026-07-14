import { useState } from "react";
import LegalDocumentModal from "./LegalDocumentModal";
import { PRIVACY_POLICY, REFUND_POLICY, TERMS_OF_SERVICE } from "../../data/legalContent";

const DOCS = {
  privacy: PRIVACY_POLICY,
  terms: TERMS_OF_SERVICE,
  refund: REFUND_POLICY,
};

// Drop-in replacement for a <Link to={ROUTES.terms}>-style anchor:
// opens the document in a popup instead of navigating away. Used
// anywhere a legal link sits inside another modal (checkout) or a
// flow we don't want to interrupt (sign-in), so styling comes from
// the caller's own "a" selectors targeting .legal-link-btn.
export default function LegalLinkButton({ doc, className = "legal-link-btn", children }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>
        {children}
      </button>
      {open && <LegalDocumentModal content={DOCS[doc]} onClose={() => setOpen(false)} />}
    </>
  );
}
