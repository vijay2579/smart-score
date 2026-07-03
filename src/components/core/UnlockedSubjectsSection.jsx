import { useAuth } from "../../hooks/useAuth";
import { useUpgradeModal } from "../../hooks/useUpgradeModal";
import { useGetMyUnlockedSubjectsQuery } from "../../store/contentApi";
import { formatDate } from "../../utils/date";

const MS_PER_DAY = 1000 * 60 * 60 * 24;
const EXPIRING_SOON_DAYS = 14;

function daysLeft(expiresAt) {
  return Math.max(Math.ceil((new Date(expiresAt).getTime() - Date.now()) / MS_PER_DAY), 0);
}

function progressPercent(activatedAt, expiresAt) {
  const start = new Date(activatedAt).getTime();
  const end = new Date(expiresAt).getTime();
  if (end <= start) return 100;
  return Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100));
}

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2l1.8 5.6L19.4 9.4 13.8 11.2 12 17l-1.8-5.8L4.6 9.4l5.6-1.8L12 2z" />
    </svg>
  );
}

function CalendarIcon(props) {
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
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </svg>
  );
}

function UnlockedSubjectCard({ unlock }) {
  const remaining = daysLeft(unlock.expires_at);
  const expiringSoon = remaining <= EXPIRING_SOON_DAYS;
  const progress = progressPercent(unlock.activated_at, unlock.expires_at);

  return (
    <div className="relative overflow-hidden rounded-2xl border border-blue-100 bg-gradient-to-br from-white via-white to-blue-50 p-4 shadow-sm">
      <div className="pointer-events-none absolute -right-6 -top-8 h-20 w-20 rounded-full bg-blue-100/60" />

      <div className="relative flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">{unlock.subject?.canonical_name}</p>
          <p className="truncate text-xs text-slate-500">{unlock.subject?.full_name}</p>
        </div>
        <span className="flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-semibold text-green-700">
          <SparkleIcon className="h-3 w-3" />
          Unlocked
        </span>
      </div>

      <div className="relative mt-3 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
        <div
          className={`h-full rounded-full transition-all ${expiringSoon ? "bg-amber-500" : "bg-blue-600"}`}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div className="relative mt-2 flex items-center justify-between text-[11px]">
        <span className="inline-flex items-center gap-1 text-slate-500">
          <CalendarIcon className="h-3 w-3" />
          Valid till {formatDate(unlock.expires_at)}
        </span>
        <span className={`font-semibold ${expiringSoon ? "text-amber-600" : "text-slate-600"}`}>
          {remaining === 0 ? "Expires today" : `${remaining} day${remaining === 1 ? "" : "s"} left`}
        </span>
      </div>
    </div>
  );
}

// A students'-eye "what have I actually paid for" strip for the
// Overview page — every subject with a currently active, unexpired
// `subscription` row, each shown with its own countdown so renewal
// timing is obvious well before access lapses. Renders nothing for
// students with no unlocks yet (including whenever `paymentsEnabled`
// is off, since no real subscriptions ever get created then) rather
// than showing an empty-state card on every single visit. Also
// renders nothing for admins — they already have unrestricted access
// to everything and never purchase subjects, so a "your purchases"
// strip is never relevant for them.
export default function UnlockedSubjectsSection() {
  const { profile } = useAuth();
  const { openUpgradeModal } = useUpgradeModal();
  const { data: unlocks = [], isLoading } = useGetMyUnlockedSubjectsQuery(profile?.id, {
    skip: !profile?.id || profile?.is_admin,
  });

  if (profile?.is_admin || isLoading || unlocks.length === 0) return null;

  return (
    <div className="mt-8">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-bold text-slate-900">Your unlocked subjects</h2>
        <button
          type="button"
          onClick={() => openUpgradeModal()}
          className="cursor-pointer text-xs font-semibold text-blue-600 hover:underline"
        >
          + Unlock another
        </button>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {unlocks.map((unlock) => (
          <UnlockedSubjectCard key={unlock.subject_id} unlock={unlock} />
        ))}
      </div>
    </div>
  );
}
