import DefaultPricingCard from "../../components/admin/DefaultPricingCard";
import DiscountTiersCard from "../../components/admin/DiscountTiersCard";
import PaywallSettingsCard from "../../components/admin/PaywallSettingsCard";
import SearchCreditPacksCard from "../../components/admin/SearchCreditPacksCard";
import SecuritySettingsCard from "../../components/admin/SecuritySettingsCard";
import Loader from "../../components/core/Loader";
import { useToast } from "../../context/ToastContext";
import {
  useApplyDefaultSubjectPricingMutation,
  useGetAdminSearchCreditPacksQuery,
  useGetAdminSubjectsPricingQuery,
  useGetDiscountTiersQuery,
  useGetPaywallSettingsQuery,
  useGetSecuritySettingsQuery,
  useGetSubjectPricingDefaultsQuery,
  useSaveDiscountTiersMutation,
  useSavePaywallSettingsMutation,
  useSaveSearchCreditPacksMutation,
  useSaveSecuritySettingsMutation,
} from "../../store/contentApi";
import { BANNER_ERROR } from "../../styles/ui";

const CURRENCY = "INR";

export default function AdminSettingsPage() {
  const { showToast } = useToast();

  const { data: settings, isLoading, isError } = useGetPaywallSettingsQuery();
  const {
    data: securitySettings,
    isLoading: securityLoading,
    isError: securityError,
  } = useGetSecuritySettingsQuery();
  const { data: tiers = [], isLoading: isTiersLoading, isError: isTiersError } = useGetDiscountTiersQuery();
  const {
    data: subjects = [],
    isLoading: isSubjectsLoading,
    isError: isSubjectsError,
  } = useGetAdminSubjectsPricingQuery();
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

  const [savePaywallSettings, { isLoading: isSavingPaywall }] = useSavePaywallSettingsMutation();
  const [saveSecuritySettings, { isLoading: isSavingSecurity }] = useSaveSecuritySettingsMutation();
  const [saveDiscountTiers, { isLoading: isSavingTiers }] = useSaveDiscountTiersMutation();
  const [applyDefaultSubjectPricing, { isLoading: isApplyingDefault }] =
    useApplyDefaultSubjectPricingMutation();
  const [saveSearchCreditPacks, { isLoading: isSavingPacks }] = useSaveSearchCreditPacksMutation();

  const creditPacks = creditConfig?.packs ?? [];
  const creditsPerSubject = creditConfig?.creditsPerSubject ?? 5;
  const freeIncludedCredits = creditConfig?.freeIncludedCredits ?? 1;

  async function handleSavePaywall(nextSettings) {
    try {
      await savePaywallSettings(nextSettings).unwrap();
      showToast("Paywall settings updated.");
    } catch {
      showToast("Couldn't save paywall settings. Please try again.", { type: "error" });
    }
  }

  async function handleSaveSecurity(nextSettings) {
    try {
      await saveSecuritySettings(nextSettings).unwrap();
      showToast("Login & device settings updated.");
    } catch {
      showToast("Couldn't save login settings. Please try again.", { type: "error" });
    }
  }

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

  const loading =
    isLoading ||
    securityLoading ||
    isTiersLoading ||
    isSubjectsLoading ||
    isPacksLoading ||
    isDefaultsLoading;
  const hasError =
    isError || securityError || isTiersError || isSubjectsError || isPacksError || isDefaultsError;

  return (
    <div className="mx-auto max-w-5xl p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Settings</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Turn payments on or off, set subject pricing and credit packs, configure free-preview
          limits, and control how many devices each student can register.
        </p>
      </div>

      {hasError ? <p className={BANNER_ERROR}>Couldn't load settings. Please refresh the page.</p> : null}

      {loading ? (
        <div className="mt-10 flex justify-center">
          <Loader label="Loading settings…" />
        </div>
      ) : (
        <>
          <PaywallSettingsCard
            settings={settings}
            onSave={handleSavePaywall}
            isSaving={isSavingPaywall}
            className="mb-5"
          />

          <div className="mb-5">
            <DefaultPricingCard
              currency={CURRENCY}
              initialAmount={pricingDefaults?.baseAmount}
              initialValidityDays={pricingDefaults?.validityDays}
              onApply={handleApplyDefault}
              isApplying={isApplyingDefault}
            />
          </div>

          <div className="mb-5 grid grid-cols-1 gap-5 lg:grid-cols-2 lg:items-start">
            <DiscountTiersCard tiers={tiers} onSave={handleSaveTiers} isSaving={isSavingTiers} />
            <SearchCreditPacksCard
              packs={creditPacks}
              creditsPerSubject={creditsPerSubject}
              freeIncludedCredits={freeIncludedCredits}
              onSave={handleSaveCreditPacks}
              isSaving={isSavingPacks}
            />
          </div>

          <SecuritySettingsCard
            settings={securitySettings}
            onSave={handleSaveSecurity}
            isSaving={isSavingSecurity}
          />
        </>
      )}
    </div>
  );
}
