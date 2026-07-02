import { useState } from "react";
import { Outlet } from "react-router-dom";
import Header from "../components/core/Header";
import Sidebar from "../components/core/Sidebar";

// Main app shell for every authenticated page: a full-width header on
// top, with a persistent left sidebar + routed page content below it.
export default function AppLayout() {
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <div className="flex h-screen flex-col bg-slate-50">
      <Header onToggleSidebar={() => setSidebarOpen((open) => !open)} />
      <div className="flex flex-1 overflow-hidden">
        <Sidebar isOpen={sidebarOpen} onClose={() => setSidebarOpen(false)} />
        <main className="flex-1 overflow-y-auto">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
