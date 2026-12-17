import { createRoot } from "react-dom/client";
import AdminUsersPage from "../pages/admin/AdminUsersPage";
import "../styles/tailwind.css";
import "../styles/_buttons.scss";
createRoot(document.getElementById("root")).render(
  <div style={{ height: "100vh", display: "flex" }}><AdminUsersPage /></div>,
);
