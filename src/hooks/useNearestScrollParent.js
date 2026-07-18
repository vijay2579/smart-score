import { useLayoutEffect, useState } from "react";

function isScrollContainer(element) {
  const { overflowY } = window.getComputedStyle(element);
  return overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
}

// AppLayout scrolls inside `main > div.overflow-y-auto`, not the window.
// Virtuoso needs that element as `customScrollParent` — `useWindowScroll`
// only watches the document and never loads rows beyond the first viewport.
export default function useNearestScrollParent(containerRef) {
  const [scrollParent, setScrollParent] = useState(null);

  useLayoutEffect(() => {
    const start = containerRef.current;
    if (!start) {
      setScrollParent(null);
      return;
    }

    let element = start.parentElement;
    while (element) {
      if (isScrollContainer(element)) {
        setScrollParent(element);
        return;
      }
      element = element.parentElement;
    }

    setScrollParent(null);
  });

  return scrollParent;
}
