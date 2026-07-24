import ModelPapersBulkCard from "../../components/admin/ModelPapersBulkCard";
import PredictionReportsBulkCard from "../../components/admin/PredictionReportsBulkCard";

export default function AdminAiToolsPage() {
  return (
    <div className="mx-auto max-w-5xl p-6 lg:p-8">
      <PredictionReportsBulkCard />
      <ModelPapersBulkCard />
    </div>
  );
}
