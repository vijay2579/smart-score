import { createContext, useContext, useMemo } from "react";
import { PAYWALL_DEFAULTS } from "../config/paywallDefaults";
import { useAuth } from "./AuthContext";
import { useGetPaywallSettingsQuery } from "../store/contentApi";

const PaywallSettingsContext = createContext(null);

export function usePaywallSettings() {
  const context = useContext(PaywallSettingsContext);
  if (!context) {
    throw new Error("usePaywallSettings must be used within PaywallSettingsProvider");
  }
  return context;
}

export function PaywallSettingsProvider({ children }) {
  const { session } = useAuth();
  const { data, isLoading, isFetching } = useGetPaywallSettingsQuery(undefined, {
    skip: !session,
  });

  const value = useMemo(
    () => ({
      ...PAYWALL_DEFAULTS,
      ...data,
      isLoading: Boolean(session) && (isLoading || isFetching) && !data,
    }),
    [session, data, isLoading, isFetching],
  );

  return (
    <PaywallSettingsContext.Provider value={value}>{children}</PaywallSettingsContext.Provider>
  );
}
