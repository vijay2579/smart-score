import { createContext, useCallback, useContext, useMemo, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "./AuthContext";
import { ROUTES } from "../routes/paths";
import SubjectUpgradeModal from "../components/core/SubjectUpgradeModal";

const UpgradeModalContext = createContext(null);

// eslint-disable-next-line react-refresh/only-export-components
export function useUpgradeModal() {
  const context = useContext(UpgradeModalContext);
  if (!context) {
    throw new Error("useUpgradeModal must be used within UpgradeModalProvider");
  }
  return context;
}

// Mounted once at the app root so every "Unlock"/"Upgrade" entry point
// (Sidebar, Header, SubjectPaywall, the paper archive's free-preview
// hint, ...) opens the exact same checkout experience instead of each
// wiring up its own popup/Razorpay call. `openUpgradeModal(subject)`
// pre-adds that subject to the cart so a subject-specific "Unlock"
// click doesn't force a redundant search — pass nothing (e.g. the
// sidebar's generic "Upgrade") to start from an empty cart.
export function UpgradeModalProvider({ children }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [isOpen, setIsOpen] = useState(false);
  const [initialSubject, setInitialSubject] = useState(null);

  const openUpgradeModal = useCallback((subject = null) => {
    if (!user) {
      const next = encodeURIComponent(`${location.pathname}${location.search}${location.hash}`);
      navigate(`${ROUTES.signIn}?next=${next}`);
      return;
    }
    setInitialSubject(subject);
    setIsOpen(true);
  }, [location.hash, location.pathname, location.search, navigate, user]);

  const closeUpgradeModal = useCallback(() => setIsOpen(false), []);

  const value = useMemo(() => ({ openUpgradeModal, closeUpgradeModal }), [openUpgradeModal, closeUpgradeModal]);

  return (
    <UpgradeModalContext.Provider value={value}>
      {children}
      {isOpen && <SubjectUpgradeModal initialSubject={initialSubject} onClose={closeUpgradeModal} />}
    </UpgradeModalContext.Provider>
  );
}
