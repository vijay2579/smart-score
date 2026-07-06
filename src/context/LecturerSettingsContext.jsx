import { createContext, useContext, useMemo } from "react";
import { LECTURER_DEFAULTS } from "../config/lecturerDefaults";
import { useAuth } from "./AuthContext";
import { useGetLecturerSettingsQuery } from "../store/contentApi";

const LecturerSettingsContext = createContext(null);

export function useLecturerSettings() {
  const context = useContext(LecturerSettingsContext);
  if (!context) {
    throw new Error("useLecturerSettings must be used within LecturerSettingsProvider");
  }
  return context;
}

export function LecturerSettingsProvider({ children }) {
  const { session } = useAuth();
  const { data, isLoading, isFetching, isError } = useGetLecturerSettingsQuery(undefined, {
    skip: !session,
  });

  const value = useMemo(
    () => ({
      ...LECTURER_DEFAULTS,
      ...(isError ? {} : data),
      isLoading: Boolean(session) && (isLoading || isFetching) && !data && !isError,
    }),
    [session, data, isLoading, isFetching, isError],
  );

  return (
    <LecturerSettingsContext.Provider value={value}>{children}</LecturerSettingsContext.Provider>
  );
}
