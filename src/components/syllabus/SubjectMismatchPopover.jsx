import { useLayoutEffect, useState } from "react";
import { createPortal } from "react-dom";
import "../../styles/component/SubjectMismatchPopover.scss";

function CloseIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...props}
    >
      <path d="M18 6L6 18M6 6l12 12" />
    </svg>
  );
}

export default function SubjectMismatchPopover({ anchorRef, message, onDismiss }) {
  const [position, setPosition] = useState(null);

  useLayoutEffect(() => {
    const anchor = anchorRef?.current;
    if (!anchor) return undefined;

    function updatePosition() {
      const rect = anchor.getBoundingClientRect();
      setPosition({
        top: rect.bottom + 8,
        left: rect.left,
        width: Math.min(rect.width, 420),
      });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [anchorRef, message]);

  if (!message || !position) return null;

  return createPortal(
    <div
      className="subject-mismatch-popover"
      style={{
        top: position.top,
        left: position.left,
        width: position.width,
      }}
      role="alertdialog"
      aria-labelledby="subject-mismatch-popover-title"
      aria-describedby="subject-mismatch-popover-body"
    >
      <div className="subject-mismatch-popover__header">
        <p id="subject-mismatch-popover-title" className="subject-mismatch-popover__title">
          Wrong subject selected
        </p>
        <button
          type="button"
          className="subject-mismatch-popover__close"
          onClick={onDismiss}
          aria-label="Dismiss warning"
        >
          <CloseIcon className="h-4 w-4" />
        </button>
      </div>
      <p id="subject-mismatch-popover-body" className="subject-mismatch-popover__body">
        {message}
      </p>
      <button type="button" className="subject-mismatch-popover__action" onClick={onDismiss}>
        Got it
      </button>
    </div>,
    document.body,
  );
}
