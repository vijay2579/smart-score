import { useMemo } from "react";
import AppButton from "../components/core/AppButton";
import Loader from "../components/core/Loader";
import { useAuth } from "../hooks/useAuth";
import { useUpgradeModal } from "../hooks/useUpgradeModal";
import paywallLimits from "../config/paywallLimits.json";
import {
  useGetDiscountTiersQuery,
  useGetMyPaymentsQuery,
  useGetMySearchCreditsQuery,
  useGetMySubscriptionsQuery,
} from "../store/contentApi";
import { BANNER_ERROR, PAGE_SHELL } from "../styles/ui";
import { formatCurrency } from "../utils/currency";
import { daysUntil, formatDate } from "../utils/date";
import "../styles/component/SubscriptionsPage.scss";

const EXPIRING_SOON_DAYS = 14;
const SUMMARY_LIST_LIMIT = 5;

const BENEFITS = [
  {
    tone: "blue",
    title: "Full question bank",
    detail: "Every repeat question ranked by marks — not just the free preview.",
  },
  {
    tone: "indigo",
    title: "Key topics & keywords",
    detail: "Complete syllabus intel — where marks cluster and what keeps returning.",
  },
  {
    tone: "violet",
    title: "Model papers",
    detail: "AI-assembled papers from the full bank so you walk in prepared.",
  },
  {
    tone: "blue",
    title: "Paper archive",
    detail: "Browse every past paper for your subject — no caps, no guessing.",
  },
  {
    tone: "indigo",
    title: "Saved & filters",
    detail: "Bookmark questions and filter by marks, topics, and type freely.",
  },
  {
    tone: "violet",
    title: "Search credits",
    detail: "Bonus Units & Modules searches every time you unlock a subject.",
  },
];

const PAYMENT_STATUS = {
  pending: { label: "Pending", tone: "amber" },
  completed: { label: "Paid", tone: "green" },
  failed: { label: "Failed", tone: "red" },
  expired: { label: "Expired", tone: "neutral" },
};

function SparkleIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M12 2.5l1.8 5.2 5.2 1.8-5.2 1.8-1.8 5.2-1.8-5.2-5.2-1.8 5.2-1.8z" />
    </svg>
  );
}

function ShieldIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function subjectsFromOrder(order) {
  return (order.payment_order_item ?? [])
    .map((item) => item.subject?.canonical_name)
    .filter(Boolean);
}

function ActiveSubscriptionRow({ subscription }) {
  const remaining = daysUntil(subscription.expires_at);
  const expiringSoon = remaining <= EXPIRING_SOON_DAYS;

  return (
    <li className={`subs-mini-row${expiringSoon ? " subs-mini-row--warn" : ""}`}>
      <span className="subs-mini-row__primary">{subscription.subject?.canonical_name ?? "Subject"}</span>
      <span className="subs-mini-row__secondary">
        {remaining === 0 ? "Today" : `${remaining}d`}
      </span>
    </li>
  );
}

function PaymentMiniRow({ order }) {
  const status = PAYMENT_STATUS[order.status] ?? PAYMENT_STATUS.pending;
  const subjects = subjectsFromOrder(order);
  const amount = order.amount_paid ?? order.amount_total;
  const label = subjects.length > 0 ? subjects.join(", ") : "Unlock";

  return (
    <li className="subs-mini-row">
      <span className="subs-mini-row__primary" title={label}>
        {formatDate(order.created_at)} · {label}
      </span>
      <span className="subs-mini-row__meta">
        <span className="subs-mini-row__amount">{formatCurrency(amount, order.currency ?? "INR")}</span>
        <span className={`subs-mini-row__pill subs-mini-row__pill--${status.tone}`}>{status.label}</span>
      </span>
    </li>
  );
}

function SubscriptionCard({ subscription }) {
  const statusMeta = subscription.status === "refunded"
    ? { label: "Refunded", tone: "red" }
    : { label: "Expired", tone: "neutral" };

  return (
    <article className="subs-card subs-card--past">
      <div className="subs-card__head">
        <p className="subs-card__code">{subscription.subject?.canonical_name ?? "Subject"}</p>
        <span className={`subs-card__status subs-card__status--${statusMeta.tone}`}>{statusMeta.label}</span>
      </div>
      <p className="subs-card__foot">Ended {formatDate(subscription.expires_at)}</p>
    </article>
  );
}

export default function SubscriptionsPage() {
  const { profile } = useAuth();
  const { openUpgradeModal } = useUpgradeModal();
  const paymentsEnabled = paywallLimits.paymentsEnabled !== false;

  const { data: subscriptions, isLoading: subsLoading, isError: subsError } = useGetMySubscriptionsQuery(
    profile?.id,
    { skip: !profile?.id },
  );
  const { data: payments = [], isLoading: paymentsLoading, isError: paymentsError } = useGetMyPaymentsQuery(
    profile?.id,
    { skip: !profile?.id },
  );
  const { data: credits } = useGetMySearchCreditsQuery(undefined, { skip: !profile?.id });
  const { data: discountTiers = [] } = useGetDiscountTiersQuery();

  const active = subscriptions?.active ?? [];
  const expired = subscriptions?.expired ?? [];
  const completedPayments = useMemo(
    () => payments.filter((order) => order.status === "completed"),
    [payments],
  );
  const totalSpent = useMemo(
    () => completedPayments.reduce((sum, order) => sum + Number(order.amount_paid ?? order.amount_total ?? 0), 0),
    [completedPayments],
  );
  const maxDiscount = useMemo(
    () => (discountTiers.length > 0 ? Math.max(...discountTiers.map((tier) => tier.discountPercent)) : 0),
    [discountTiers],
  );

  const loading = subsLoading || paymentsLoading;
  const firstName = profile?.first_name?.trim();

  if (loading) {
    return (
      <div className={`subscriptions-page ${PAGE_SHELL}`}>
        <div className="subscriptions-page__loading">
          <Loader label="Loading your subscriptions…" />
        </div>
      </div>
    );
  }

  return (
    <div className={`subscriptions-page ${PAGE_SHELL}`}>
      {(subsError || paymentsError) && (
        <p className={BANNER_ERROR}>Couldn&apos;t load all subscription data. Try refreshing the page.</p>
      )}

      <header className="subs-hero">
        <span className="subs-hero__accent" aria-hidden="true" />
        <div className="subs-hero__row">
          <div className="subs-hero__copy">
            <span className="subs-hero__badge">
              <SparkleIcon className="subs-hero__badge-icon" />
              Subscriptions
            </span>
            {firstName && <span className="subs-hero__name">{firstName}</span>}
            <h1 className="subs-hero__title">
              Unlock patterns. <span className="subs-hero__highlight">Score bigger.</span>
            </h1>
          </div>

          {!profile?.is_admin && paymentsEnabled && (
            <AppButton variant="primary" size="sm" onClick={() => openUpgradeModal()} className="subs-hero__unlock">
              Unlock more subjects
            </AppButton>
          )}
        </div>

        <div className="subs-hero__stats" aria-label="Subscription summary">
          <div className="subs-stat subs-stat--active">
            <span className="subs-stat__value">{profile?.is_admin ? "∞" : active.length}</span>
            <span className="subs-stat__label">Active</span>
          </div>
          <div className="subs-stat subs-stat--spent">
            <span className="subs-stat__value">{profile?.is_admin ? "—" : formatCurrency(totalSpent)}</span>
            <span className="subs-stat__label">Spent</span>
          </div>
          <div className="subs-stat subs-stat--credits">
            <span className="subs-stat__value">{credits?.balance ?? 0}</span>
            <span className="subs-stat__label">Credits</span>
          </div>
        </div>

        {profile?.is_admin && (
          <p className="subs-hero__note">
            <ShieldIcon className="subs-hero__note-icon" />
            Admin — full access on every subject.
          </p>
        )}

        {!paymentsEnabled && !profile?.is_admin && (
          <p className="subs-hero__note">
            <ShieldIcon className="subs-hero__note-icon" />
            All subjects unlocked — payments are off.
          </p>
        )}

        {!profile?.is_admin && paymentsEnabled && maxDiscount > 0 && (
          <p className="subs-hero__bundle">
            Bundle {discountTiers[0]?.minSubjects ?? 2}+ subjects — save up to {maxDiscount}%
          </p>
        )}
      </header>

      <div className="subs-summary">
        <section className="subs-panel" aria-labelledby="subs-active-title">
          <div className="subs-panel__head">
            <h2 id="subs-active-title" className="subs-panel__title">
              Active subscriptions
            </h2>
            <span className="subs-panel__count">{active.length}</span>
          </div>

          {active.length === 0 ? (
            <p className="subs-panel__empty">No active unlocks yet.</p>
          ) : (
            <ul className="subs-panel__list">
              {active.slice(0, SUMMARY_LIST_LIMIT).map((subscription) => (
                <ActiveSubscriptionRow key={subscription.id} subscription={subscription} />
              ))}
              {active.length > SUMMARY_LIST_LIMIT && (
                <li className="subs-panel__more">+{active.length - SUMMARY_LIST_LIMIT} more</li>
              )}
            </ul>
          )}
        </section>

        <section className="subs-panel" aria-labelledby="subs-payments-title">
          <div className="subs-panel__head">
            <h2 id="subs-payments-title" className="subs-panel__title">
              Payment history
            </h2>
            <span className="subs-panel__count">{completedPayments.length}</span>
          </div>

          {completedPayments.length === 0 ? (
            <p className="subs-panel__empty">No successful payments yet.</p>
          ) : (
            <ul className="subs-panel__list">
              {completedPayments.slice(0, SUMMARY_LIST_LIMIT).map((order) => (
                <PaymentMiniRow key={order.id} order={order} />
              ))}
              {completedPayments.length > SUMMARY_LIST_LIMIT && (
                <li className="subs-panel__more">+{completedPayments.length - SUMMARY_LIST_LIMIT} more</li>
              )}
            </ul>
          )}
        </section>
      </div>

      <section className="subs-benefits" aria-labelledby="subs-benefits-title">
        <div className="subs-section-head">
          <h2 id="subs-benefits-title" className="subs-section-head__title">
            Why subscribe?
          </h2>
          <p className="subs-section-head__detail">
            Free preview shows the top repeats — subscription unlocks the full map.
          </p>
        </div>

        <div className="subs-benefits__grid">
          {BENEFITS.map((benefit) => (
            <div key={benefit.title} className={`subs-benefit subs-benefit--${benefit.tone}`}>
              <p className="subs-benefit__title">{benefit.title}</p>
              <p className="subs-benefit__detail">{benefit.detail}</p>
            </div>
          ))}
        </div>
      </section>

      {expired.length > 0 && (
        <section className="subs-past" aria-labelledby="subs-past-title">
          <div className="subs-section-head">
            <h2 id="subs-past-title" className="subs-section-head__title">
              Past subscriptions
            </h2>
            <p className="subs-section-head__detail">Expired or refunded — renew anytime.</p>
          </div>
          <div className="subs-active__grid">
            {expired.map((subscription) => (
              <SubscriptionCard key={subscription.id} subscription={subscription} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
