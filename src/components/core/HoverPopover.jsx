import { useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const VIEWPORT_PAD = 8;
const GAP = 6;
const DEFAULT_POPOVER_WIDTH = 320;

// Lightweight hover/focus-triggered popover for revealing secondary detail
// (full text, technical detail, etc.) without taking up permanent space in
// a compact table row. Positions itself in a portal with `fixed`
// coordinates (like MultiSelectFilter's dropdown) so it isn't clipped by a
// scrollable/overflow-hidden table wrapper.
export default function HoverPopover({ content, children, className = "", width = DEFAULT_POPOVER_WIDTH }) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState(null);
  const anchorRef = useRef(null);
  const closeTimer = useRef(null);
  const popoverWidth = Number(width) > 0 ? Number(width) : DEFAULT_POPOVER_WIDTH;

  function show() {
    if (closeTimer.current) {
      clearTimeout(closeTimer.current);
      closeTimer.current = null;
    }
    setOpen(true);
  }

  function hide() {
    closeTimer.current = setTimeout(() => setOpen(false), 100);
  }

  useLayoutEffect(() => {
    if (!open) return undefined;

    function updatePosition() {
      const rect = anchorRef.current?.getBoundingClientRect();
      if (!rect) return;

      let left = rect.left + rect.width / 2 - popoverWidth / 2;
      left = Math.min(left, window.innerWidth - popoverWidth - VIEWPORT_PAD);
      left = Math.max(VIEWPORT_PAD, left);

      const spaceBelow = window.innerHeight - rect.bottom;
      const flip = spaceBelow < 120 && rect.top > spaceBelow;

      setPosition({
        left,
        top: flip ? undefined : rect.bottom + GAP,
        bottom: flip ? window.innerHeight - rect.top + GAP : undefined,
      });
    }

    updatePosition();
    window.addEventListener("scroll", updatePosition, true);
    window.addEventListener("resize", updatePosition);
    return () => {
      window.removeEventListener("scroll", updatePosition, true);
      window.removeEventListener("resize", updatePosition);
    };
  }, [open, popoverWidth]);

  return (
    <span
      ref={anchorRef}
      className={`inline-block ${className}`}
      onMouseEnter={show}
      onMouseLeave={hide}
      onFocus={show}
      onBlur={hide}
    >
      {children}
      {open &&
        position &&
        createPortal(
          <div
            role="tooltip"
            onMouseEnter={show}
            onMouseLeave={hide}
            style={{
              position: "fixed",
              top: position.top,
              bottom: position.bottom,
              left: position.left,
              width: popoverWidth,
            }}
            className={`z-[70] max-h-72 overflow-y-auto whitespace-pre-wrap break-words rounded-xl border border-slate-200 bg-white text-xs leading-relaxed text-slate-600 shadow-lg${
              popoverWidth <= 180 ? " px-2.5 py-1.5" : " p-3"
            }`}
          >
            {content}
          </div>,
          document.body,
        )}
    </span>
  );
}
