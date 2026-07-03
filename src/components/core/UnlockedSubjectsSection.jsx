import { useAuth } from "../../hooks/useAuth";
import { useUpgradeModal } from "../../hooks/useUpgradeModal";
import { useGetMyUnlockedSubjectsQuery } from "../../store/contentApi";
import { daysUntil, formatDate } from "../../utils/date";
import "../../styles/core/UnlockedSubjectsSection.scss";

const EXPIRING_SOON_DAYS = 14;

function progressPercent(activatedAt, expiresAt) {
  const start = new Date(activatedAt).getTime();
  const end = new Date(expiresAt).getTime();
  if (end <= start) return 100;
  return Math.min(100, Math.max(0, ((Date.now() - start) / (end - start)) * 100));
}

function UnlockedSubjectCard({ unlock, compact = false }) {
  const remaining = daysUntil(unlock.expires_at);
  const expiringSoon = remaining <= EXPIRING_SOON_DAYS;
  const progress = progressPercent(unlock.activated_at, unlock.expires_at);

  if (compact) {
    return (
      <div className={`unlocked-card unlocked-card--compact${expiringSoon ? " unlocked-card--expiring" : ""}`}>
        <div className="unlocked-card__top">
          <p className="unlocked-card__name">{unlock.subject?.canonical_name}</p>
          <span className="unlocked-card__days">
            {remaining === 0 ? "Expires today" : `${remaining}d left`}
          </span>
        </div>
        <div className="unlocked-card__bar">
          <div className="unlocked-card__bar-fill" style={{ width: `${progress}%` }} />
        </div>
      </div>
    );
  }

  return (
    <div className={`unlocked-card${expiringSoon ? " unlocked-card--expiring" : ""}`}>
      <div className="unlocked-card__top">
        <div className="unlocked-card__meta">
          <p className="unlocked-card__name">{unlock.subject?.canonical_name}</p>
          <p className="unlocked-card__full-name">{unlock.subject?.full_name}</p>
        </div>
        <span className="unlocked-card__badge">Unlocked</span>
      </div>

      <div className="unlocked-card__bar">
        <div className="unlocked-card__bar-fill" style={{ width: `${progress}%` }} />
      </div>

      <div className="unlocked-card__footer">
        <span>
          {remaining === 0
            ? "Access expires today"
            : `${remaining} day${remaining === 1 ? "" : "s"} of access left`}
        </span>
        <span className="unlocked-card__date">
          {expiringSoon && remaining > 0 ? `Renew by ${formatDate(unlock.expires_at)}` : formatDate(unlock.expires_at)}
        </span>
      </div>
    </div>
  );
}

export default function UnlockedSubjectsSection({ embedded = false }) {
  const { profile } = useAuth();
  const { openUpgradeModal } = useUpgradeModal();
  const { data: unlocks = [], isLoading } = useGetMyUnlockedSubjectsQuery(profile?.id, {
    skip: !profile?.id || profile?.is_admin,
  });

  if (profile?.is_admin || isLoading || unlocks.length === 0) return null;

  return (
    <div className={`unlocked-section${embedded ? " unlocked-section--embedded" : ""}`}>
      <div className="unlocked-section__header">
        <h2 className="unlocked-section__title">Your unlocked subjects</h2>
        <button type="button" onClick={() => openUpgradeModal()} className="unlocked-section__action">
          + Unlock another
        </button>
      </div>

      <div className={`unlocked-section__grid${embedded ? " unlocked-section__grid--compact" : ""}`}>
        {unlocks.map((unlock) => (
          <UnlockedSubjectCard key={unlock.subject_id} unlock={unlock} compact={embedded} />
        ))}
      </div>
    </div>
  );
}
