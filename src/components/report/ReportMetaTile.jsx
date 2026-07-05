import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { normalizeHintBullets } from "../../utils/studyAnswerGuide";

const POPUP_WIDTH = 432;
const POPUP_GAP = 8;
const POPUP_MIN_SPACE = 96;

function buildHintContent(hint) {
  const lines = normalizeHintBullets(hint);
  if (lines.length === 0) return null;

  return (
    <ul className="qs-report__meta-tile-hint-list">
      {lines.map((line, index) => (
        <li key={`${index}-${line}`}>{line}</li>
      ))}
    </ul>
  );
}

export default function ReportMetaTile({ label, hint, className = "", as: Tag = "span" }) {
  const tileClass = `qs-report__meta-tile${hint ? " qs-report__meta-tile--hint" : ""}${className ? ` ${className}` : ""}`;
  const triggerRef = useRef(null);
  const closeTimeoutRef = useRef(null);
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);

  useEffect(
    () => () => {
      if (closeTimeoutRef.current) clearTimeout(closeTimeoutRef.current);
    },
    [],
  );

  useEffect(() => {
    if (!open) return undefined;

    const onViewportChange = () => setOpen(false);
    window.addEventListener("scroll", onViewportChange, true);
    window.addEventListener("resize", onViewportChange);

    return () => {
      window.removeEventListener("scroll", onViewportChange, true);
      window.removeEventListener("resize", onViewportChange);
    };
  }, [open]);

  if (!hint) {
    return <Tag className={tileClass}>{label}</Tag>;
  }

  function updatePosition() {
    const trigger = triggerRef.current;
    if (!trigger) return;

    const rect = trigger.getBoundingClientRect();
    const spaceAbove = rect.top;
    const spaceBelow = window.innerHeight - rect.bottom;
    const placeBelow = spaceAbove < POPUP_MIN_SPACE && spaceBelow >= spaceAbove;
    const left = Math.max(16, Math.min(rect.left, window.innerWidth - POPUP_WIDTH - 16));

    setPosition({
      top: placeBelow ? rect.bottom + POPUP_GAP : rect.top - POPUP_GAP,
      left,
      placement: placeBelow ? "below" : "above",
    });
  }

  function openPopup() {
    if (closeTimeoutRef.current) {
      clearTimeout(closeTimeoutRef.current);
      closeTimeoutRef.current = null;
    }
    updatePosition();
    setOpen(true);
  }

  function scheduleClose() {
    closeTimeoutRef.current = setTimeout(() => setOpen(false), 150);
  }

  const hintContent = buildHintContent(hint);

  return (
    <Tag
      ref={triggerRef}
      className={tileClass}
      tabIndex={0}
      onMouseEnter={openPopup}
      onMouseLeave={scheduleClose}
      onFocus={openPopup}
      onBlur={scheduleClose}
    >
      {label}
      {open &&
        position &&
        createPortal(
          <div
            className={`qs-report__meta-tile-popup qs-report__meta-tile-popup--fixed qs-report__meta-tile-popup--${position.placement}`}
            style={{ top: position.top, left: position.left }}
            role="tooltip"
            onMouseEnter={openPopup}
            onMouseLeave={scheduleClose}
          >
            {hintContent}
          </div>,
          document.body,
        )}
    </Tag>
  );
}
