import { useMemo } from "react";
import DefaultPricingCard from "../../components/admin/DefaultPricingCard";
import DiscountTiersCard from "../../components/admin/DiscountTiersCard";
import SearchCreditPacksCard from "../../components/admin/SearchCreditPacksCard";
import Loader from "../../components/core/Loader";
import { useToast } from "../../hooks/useToast";
import {
  useApplyDefaultSubjectPricingMutation,
  useGetAdminSearchCreditPacksQuery,
  useGetAdminSubjectsPricingQuery,
  useGetDiscountTiersQuery,
  useSaveDiscountTiersMutation,
  useSaveSearchCreditPacksMutation,
} from "../../store/contentApi";
import { BANNER_ERROR } from "../../styles/ui";

const CURRENCY = "INR";

export default function AdminPricingPage() {
  const { showToast } = useToast();

  const { data: tiers = [], isLoading: isTiersLoading, isError: isTiersError } = useGetDiscountTiersQuery();
  const { data: subjects = [], isLoading: isSubjectsLoading, isError: isSubjectsError } = useGetAdminSubjectsPricingQuery();
  const {
    data: creditPacks = [],
    isLoading: isPacksLoading,
    isError: isPacksError,
  } = useGetAdminSearchCreditPacksQuery();

  const [saveDiscountTiers, { isLoading: isSavingTiers }] = useSaveDiscountTiersMutation();
  const [applyDefaultSubjectPricing, { isLoading: isApplyingDefault }] = useApplyDefaultSubjectPricingMutation();
  const [saveSearchCreditPacks, { isLoading: isSavingPacks }] = useSaveSearchCreditPacksMutation();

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

  async function handleSaveCreditPacks(nextPacks) {
    try {
      await saveSearchCreditPacks(nextPacks).unwrap();
      showToast("Search credit packs updated.");
    } catch {
      showToast("Couldn't save credit packs. Please try again.", { type: "error" });
    }
  }

  const isLoading = isTiersLoading || isSubjectsLoading || isPacksLoading;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      {(isTiersError || isSubjectsError || isPacksError) && (
        <p className={BANNER_ERROR}>Couldn't load pricing data. Please refresh the page.</p>
      )}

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

          <div className="mt-6">
            <SearchCreditPacksCard packs={creditPacks} onSave={handleSaveCreditPacks} isSaving={isSavingPacks} />
          </div>
        </>
      )}
    </div>
  );
}
