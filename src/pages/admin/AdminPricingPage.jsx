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
      {(isTiersError || isSubjectsError) && <p className={BANNER_ERROR}>Couldn't load pricing data. Please refresh the page.</p>}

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
