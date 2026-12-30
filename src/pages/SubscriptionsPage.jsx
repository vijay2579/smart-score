import { useMemo } from "react";
import AppButton from "../components/core/AppButton";
import Loader from "../components/core/Loader";
import { SparkleIcon } from "../components/icons";
import { CoinIcon, PaperIcon, PaymentsIcon, UpgradeIcon } from "../components/icons/sidebar";
import PaymentHistoryTable from "../components/subscriptions/PaymentHistoryTable";
import { useAuth } from "../context/AuthContext";
import { useUpgradeModal } from "../context/UpgradeModalContext";
import { usePaywallSettings } from "../context/PaywallSettingsContext";
import {
  useGetDiscountTiersQuery,
  useGetMyContributionEarningsQuery,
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

const SUMMARY_STATS = [
  { key: "active", label: "Active unlocks", icon: UpgradeIcon, tone: "blue" },
  { key: "spent", label: "Total spent", icon: PaymentsIcon, tone: "indigo" },
  { key: "credits", label: "Search credits", icon: CoinIcon, tone: "amber" },
  { key: "earned", label: "Earned from uploads", icon: PaperIcon, tone: "emerald" },
];

const UPLOAD_STATUS_META = {
  accepted: { label: "Accepted", tone: "green" },
  pending: { label: "In review", tone: "amber" },
  duplicate: { label: "Already available", tone: "neutral" },
  rejected: { label: "Not accepted", tone: "red" },
  failed: { label: "Couldn't process", tone: "red" },
};

function creditsLabel(count) {
  return `${count} credit${count === 1 ? "" : "s"}`;
}

function uploadMeta(item) {
  const parts = [];
  if (item.subject_code) parts.push(item.subject_code);
  if (item.semester) parts.push(`Sem ${item.semester}`);
  if (item.year) {
    const session = item.session
      ? item.session.charAt(0) + item.session.slice(1).toLowerCase()
      : "";
    const variant = item.exam_variant && item.exam_variant !== "REGULAR"
      ? ` (${item.exam_variant.charAt(0) + item.exam_variant.slice(1).toLowerCase()})`
      : "";
    parts.push(`${session ? `${session} ` : ""}${item.year}${variant}`);
  }
  if (item.status !== "accepted" && item.file_name) parts.push(item.file_name);
  return parts.join(" · ");
}

function ContributionUploadRow({ item, creditsPerPaper }) {
  const meta = UPLOAD_STATUS_META[item.status] ?? { label: item.status, tone: "neutral" };
  const credits = item.status === "accepted"
    ? `+${creditsLabel(Number(item.credits_awarded) || creditsPerPaper)}`
    : item.status === "pending"
      ? `+${creditsLabel(creditsPerPaper)} after approval`
      : item.status === "rejected" || item.status === "failed"
        ? "No credits"
        : "—";

  return (
    <li className="subs-earn__row">
      <div className="subs-earn__row-main">
        <span className="subs-earn__subject" title={item.subject_name}>
          {item.subject_name}
          {item.custom_subject && <span className="subs-earn__tag">New subject</span>}
        </span>
        <span className="subs-earn__meta" title={item.failure_detail || item.file_name}>
          {uploadMeta(item) || item.file_name}
        </span>
      </div>
      <div className="subs-earn__row-side">
        <span className={`subs-earn__status subs-earn__status--${meta.tone}`}>{meta.label}</span>
        <span className={`subs-earn__credits subs-earn__credits--${meta.tone}`}>{credits}</span>
        <span className="subs-earn__date">{formatDate(item.reviewed_at || item.created_at)}</span>
      </div>
    </li>
  );
}

function SubsStatTile({ value, label, icon: Icon, tone }) {
  return (
    <div className={`subs-hub__stat subs-hub__stat--${tone}`}>
      <Icon className="subs-hub__stat-icon" aria-hidden="true" />
      <div className="subs-hub__stat-body">
        <span className="subs-hub__stat-value">{value}</span>
        <span className="subs-hub__stat-label">{label}</span>
      </div>
    </div>
  );
}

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
  const { data: earnings, isLoading: earningsLoading } = useGetMyContributionEarningsQuery(undefined, {
    skip: !profile?.id,
    refetchOnMountOrArgChange: true,
  });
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

  const statValues = {
    active: profile?.is_admin ? "∞" : active.length,
    spent: profile?.is_admin ? "—" : formatPaymentAmount(totalSpent),
    credits: credits?.balance ?? 0,
    earned: earningsLoading ? "…" : earnings?.total_earned ?? 0,
  };

  const earningsItems = earnings?.items ?? [];
  const creditsPerPaper = Number(earnings?.credits_per_paper) || 1;
  const notCountedCount = Number(earnings?.duplicate_count ?? 0) + Number(earnings?.rejected_count ?? 0) + Number(earnings?.failed_count ?? 0);

  const loading = subsLoading || paymentsLoading || creditPaymentsLoading;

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

      <section className="subs-hub" aria-label="Subscriptions overview">
        <header className="subs-hub__intro">
          <div className="subs-hub__intro-row">
            <div className="subs-hub__intro-copy">
              <span className="subs-hub__badge">
                <SparkleIcon className="subs-hub__badge-icon" />
                Subscriptions & billing
              </span>
              <h1 className="subs-hub__title">Your unlocks, payments, and credits — in one place.</h1>
            </div>

            {!profile?.is_admin && paymentsEnabled && (
              <AppButton
                variant="primary"
                size="sm"
                onClick={() => openUpgradeModal()}
                className="subs-hub__unlock"
              >
                Unlock more subjects
              </AppButton>
            )}
          </div>

          {profile?.is_admin && (
            <p className="subs-hub__note">Admin — full access on every subject.</p>
          )}

          {!paymentsEnabled && !profile?.is_admin && (
            <p className="subs-hub__note">All subjects unlocked — payments are off.</p>
          )}

          {!profile?.is_admin && paymentsEnabled && maxDiscount > 0 && (
            <p className="subs-hub__bundle">
              Bundle {discountTiers[0]?.minSubjects ?? 2}+ subjects — save up to {maxDiscount}%
            </p>
          )}
        </header>

        <div className="subs-hub__stats" aria-label="Subscription summary">
          {SUMMARY_STATS.map(({ key, label, icon, tone }) => (
            <SubsStatTile key={key} value={statValues[key]} label={label} icon={icon} tone={tone} />
          ))}
        </div>

        <section className="subs-hub__panel" aria-labelledby="subs-active-title">
          <div className="subs-section-head">
            <p className="subs-section-head__eyebrow">Active access</p>
            <h2 id="subs-active-title" className="subs-section-head__title">
              Unlocked subjects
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
            <div className="subs-active__scroll">
              <div className="subs-active__grid">
                {active.map((subscription) => (
                  <ActiveSubscriptionCard key={subscription.id} subscription={subscription} />
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="subs-hub__panel subs-hub__panel--earnings" aria-labelledby="subs-earn-title">
          <div className="subs-section-head">
            <p className="subs-section-head__eyebrow">Earnings</p>
            <h2 id="subs-earn-title" className="subs-section-head__title">
              Question paper uploads
            </h2>
            <p className="subs-section-head__detail">
              Earn {creditsLabel(creditsPerPaper)} each time you upload a new past question paper. Credits land in your
              search balance right away, or after an admin approves the paper.
            </p>
          </div>

          <div className="subs-earn__summary">
            <div className="subs-earn__total">
              <span className="subs-earn__total-value">{earnings?.total_earned ?? 0}</span>
              <span className="subs-earn__total-label">credits earned in total</span>
            </div>
            <ul className="subs-earn__counts">
              <li><strong>{earnings?.accepted_count ?? 0}</strong> accepted</li>
              <li><strong>{earnings?.pending_count ?? 0}</strong> in review
                {(earnings?.potential_pending ?? 0) > 0 && <span className="subs-earn__hint">+{earnings.potential_pending} pending approval</span>}
              </li>
              <li><strong>{notCountedCount}</strong> not counted</li>
            </ul>
          </div>

          {earningsLoading ? (
            <Loader label="Loading your uploads…" />
          ) : earningsItems.length === 0 ? (
            <div className="subs-active__empty">
              <p>You haven&apos;t uploaded any question papers yet.</p>
              <AppButton variant="primary" size="sm" onClick={() => window.dispatchEvent(new Event("smartscore:open-paper-upload"))}>
                Upload your first paper
              </AppButton>
            </div>
          ) : (
            <>
              <ul className="subs-earn__list" aria-label="Your uploaded papers">
                {earningsItems.map((item) => (
                  <ContributionUploadRow key={item.id} item={item} creditsPerPaper={creditsPerPaper} />
                ))}
              </ul>
              {notCountedCount > 0 && (
                <p className="subs-earn__footnote">
                  Duplicates, rejected, and unreadable papers don&apos;t earn credits. Try a clearer PDF for papers that
                  couldn&apos;t be processed.
                </p>
              )}
              <div className="subs-earn__cta">
                <AppButton variant="secondary" size="sm" onClick={() => window.dispatchEvent(new Event("smartscore:open-paper-upload"))}>
                  Upload another paper
                </AppButton>
              </div>
            </>
          )}
        </section>

        <section className="subs-hub__panel subs-hub__panel--billing" aria-labelledby="subs-billing-title">
          <div className="subs-section-head">
            <p className="subs-section-head__eyebrow">Payment history</p>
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
          />
        </section>

        {expired.length > 0 && (
          <section className="subs-hub__panel" aria-labelledby="subs-past-title">
            <div className="subs-section-head">
              <p className="subs-section-head__eyebrow">History</p>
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
      </section>
    </div>
  );
}
