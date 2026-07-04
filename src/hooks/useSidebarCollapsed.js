import { useEffect, useState } from "react";

const STORAGE_KEY = "smart-score-sidebar-collapsed";

function readCollapsed() {
  try {
    return localStorage.getItem(STORAGE_KEY) === "true";
  } catch {
    return false;
  }
}

export default function useSidebarCollapsed() {
  const [collapsed, setCollapsed] = useState(readCollapsed);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, String(collapsed));
    } catch {
      // ignore storage errors (private mode, etc.)
    }
  }, [collapsed]);

  function toggleCollapsed() {
    setCollapsed((value) => !value);
  }

  return { collapsed, toggleCollapsed };
}
