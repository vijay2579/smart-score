import { createContext, useContext, useMemo } from "react";
import { PAYWALL_DEFAULTS } from "../config/paywallDefaults";
import { useAuth } from "./AuthContext";
import { useGetPaywallSettingsQuery, useGetPublicPaywallSettingsQuery } from "../store/contentApi";

const PaywallSettingsContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components -- Context hooks share their provider module throughout this app.
export function usePaywallSettings() {
  const context = useContext(PaywallSettingsContext);
  if (!context) {
    throw new Error("usePaywallSettings must be used within PaywallSettingsProvider");
  }
  return context;
}

export function PaywallSettingsProvider({ children }) {
  const { session } = useAuth();
  const accountQuery = useGetPaywallSettingsQuery(undefined, {
    skip: !session,
  });
  const publicQuery = useGetPublicPaywallSettingsQuery(undefined, { skip: Boolean(session) });
  const { data, isLoading, isFetching } = session ? accountQuery : publicQuery;

  const value = useMemo(
    () => ({
      ...PAYWALL_DEFAULTS,
      ...data,
      isLoading: (isLoading || isFetching) && !data,
    }),
    [data, isLoading, isFetching],
  );

  return (
    <PaywallSettingsContext.Provider value={value}>{children}</PaywallSettingsContext.Provider>
  );
}
