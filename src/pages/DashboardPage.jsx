import DashboardOverview from "../components/dashboard/DashboardOverview";
import { PAGE_SHELL } from "../styles/ui";
import "../styles/component/Dashboard.scss";
import "../styles/component/DashboardOverview.scss";

export default function DashboardPage() {
  return (
    <div className={`dashboard ${PAGE_SHELL}`}>
      <DashboardOverview />
    </div>
  );
}
