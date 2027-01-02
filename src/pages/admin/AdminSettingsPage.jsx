import DefaultPricingCard from "../../components/admin/DefaultPricingCard";
import DiscountTiersCard from "../../components/admin/DiscountTiersCard";
import PaywallSettingsCard from "../../components/admin/PaywallSettingsCard";
import SearchCreditPacksCard from "../../components/admin/SearchCreditPacksCard";
import SecuritySettingsCard from "../../components/admin/SecuritySettingsCard";
import DonationQrSettingsCard from "../../components/admin/DonationQrSettingsCard";
import PaperContributionSettingsCard from "../../components/admin/PaperContributionSettingsCard";
import ReportShareSettingsCard from "../../components/admin/ReportShareSettingsCard";
import PageAccessSettingsCard from "../../components/admin/PageAccessSettingsCard";
import SyllabusReportAccessSettingsCard from "../../components/admin/SyllabusReportAccessSettingsCard";
import PredictedQuestionsSettingsCard from "../../components/admin/PredictedQuestionsSettingsCard";
import PredictedQuestionsManualAccessCard from "../../components/admin/PredictedQuestionsManualAccessCard";
import Banner from "../../components/core/Banner";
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
  useSaveDonationButtonEnabledMutation,
  useSaveSearchCreditPacksMutation,
  useSaveSecuritySettingsMutation,
  useSaveDonationQrCodeMutation,
  useGetPaperContributionSettingsQuery,
  useSavePaperContributionSettingsMutation,
  useGetReportShareSettingsQuery,
  useSaveReportShareSettingsMutation,
  useGetPredictedQuestionsSettingsQuery,
  useSavePredictedQuestionsSettingsMutation,
  useSavePredictedQuestionsQrCodeMutation,
} from "../../store/contentApi";

const CURRENCY = "INR";

export default function AdminSettingsPage() {
  const { showToast } = useToast();

  const { data: settings, isLoading, isError } = useGetPaywallSettingsQuery();
  const { data: contributionSettings, isLoading: contributionLoading, isError: contributionError } = useGetPaperContributionSettingsQuery();
  const { data: reportShareSettings } = useGetReportShareSettingsQuery();
  const { data: predictedSettings } = useGetPredictedQuestionsSettingsQuery();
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
  const [saveDonationQrCode, { isLoading: isSavingDonationQr }] = useSaveDonationQrCodeMutation();
  const [saveDonationButtonEnabled, { isLoading: isSavingDonationButton }] =
    useSaveDonationButtonEnabledMutation();
  const [savePaperContributionSettings, { isLoading: isSavingContributions }] = useSavePaperContributionSettingsMutation();
  const [saveReportShareSettings, { isLoading: isSavingReportShare }] = useSaveReportShareSettingsMutation();
  const [savePredictedSettings, { isLoading: isSavingPredicted }] =
    useSavePredictedQuestionsSettingsMutation();
  const [savePredictedQr, { isLoading: isSavingPredictedQr }] =
    useSavePredictedQuestionsQrCodeMutation();

  const creditPacks = creditConfig?.packs ?? [];
  const creditsPerSubject = creditConfig?.creditsPerSubject ?? 5;
  const freeIncludedCredits = creditConfig?.freeIncludedCredits ?? 1;
  const reportPaywallEnabled = creditConfig?.reportPaywallEnabled ?? true;
  const reportPriceAmount = creditConfig?.reportPriceAmount ?? 49;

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

  async function handleSaveDonationQr(file) {
    try {
      await saveDonationQrCode({ file }).unwrap();
      showToast("Donation QR code updated.");
    } catch (error) {
      showToast(error?.data?.message || error?.message || "Couldn't save the donation QR code.", { type: "error" });
    }
  }

  async function handleSaveDonationButton(enabled) {
    try {
      await saveDonationButtonEnabled(enabled).unwrap();
      showToast(`Donate button ${enabled ? "shown" : "hidden"} for users.`);
      return true;
    } catch (error) {
      showToast(error?.data?.message || error?.message || "Couldn't update the Donate button setting.", { type: "error" });
      return false;
    }
  }

  async function handleSaveReportShareSettings(next) {
    try {
      await saveReportShareSettings(next).unwrap();
      showToast(`Report sharing ${next.enabled ? "enabled" : "turned off"} for everyone.`);
      return true;
    } catch (error) {
      showToast(error?.data?.message || error?.message || "Couldn't save the report sharing setting.", { type: "error" });
      return false;
    }
  }

  async function handleSavePaperContributionSettings(nextSettings) {
    try {
      await savePaperContributionSettings(nextSettings).unwrap();
      showToast("Student paper contribution settings updated.");
    } catch (error) {
      showToast(error?.data?.message || error?.message || "Couldn't save student paper contribution settings.", { type: "error" });
    }
  }

  async function handleSavePredictedSettings(nextSettings) {
    try {
      await savePredictedSettings(nextSettings).unwrap();
      showToast("Predicted Questions pricing & controls updated.");
    } catch (error) {
      showToast(
        error?.data?.message || error?.message || "Couldn't save Predicted Questions settings.",
        { type: "error" },
      );
    }
  }

  async function handleSavePredictedQr(payload) {
    try {
      await savePredictedQr(payload).unwrap();
      showToast(payload?.remove ? "Custom UPI QR removed." : "Predicted Questions UPI QR updated.");
      return true;
    } catch (error) {
      showToast(
        error?.data?.message || error?.message || "Couldn't update the Predicted Questions QR code.",
        { type: "error" },
      );
      return false;
    }
  }

  const loading =
    isLoading ||
    contributionLoading ||
    securityLoading ||
    isTiersLoading ||
    isSubjectsLoading ||
    isPacksLoading ||
    isDefaultsLoading;
  const hasError =
    isError || contributionError || securityError || isTiersError || isSubjectsError || isPacksError || isDefaultsError;

  return (
    <div className="flex h-full min-h-0 flex-col text-[12px] leading-snug">
      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2 lg:px-5">
        <div className="mx-auto grid max-w-5xl grid-cols-1 gap-2 lg:grid-cols-2 lg:items-start">
          <PageAccessSettingsCard />
          <SyllabusReportAccessSettingsCard />
        </div>
        <Banner>{hasError ? "Couldn't load settings. Please refresh the page." : null}</Banner>

        {loading ? (
          <div className="flex justify-center py-10">
            <Loader label="Loading settings…" />
          </div>
        ) : (
          <div className="mx-auto flex max-w-5xl flex-col gap-2">
            <PaywallSettingsCard
              settings={settings}
              onSave={handleSavePaywall}
              isSaving={isSavingPaywall}
            />
            <PredictedQuestionsSettingsCard
              settings={predictedSettings}
              onSave={handleSavePredictedSettings}
              isSaving={isSavingPredicted}
              onSaveQr={handleSavePredictedQr}
              isSavingQr={isSavingPredictedQr}
            />
            <PredictedQuestionsManualAccessCard subjects={subjects} />
            <DefaultPricingCard
              currency={CURRENCY}
              initialAmount={pricingDefaults?.baseAmount}
              initialValidityDays={pricingDefaults?.validityDays}
              onApply={handleApplyDefault}
              isApplying={isApplyingDefault}
            />
            <div className="grid grid-cols-1 gap-2 lg:grid-cols-2 lg:items-start">
              <DiscountTiersCard tiers={tiers} onSave={handleSaveTiers} isSaving={isSavingTiers} />
              <SearchCreditPacksCard
                packs={creditPacks}
                creditsPerSubject={creditsPerSubject}
                freeIncludedCredits={freeIncludedCredits}
                reportPaywallEnabled={reportPaywallEnabled}
                reportPriceAmount={reportPriceAmount}
                onSave={handleSaveCreditPacks}
                isSaving={isSavingPacks}
              />
            </div>
            <SecuritySettingsCard
              settings={securitySettings}
              onSave={handleSaveSecurity}
              isSaving={isSavingSecurity}
            />
            <PaperContributionSettingsCard
              settings={contributionSettings}
              onSave={handleSavePaperContributionSettings}
              isSaving={isSavingContributions}
            />
            <ReportShareSettingsCard
              settings={reportShareSettings}
              onSave={handleSaveReportShareSettings}
              isSaving={isSavingReportShare}
            />
            <DonationQrSettingsCard
              qrUrl={settings?.donationQrUrl}
              donationButtonEnabled={settings?.donationButtonEnabled}
              onSave={handleSaveDonationQr}
              isSaving={isSavingDonationQr}
              onSaveButtonVisibility={handleSaveDonationButton}
              isSavingButtonVisibility={isSavingDonationButton}
            />
          </div>
        )}
      </div>
    </div>
  );
}
