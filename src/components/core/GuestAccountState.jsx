import { useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/AuthContext";
import { ROUTES } from "../../routes/paths";
import AppButton from "./AppButton";

const DEFAULT_DESCRIPTION = "Sign in to use this account-only feature. Your personal data will stay private.";

export default function GuestAccountState({ title = "Sign in to continue", description = DEFAULT_DESCRIPTION, children }) {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  if (user) return children;

  const next = encodeURIComponent(`${location.pathname}${location.search}${location.hash}`);

  return (
    <div data-testid="guest-account-state" className="guest-account-state flex min-h-full items-center justify-center px-4 py-12">
      <div className="guest-account-state__card max-w-md rounded-2xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <div className="guest-account-state__icon mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-blue-50 text-blue-600" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5">
            <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
            <path d="M4 21a8 8 0 0 1 16 0" />
          </svg>
        </div>
        <h1 className="guest-account-state__title mt-3 text-base font-bold text-slate-900">{title}</h1>
        <p className="guest-account-state__description mt-2 text-sm leading-relaxed text-slate-600">{description}</p>
        <AppButton
          type="button"
          size="sm"
          className="guest-account-state__action mt-4"
          onClick={() => navigate(`${ROUTES.signIn}?next=${next}`)}
        >
          Sign in
        </AppButton>
      </div>
    </div>
  );
}
