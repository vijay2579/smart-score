import { useMemo } from "react";
import DefaultPricingCard from "../../components/admin/DefaultPricingCard";
import DiscountTiersCard from "../../components/admin/DiscountTiersCard";
import SearchCreditPacksCard from "../../components/admin/SearchCreditPacksCard";
import Loader from "../../components/core/Loader";
import { useToast } from "../../context/ToastContext";
import {
  useApplyDefaultSubjectPricingMutation,
  useGetAdminSearchCreditPacksQuery,
  useGetAdminSubjectsPricingQuery,
  useGetDiscountTiersQuery,
  useGetSubjectPricingDefaultsQuery,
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
    data: pricingDefaults,
    isLoading: isDefaultsLoading,
    isError: isDefaultsError,
  } = useGetSubjectPricingDefaultsQuery();
  const {
    data: creditConfig,
    isLoading: isPacksLoading,
    isError: isPacksError,
  } = useGetAdminSearchCreditPacksQuery();
  const creditPacks = creditConfig?.packs ?? [];
  const creditsPerSubject = creditConfig?.creditsPerSubject ?? 5;
  const freeIncludedCredits = creditConfig?.freeIncludedCredits ?? 1;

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
    try {
      await applyDefaultSubjectPricing({ subjectIds: targetIds, baseAmount, validityDays }).unwrap();
      showToast(
        targetIds.length > 0
          ? "Default pricing saved for all subjects. New subjects will use it automatically."
          : "Default pricing saved. New subjects will use it automatically.",
      );
    } catch {
      showToast("Couldn't save default pricing. Please try again.", { type: "error" });
    }
  }

  async function handleSaveCreditPacks(payload) {
    try {
      await saveSearchCreditPacks(payload).unwrap();
      showToast("Search credit settings updated.");
    } catch {
      showToast("Couldn't save credit settings. Please try again.", { type: "error" });
    }
  }

  const isLoading = isTiersLoading || isSubjectsLoading || isPacksLoading || isDefaultsLoading;

  return (
    <div className="mx-auto max-w-7xl p-6 lg:p-8">
      {(isTiersError || isSubjectsError || isPacksError || isDefaultsError) && (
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
              initialAmount={pricingDefaults?.baseAmount}
              initialValidityDays={pricingDefaults?.validityDays}
              onApply={handleApplyDefault}
              isApplying={isApplyingDefault}
            />
          </div>

          <div className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2 lg:items-start">
            <DiscountTiersCard tiers={tiers} onSave={handleSaveTiers} isSaving={isSavingTiers} />
            <SearchCreditPacksCard
              packs={creditPacks}
              creditsPerSubject={creditsPerSubject}
              freeIncludedCredits={freeIncludedCredits}
              onSave={handleSaveCreditPacks}
              isSaving={isSavingPacks}
            />
          </div>
        </>
      )}
    </div>
  );
}
