import { useMemo } from "react";
import AppButton from "../components/core/AppButton";
import Loader from "../components/core/Loader";
import { SparkleIcon } from "../components/icons";
import PaymentHistoryTable from "../components/subscriptions/PaymentHistoryTable";
import { useAuth } from "../context/AuthContext";
import { useUpgradeModal } from "../context/UpgradeModalContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import {
  useGetDiscountTiersQuery,
  useGetMyCreditPaymentsQuery,
  useGetMyPaymentsQuery,
  useGetMyPaymentQueriesQuery,
  useGetMySearchCreditsQuery,
  useGetMySubscriptionsQuery,
} from "../store/contentApi";
import { BANNER_ERROR, PAGE_SHELL } from "../styles/ui";
import { formatPaymentAmount } from "../utils/currency";
import { daysUntil, formatDate } from "../utils/date";
import { buildPaymentQueryByPaymentLookup } from "../utils/paymentQueryStatus";
import SubjectLines from "../components/core/SubjectLines";
import "../styles/component/SubscriptionsPage.scss";

const EXPIRING_SOON_DAYS = 14;

function ActiveSubscriptionCard({ subscription }) {
  const remaining = daysUntil(subscription.expires_at);
  const expiringSoon = remaining <= EXPIRING_SOON_DAYS;
  const expiredToday = remaining === 0;

  let statusLabel = `${remaining} days left`;
  let statusTone = "healthy";

  if (expiredToday) {
    statusLabel = "Expires today";
    statusTone = "urgent";
  } else if (expiringSoon) {
    statusLabel = `${remaining} days left`;
    statusTone = "warn";
  }

  return (
    <article className={`subs-active-card subs-active-card--${statusTone}`}>
      <div className="subs-active-card__accent" aria-hidden="true" />
      <div className="subs-active-card__body">
        <div className="subs-active-card__main">
          <SubjectLines
            subject={subscription.subject}
            codeClassName="subs-active-card__code"
            nameClassName="subs-active-card__name"
          />
          <p className="subs-active-card__expiry">
            Until <strong>{formatDate(subscription.expires_at)}</strong>
          </p>
        </div>
        <span className={`subs-active-card__badge subs-active-card__badge--${statusTone}`}>
          {statusLabel}
        </span>
      </div>
    </article>
  );
}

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
    title: "Starred questions & filters",
    detail: "Star questions to save for revision and filter by marks, topics, and type freely.",
  },
  {
    tone: "violet",
    title: "Search credits",
    detail: "Bonus Units & Modules searches every time you unlock a subject.",
  },
];

function ShieldIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
    </svg>
  );
}

function SubscriptionCard({ subscription }) {
  const statusMeta = subscription.status === "refunded"
    ? { label: "Refunded", tone: "red" }
    : { label: "Expired", tone: "neutral" };

  return (
    <article className="subs-card subs-card--past">
      <div className="subs-card__head">
        <SubjectLines subject={subscription.subject} codeClassName="subs-card__code" nameClassName="subs-card__name" />
        <span className={`subs-card__status subs-card__status--${statusMeta.tone}`}>{statusMeta.label}</span>
      </div>
      <p className="subs-card__foot">Ended {formatDate(subscription.expires_at)}</p>
    </article>
  );
}

export default function SubscriptionsPage() {
  const { profile, user } = useAuth();
  const { openUpgradeModal } = useUpgradeModal();
  const { paymentsEnabled } = usePaywallSettings();

  const { data: subscriptions, isLoading: subsLoading, isError: subsError } = useGetMySubscriptionsQuery(
    profile?.id,
    { skip: !profile?.id },
  );
  const { data: payments = [], isLoading: paymentsLoading, isError: paymentsError } = useGetMyPaymentsQuery(
    profile?.id,
    { skip: !profile?.id },
  );
  const { data: creditPayments = [], isLoading: creditPaymentsLoading, isError: creditPaymentsError } =
    useGetMyCreditPaymentsQuery(profile?.id, { skip: !profile?.id });
  const { data: paymentQueries = [] } = useGetMyPaymentQueriesQuery(profile?.id, { skip: !profile?.id });
  const { data: credits } = useGetMySearchCreditsQuery(undefined, { skip: !profile?.id });
  const { data: discountTiers = [] } = useGetDiscountTiersQuery();

  const active = subscriptions?.active ?? [];
  const expired = subscriptions?.expired ?? [];

  const allPayments = useMemo(() => {
    const subscriptionRows = payments.map((order) => ({ kind: "subscription", ...order }));
    const creditRows = creditPayments.map((order) => ({ kind: "credit", ...order }));
    return [...subscriptionRows, ...creditRows].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
    );
  }, [payments, creditPayments]);

  const completedPayments = useMemo(
    () => allPayments.filter((order) => order.status === "completed"),
    [allPayments],
  );

  const paymentQueryLookup = useMemo(
    () => buildPaymentQueryByPaymentLookup(paymentQueries),
    [paymentQueries],
  );

  const totalSpent = useMemo(
    () =>
      completedPayments.reduce((sum, order) => sum + Number(order.amount_paid ?? order.amount_total ?? 0), 0),
    [completedPayments],
  );

  const maxDiscount = useMemo(
    () => (discountTiers.length > 0 ? Math.max(...discountTiers.map((tier) => tier.discountPercent)) : 0),
    [discountTiers],
  );

  const loading = subsLoading || paymentsLoading || creditPaymentsLoading;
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
      {(subsError || paymentsError || creditPaymentsError) && (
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
            <span className="subs-stat__value">{profile?.is_admin ? "—" : formatPaymentAmount(totalSpent)}</span>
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

      <section className="subs-active" aria-labelledby="subs-active-title">
        <div className="subs-section-head">
          <h2 id="subs-active-title" className="subs-section-head__title">
            Active subscriptions
          </h2>
          <p className="subs-section-head__detail">
            {active.length === 0
              ? "Unlock a subject to get full access to questions, papers, and insights."
              : `${active.length} subject${active.length === 1 ? "" : "s"} unlocked right now.`}
          </p>
        </div>

        {active.length === 0 ? (
          <div className="subs-active__empty">
            <p>No active unlocks yet.</p>
            {!profile?.is_admin && paymentsEnabled && (
              <AppButton variant="primary" size="sm" onClick={() => openUpgradeModal()}>
                Unlock a subject
              </AppButton>
            )}
          </div>
        ) : (
          <div className="subs-active__grid">
            {active.map((subscription) => (
              <ActiveSubscriptionCard key={subscription.id} subscription={subscription} />
            ))}
          </div>
        )}
      </section>

      <section className="subs-billing" aria-labelledby="subs-billing-title">
        <div className="subs-section-head">
          <h2 id="subs-billing-title" className="subs-section-head__title">
            Billing & invoices
          </h2>
          <p className="subs-section-head__detail">
            Successful subject unlocks and credit purchases. Download a tax invoice for any payment below.
          </p>
        </div>

        <PaymentHistoryTable
          payments={completedPayments}
          profile={profile}
          user={user}
          paymentQueryLookup={paymentQueryLookup}
          creditsPerSubject={credits?.creditsPerSubject ?? 0}
        />
      </section>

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
