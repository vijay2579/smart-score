import Loader from "../../components/core/Loader";
import {
  useGetAdminLecturersQuery,
  useUpdateAdminLecturerMutation,
} from "../../store/contentApi";
import { useToast } from "../../context/ToastContext";
import { BANNER_ERROR } from "../../styles/ui";

const STATUS_OPTIONS = [
  { id: "pending", label: "Pending" },
  { id: "active", label: "Active" },
  { id: "suspended", label: "Suspended" },
];

export default function AdminLecturersPage() {
  const { showToast } = useToast();
  const { data: lecturers = [], isLoading, isError } = useGetAdminLecturersQuery();
  const [updateLecturer, { isLoading: updating }] = useUpdateAdminLecturerMutation();

  async function handleVerify(userId, isVerified) {
    try {
      await updateLecturer({ userId, isVerified }).unwrap();
      showToast(isVerified ? "Lecturer verified." : "Verification removed.");
    } catch {
      showToast("Couldn't update lecturer.", { type: "error" });
    }
  }

  async function handleStatusChange(userId, status) {
    try {
      await updateLecturer({ userId, status }).unwrap();
      showToast("Lecturer status updated.");
    } catch {
      showToast("Couldn't update status.", { type: "error" });
    }
  }

  return (
    <div className="mx-auto max-w-5xl p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">Lecturers</h1>
        <p className="mt-1 text-sm text-slate-500">
          Review self-registered lecturers. Verify accounts before they can submit or review answers.
        </p>
      </div>

      {isError ? <p className={BANNER_ERROR}>Couldn't load lecturers.</p> : null}

      {isLoading ? (
        <Loader label="Loading lecturers…" />
      ) : lecturers.length === 0 ? (
        <p className="text-sm text-slate-500">No lecturer registrations yet.</p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase text-slate-500">
              <tr>
                <th className="px-4 py-2">Name</th>
                <th className="px-4 py-2">College</th>
                <th className="px-4 py-2">Branch</th>
                <th className="px-4 py-2">Subjects</th>
                <th className="px-4 py-2">Verified</th>
                <th className="px-4 py-2">Status</th>
              </tr>
            </thead>
            <tbody>
              {lecturers.map((lecturer) => (
                <tr key={lecturer.id} className="border-t border-slate-100 align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{lecturer.name}</p>
                    <p className="text-xs text-slate-500">{lecturer.phone ?? "—"}</p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">{lecturer.collegeName}</td>
                  <td className="px-4 py-3 text-slate-600">{lecturer.branchName}</td>
                  <td className="px-4 py-3 text-slate-600">
                    {lecturer.subjects.length === 0
                      ? "—"
                      : lecturer.subjects.map((s) => s.subjectName).join(", ")}
                  </td>
                  <td className="px-4 py-3">
                    <label className="inline-flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        checked={lecturer.isVerified}
                        disabled={updating}
                        onChange={(event) => handleVerify(lecturer.id, event.target.checked)}
                      />
                      {lecturer.isVerified ? "Verified" : "Unverified"}
                    </label>
                  </td>
                  <td className="px-4 py-3">
                    <select
                      className="rounded-lg border border-slate-200 px-2 py-1 text-sm"
                      value={lecturer.status}
                      onChange={(event) => handleStatusChange(lecturer.id, event.target.value)}
                      disabled={updating}
                    >
                      {STATUS_OPTIONS.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
