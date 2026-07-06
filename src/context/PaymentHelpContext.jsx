import { createContext, useCallback, useContext, useMemo, useState } from "react";
import PaymentQueryPanel from "../components/core/PaymentQueryPanel";

export const PaymentHelpContext = createContext(null);

export function usePaymentHelp() {
  const context = useContext(PaymentHelpContext);
  if (!context) {
    throw new Error("usePaymentHelp must be used within PaymentHelpProvider");
  }
  return context;
}

export function PaymentHelpProvider({ children }) {
  const [isOpen, setIsOpen] = useState(false);
  const [prefill, setPrefill] = useState(null);

  const openPaymentHelp = useCallback((nextPrefill = null) => {
    setPrefill(nextPrefill);
    setIsOpen(true);
  }, []);

  const closePaymentHelp = useCallback(() => {
    setIsOpen(false);
    setPrefill(null);
  }, []);

  const value = useMemo(
    () => ({ openPaymentHelp, closePaymentHelp }),
    [openPaymentHelp, closePaymentHelp],
  );

  return (
    <PaymentHelpContext.Provider value={value}>
      {children}
      {isOpen && <PaymentQueryPanel prefill={prefill} onClose={closePaymentHelp} />}
    </PaymentHelpContext.Provider>
  );
}
