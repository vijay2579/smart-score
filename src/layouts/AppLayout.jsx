import { useState } from "react";
import { Outlet, useLocation } from "react-router-dom";
import GlobalFilterBar from "../components/core/GlobalFilterBar";
import Header from "../components/core/Header";
import Sidebar from "../components/core/Sidebar";
import useSidebarCollapsed from "../hooks/useSidebarCollapsed";
import { showsGlobalFilterBar } from "../utils/filterBarRoutes";

// Main app shell for every authenticated page: a full-width header on
// top, with a persistent left sidebar + routed page content below it.
export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const { collapsed: sidebarCollapsed, toggleCollapsed: toggleSidebarCollapsed } = useSidebarCollapsed();
  const { pathname } = useLocation();
  const showFilterBar = showsGlobalFilterBar(pathname);

  return (
    <div className="flex h-screen flex-col overflow-x-hidden bg-slate-50">
      <Header onToggleSidebar={() => setSidebarOpen((open) => !open)} />
      <div className="relative flex min-h-0 min-w-0 w-full flex-1 overflow-x-clip overflow-hidden">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapsed}
        />
        <main className="flex min-h-0 min-w-0 w-full flex-1 flex-col overflow-hidden">
          {showFilterBar && <GlobalFilterBar />}
          <div className="min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
