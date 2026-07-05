import { useEffect, useRef, useState } from "react";
import {
  SCROLL_SPY_LOCK_MS,
  getScrollParent,
  resolveActiveSection,
  scrollChipIntoView,
  scrollToReportSection,
} from "../utils/reportSectionNav";

export default function useReportSectionNav({ containerRef, sections }) {
  const sectionNavRef = useRef(null);
  const scrollRootRef = useRef(null);
  const chipRefs = useRef({});
  const scrollLockRef = useRef(false);
  const [activeSection, setActiveSection] = useState(() => sections[0]?.id ?? "");

  useEffect(() => {
    setActiveSection((current) => {
      const stillValid = sections.some((section) => section.id === current);
      return stillValid ? current : sections[0]?.id ?? "";
    });
  }, [sections]);

  useEffect(() => {
    scrollRootRef.current = getScrollParent(containerRef.current);
    const root = scrollRootRef.current;
    if (!root || sections.length === 0) return undefined;

    let rafId = 0;

    const syncActiveSection = () => {
      if (scrollLockRef.current) return;

      const nextActive = resolveActiveSection(root, sectionNavRef.current, sections);

      setActiveSection((current) => (current === nextActive ? current : nextActive));
    };

    const onScroll = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(syncActiveSection);
    };

    root.addEventListener("scroll", onScroll, { passive: true });
    syncActiveSection();

    return () => {
      root.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(rafId);
    };
  }, [containerRef, sections]);

  function handleChipClick(sectionId) {
    const scrollRoot = getScrollParent(containerRef.current) ?? scrollRootRef.current;
    scrollRootRef.current = scrollRoot;

    setActiveSection(sectionId);
    scrollLockRef.current = true;
    scrollToReportSection(scrollRoot, sectionId, sectionNavRef.current);
    scrollChipIntoView(sectionNavRef.current, chipRefs.current[sectionId]);
    window.setTimeout(() => {
      scrollLockRef.current = false;
    }, SCROLL_SPY_LOCK_MS);
  }

  return {
    sectionNavRef,
    chipRefs,
    activeSection,
    handleChipClick,
  };
}
