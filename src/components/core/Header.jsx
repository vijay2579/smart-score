import { useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { ROUTES } from "../../routes/paths";
import UnlockSubjectButton from "./UnlockSubjectButton";

function MenuIcon(props) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      {...props}
    >
      <path d="M4 6h16M4 12h16M4 18h16" />
    </svg>
  );
}

// Full-width top bar shown above the sidebar on every authenticated
// page. The profile avatar on the right is the sole entry point into
// "My details" now that it's been removed from the sidebar nav.
export default function Header({ onToggleSidebar }) {
  const navigate = useNavigate();
  const { user } = useAuth();

  const initial = (user?.email?.[0] || "?").toUpperCase();

  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onToggleSidebar}
          className="cursor-pointer rounded-md p-1.5 text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 md:hidden"
          aria-label="Toggle sidebar"
        >
          <MenuIcon className="h-5 w-5" />
        </button>
        <span className="text-base font-bold text-blue-700">Smart Score</span>
      </div>

      <div className="flex items-center gap-3">
        <UnlockSubjectButton className="cursor-pointer rounded-full bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60">
          Upgrade
        </UnlockSubjectButton>

        <button
          type="button"
          onClick={() => navigate(ROUTES.details)}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-blue-600 text-sm font-semibold text-white transition-colors hover:bg-blue-700"
          aria-label="My details"
          title="My details"
        >
          {initial}
        </button>
      </div>
    </header>
  );
}
