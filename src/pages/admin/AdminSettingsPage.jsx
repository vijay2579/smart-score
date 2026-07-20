import Loader from "../../components/core/Loader";
import PaywallSettingsCard from "../../components/admin/PaywallSettingsCard";
import SecuritySettingsCard from "../../components/admin/SecuritySettingsCard";
import ModelPapersBulkCard from "../../components/admin/ModelPapersBulkCard";
import PredictionReportsBulkCard from "../../components/admin/PredictionReportsBulkCard";
import { useToast } from "../../context/ToastContext";
import {
  useGetPaywallSettingsQuery,
  useGetSecuritySettingsQuery,
  useSavePaywallSettingsMutation,
  useSaveSecuritySettingsMutation,
} from "../../store/contentApi";
import { BANNER_ERROR } from "../../styles/ui";

export default function AdminSettingsPage() {
  const { showToast } = useToast();
  const { data: settings, isLoading, isError } = useGetPaywallSettingsQuery();
  const {
    data: securitySettings,
    isLoading: securityLoading,
    isError: securityError,
  } = useGetSecuritySettingsQuery();
  const [savePaywallSettings, { isLoading: isSavingPaywall }] = useSavePaywallSettingsMutation();
  const [saveSecuritySettings, { isLoading: isSavingSecurity }] = useSaveSecuritySettingsMutation();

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

  const loading = isLoading || securityLoading;
  const hasError = isError || securityError;

  return (
    <div className="mx-auto max-w-5xl p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Settings</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Configure free-preview limits, payments, login device caps, and admin bulk tools for Prediction Analysis
          and Predicted Exam Paper.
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
          <SecuritySettingsCard
            settings={securitySettings}
            onSave={handleSaveSecurity}
            isSaving={isSavingSecurity}
            className="mb-5"
          />
        </>
      )}

      <PredictionReportsBulkCard />
      <ModelPapersBulkCard />
    </div>
  );
}
