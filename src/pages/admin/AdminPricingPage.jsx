import { useMemo } from "react";
import DefaultPricingCard from "../../components/admin/DefaultPricingCard";
import DiscountTiersCard from "../../components/admin/DiscountTiersCard";
import Loader from "../../components/core/Loader";
import { useToast } from "../../hooks/useToast";
import {
  useApplyDefaultSubjectPricingMutation,
  useGetAdminSubjectsPricingQuery,
  useGetDiscountTiersQuery,
  useSaveDiscountTiersMutation,
} from "../../store/contentApi";
import { BANNER_ERROR } from "../../styles/ui";

const CURRENCY = "INR";

// Admin-only pricing console (/admin/pricing, not linked anywhere in
// the nav — see RequireAdmin). DefaultPricingCard stamps a flat amount
// + validity onto every subject via `subject_pricing` — the same row
// `SubjectPaywall` / `useSubjectAccess` read to gate access for
// students. DiscountTiersCard configures the multi-subject checkout
// discount ("buy N different subjects together, save X%"), which is a
// property of a purchase, not any single subject, so it's evaluated
// fresh at checkout time rather than stored per subject.
export default function AdminPricingPage() {
  const { showToast } = useToast();

  const { data: tiers = [], isLoading: isTiersLoading, isError: isTiersError } = useGetDiscountTiersQuery();
  const { data: subjects = [], isLoading: isSubjectsLoading, isError: isSubjectsError } = useGetAdminSubjectsPricingQuery();

  const [saveDiscountTiers, { isLoading: isSavingTiers }] = useSaveDiscountTiersMutation();
  const [applyDefaultSubjectPricing, { isLoading: isApplyingDefault }] = useApplyDefaultSubjectPricingMutation();

  const stats = useMemo(() => ({ total: subjects.length }), [subjects]);

  async function handleSaveTiers(nextTiers) {
    try {
      await saveDiscountTiers(nextTiers).unwrap();
      showToast("Discount tiers updated.");
    } catch {
      showToast("Couldn't save the tiers. Please try again.", { type: "error" });
    }
  }

  async function handleApplyDefault({ baseAmount, validityDays }) {
    const targetIds = subjects.map((s) => s.id);
    if (targetIds.length === 0) return;
    try {
      await applyDefaultSubjectPricing({ subjectIds: targetIds, baseAmount, validityDays }).unwrap();
      showToast("Default pricing saved.");
    } catch {
      showToast("Couldn't save default pricing. Please try again.", { type: "error" });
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
              totalCount={stats.total}
              onApply={handleApplyDefault}
              isApplying={isApplyingDefault}
            />
          </div>

          <div className="mt-6">
            <DiscountTiersCard tiers={tiers} onSave={handleSaveTiers} isSaving={isSavingTiers} />
          </div>
        </>
      )}
    </div>
  );
}
