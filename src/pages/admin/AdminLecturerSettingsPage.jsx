import Loader from "../../components/core/Loader";
import LecturerSettingsCard from "../../components/admin/LecturerSettingsCard";
import { useToast } from "../../context/ToastContext";
import {
  useGetAdminLecturerRoyaltiesQuery,
  useGetLecturerSettingsQuery,
  useSaveLecturerSettingsMutation,
} from "../../store/contentApi";
import { BANNER_ERROR } from "../../styles/ui";

function formatMoney(amount, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "INR" }).format(amount);
  } catch {
    return `${currency ?? "INR"} ${Number(amount).toFixed(2)}`;
  }
}

export default function AdminLecturerSettingsPage() {
  const { showToast } = useToast();
  const { data: settings, isLoading, isError } = useGetLecturerSettingsQuery();
  const [saveSettings, { isLoading: isSaving }] = useSaveLecturerSettingsMutation();
  const { data: royalties = [], isLoading: royaltiesLoading } = useGetAdminLecturerRoyaltiesQuery();

  async function handleSave(nextSettings) {
    try {
      await saveSettings(nextSettings).unwrap();
      showToast("Lecturer settings updated.");
    } catch {
      showToast("Couldn't save lecturer settings. Please try again.", { type: "error" });
    }
  }

  return (
    <div className="mx-auto max-w-5xl p-5 lg:p-6">
      <div className="mb-4">
        <h1 className="text-xl font-bold text-slate-900">Lecturer settings</h1>
        <p className="mt-1 text-sm text-slate-500">
          Configure the lecturer answers feature: workflow limits, subject access, points, royalty, badges, and loyalty.
        </p>
      </div>

      {isError ? <p className={BANNER_ERROR}>Couldn't load lecturer settings. Please refresh the page.</p> : null}

      {isLoading ? (
        <div className="mt-10 flex justify-center">
          <Loader label="Loading lecturer settings…" />
        </div>
      ) : (
        <LecturerSettingsCard settings={settings} onSave={handleSave} isSaving={isSaving} />
      )}

      <section className="mt-6">
        <h2 className="text-sm font-bold text-slate-900">Recent royalty payouts (per view)</h2>
        <p className="mt-1 text-xs text-slate-500">
          Each row is logged when a paid student views a published lecturer answer for the first time.
        </p>
        {royaltiesLoading ? (
          <div className="mt-4 flex justify-center">
            <Loader label="Loading royalties…" />
          </div>
        ) : royalties.length === 0 ? (
          <p className="mt-4 text-sm text-slate-500">No royalty events yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-xl border border-slate-200">
            <table className="min-w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
                <tr>
                  <th className="px-4 py-2">Date</th>
                  <th className="px-4 py-2">Lecturer</th>
                  <th className="px-4 py-2">Amount</th>
                </tr>
              </thead>
              <tbody>
                {royalties.map((row) => (
                  <tr key={row.id} className="border-t border-slate-100">
                    <td className="px-4 py-2 text-slate-600">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-2 font-medium text-slate-800">{row.lecturerName}</td>
                    <td className="px-4 py-2 font-semibold text-emerald-700">
                      {formatMoney(row.amount, row.currency)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
