import DashboardHero from "../components/dashboard/DashboardHero";
import { PAGE_SHELL } from "../styles/ui";
import "../styles/component/Dashboard.scss";

export default function DashboardPage() {
  return (
    <div className={`dashboard ${PAGE_SHELL}`}>
      <DashboardHero />
    </div>
  );
}
