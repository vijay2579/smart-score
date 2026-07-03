import { createContext, useContext } from "react";

export const PaperArchiveContext = createContext(null);

export function usePaperArchive() {
  const context = useContext(PaperArchiveContext);
  if (!context) {
    throw new Error("usePaperArchive must be used within PaperArchiveProvider");
  }
  return context;
}
