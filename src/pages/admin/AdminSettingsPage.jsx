import Loader from "../../components/core/Loader";
import PaywallSettingsCard from "../../components/admin/PaywallSettingsCard";
import { useToast } from "../../context/ToastContext";
import { useGetPaywallSettingsQuery, useSavePaywallSettingsMutation } from "../../store/contentApi";
import { BANNER_ERROR } from "../../styles/ui";

export default function AdminSettingsPage() {
  const { showToast } = useToast();
  const { data: settings, isLoading, isError } = useGetPaywallSettingsQuery();
  const [savePaywallSettings, { isLoading: isSaving }] = useSavePaywallSettingsMutation();

  async function handleSave(nextSettings) {
    try {
      await savePaywallSettings(nextSettings).unwrap();
      showToast("Paywall settings updated.");
    } catch {
      showToast("Couldn't save paywall settings. Please try again.", { type: "error" });
    }
  }

  return (
    <div className="mx-auto max-w-5xl p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure free-preview limits and the payments master switch for the student app.
        </p>
      </div>

      {isError ? <p className={BANNER_ERROR}>Couldn't load settings. Please refresh the page.</p> : null}

      {isLoading ? (
        <div className="mt-10 flex justify-center">
          <Loader label="Loading settings…" />
        </div>
      ) : (
        <PaywallSettingsCard settings={settings} onSave={handleSave} isSaving={isSaving} />
      )}
    </div>
  );
}
