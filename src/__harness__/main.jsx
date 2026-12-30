import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import DetailsPage from "../pages/DetailsPage";
import "../styles/tailwind.css";
import "../styles/_buttons.scss";
import "../styles/core/AppLayout.scss";
import "./harness.scss";

// Mirrors the real AppLayout DOM for ROUTES.details (app-layout >
// app-layout__body > app-layout__main > app-layout__scroll--page-footer).
createRoot(document.getElementById("root")).render(
  <MemoryRouter initialEntries={["/details"]}>
    <div className="app-layout flex flex-col bg-slate-50">
      <div className="app-layout__body relative flex min-h-0 min-w-0 flex-1">
        <main className="app-layout__main flex min-h-0 min-w-0 flex-1 flex-col">
          <div className="app-layout__scroll min-h-0 min-w-0 flex-1 app-layout__scroll--page-footer">
            <DetailsPage />
          </div>
        </main>
      </div>
    </div>
  </MemoryRouter>,
);
