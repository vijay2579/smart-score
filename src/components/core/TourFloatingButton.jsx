import { useLocation } from "react-router-dom";
import TakeTourButton from "./TakeTourButton";
import { ROUTES } from "../../routes/paths";
import "../../styles/core/TourFloatingButton.scss";

export default function TourFloatingButton() {
  const { pathname } = useLocation();

  if (pathname === ROUTES.dashboard) {
    return null;
  }

  return <TakeTourButton variant="fab" />;
}
