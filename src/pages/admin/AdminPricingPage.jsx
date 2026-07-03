import { useMemo } from "react";
import DefaultPricingCard from "../../components/admin/DefaultPricingCard";
import DiscountTiersCard from "../../components/admin/DiscountTiersCard";
import SubjectPricingGrid from "../../components/admin/SubjectPricingGrid";
import Loader from "../../components/core/Loader";
import { useToast } from "../../hooks/useToast";
import {
  useApplyDefaultSubjectPricingMutation,
  useGetAdminSubjectsPricingQuery,
  useGetDiscountTiersQuery,
  useSaveDiscountTiersMutation,
  useSaveSubjectPricingMutation,
} from "../../store/contentApi";
import { BANNER_ERROR } from "../../styles/ui";

const CURRENCY = "INR";

function CoinIcon(props) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" {...props}>
      <circle cx="12" cy="12" r="9" />
      <path d="M9 9.5c0-1 1-1.5 2.5-1.5S14 8.5 14 9.5c0 2-4.5 1.5-4.5 3.5 0 1 1.2 1.5 2.5 1.5s2.5-.5 2.5-1.5" />
      <path d="M12 6.5v11" />
    </svg>
  );
}

// Admin-only pricing console (/admin/pricing, not linked anywhere in
// the nav — see RequireAdmin). Admins type a flat amount + validity
// window directly onto each subject (SubjectPricingGrid) — the result
// is written to `subject_pricing`, the same row `SubjectPaywall` /
// `useSubjectAccess` read to gate access for students. Separately,
// DiscountTiersCard configures the multi-subject checkout discount
// ("buy N different subjects together, save X%"), which is a
// property of a purchase, not any single subject, so it's evaluated
// fresh at checkout time rather than stored per subject.
export default function AdminPricingPage() {
  const { showToast } = useToast();

  const { data: tiers = [], isLoading: isTiersLoading, isError: isTiersError } = useGetDiscountTiersQuery();
  const { data: subjects = [], isLoading: isSubjectsLoading, isError: isSubjectsError } = useGetAdminSubjectsPricingQuery();

  const [saveDiscountTiers, { isLoading: isSavingTiers }] = useSaveDiscountTiersMutation();
  const [saveSubjectPricing, savePricingState] = useSaveSubjectPricingMutation();
  const [applyDefaultSubjectPricing, { isLoading: isApplyingDefault }] = useApplyDefaultSubjectPricingMutation();

  const stats = useMemo(() => {
    const priced = subjects.filter((s) => s.pricing).length;
    return { total: subjects.length, priced, unpriced: subjects.length - priced };
  }, [subjects]);

  async function handleSaveTiers(nextTiers) {
    try {
      await saveDiscountTiers(nextTiers).unwrap();
      showToast("Discount tiers updated.");
    } catch {
      showToast("Couldn't save the tiers. Please try again.", { type: "error" });
    }
  }

  async function handleSaveOne(payload) {
    try {
      await saveSubjectPricing(payload).unwrap();
      showToast("Subject pricing saved.");
    } catch {
      showToast("Couldn't save this subject's pricing. Please try again.", { type: "error" });
    }
  }

  async function handleApplyDefault({ baseAmount, validityDays, overwriteAll }) {
    const targetIds = (overwriteAll ? subjects : subjects.filter((s) => !s.pricing)).map((s) => s.id);
    if (targetIds.length === 0) return;
    try {
      await applyDefaultSubjectPricing({ subjectIds: targetIds, baseAmount, validityDays }).unwrap();
      showToast(`Applied default pricing to ${targetIds.length} subjects.`);
    } catch {
      showToast("Couldn't apply default pricing. Please try again.", { type: "error" });
    }
  }

  const isLoading = isTiersLoading || isSubjectsLoading;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      <div className="overflow-hidden rounded-3xl bg-gradient-to-br from-slate-900 via-indigo-900 to-blue-800 px-6 py-8 text-white shadow-lg sm:px-8">
        <div className="flex flex-wrap items-start justify-between gap-6">
          <div className="flex items-start gap-4">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/20 backdrop-blur">
              <CoinIcon className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold tracking-tight">Pricing management</h1>
              <p className="mt-1 max-w-md text-sm text-white/70">
                Set a flat amount and access window per subject — plus automatic discounts for buying several subjects
                together.
              </p>
            </div>
          </div>

          {!isLoading && (
            <div className="flex flex-wrap gap-3">
              <div className="rounded-2xl bg-white/10 px-4 py-3 text-center ring-1 ring-white/10 backdrop-blur">
                <p className="text-xl font-extrabold">{stats.total}</p>
                <p className="text-[11px] font-medium uppercase tracking-wide text-white/60">Subjects</p>
              </div>
              <div className="rounded-2xl bg-emerald-400/15 px-4 py-3 text-center ring-1 ring-emerald-300/20 backdrop-blur">
                <p className="text-xl font-extrabold text-emerald-300">{stats.priced}</p>
                <p className="text-[11px] font-medium uppercase tracking-wide text-white/60">Priced</p>
              </div>
              <div className="rounded-2xl bg-amber-400/15 px-4 py-3 text-center ring-1 ring-amber-300/20 backdrop-blur">
                <p className="text-xl font-extrabold text-amber-300">{stats.unpriced}</p>
                <p className="text-[11px] font-medium uppercase tracking-wide text-white/60">Not priced</p>
              </div>
            </div>
          )}
        </div>
      </div>

      {(isTiersError || isSubjectsError) && <p className={`${BANNER_ERROR} mt-6`}>Couldn't load pricing data. Please refresh the page.</p>}

      {isLoading ? (
        <div className="mt-10 flex justify-center">
          <Loader label="Loading pricing data…" />
        </div>
      ) : (
        <>
          <div className="mt-6">
            <DefaultPricingCard
              currency={CURRENCY}
              unpricedCount={stats.unpriced}
              totalCount={stats.total}
              onApply={handleApplyDefault}
              isApplying={isApplyingDefault}
            />
          </div>

          <div className="mt-6">
            <DiscountTiersCard tiers={tiers} onSave={handleSaveTiers} isSaving={isSavingTiers} />
          </div>

          <div className="mt-8">
            <h2 className="text-base font-bold text-slate-900">Subjects</h2>
            <p className="mt-1 text-sm text-slate-500">Type an amount and validity window for each subject, then save.</p>
            <div className="mt-4">
              <SubjectPricingGrid
                subjects={subjects}
                currency={CURRENCY}
                onSaveOne={handleSaveOne}
                savingSubjectId={savePricingState.isLoading ? savePricingState.originalArgs?.subjectId : null}
              />
            </div>
          </div>
        </>
      )}
    </div>
  );
}
