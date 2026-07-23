import ModelPapersBulkCard from "../../components/admin/ModelPapersBulkCard";
import PredictionReportsBulkCard from "../../components/admin/PredictionReportsBulkCard";

export default function AdminAiToolsPage() {
  return (
    <div className="mx-auto max-w-5xl p-6 lg:p-8">
      <div className="mb-6">
        <h1 className="text-xl font-bold text-slate-900">AI reports</h1>
        <p className="mt-1 max-w-3xl text-sm text-slate-500">
          Bulk-generate or clear Previous Paper Prediction reports and Upcoming Paper Prediction
          shortlists across subjects.
        </p>
      </div>

      <PredictionReportsBulkCard />
      <ModelPapersBulkCard />
    </div>
  );
}
