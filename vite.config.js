import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import process from "node:process";
import { assertStagingSupabaseConfig } from "./scripts/lib/supabase-target.mjs";

export default defineConfig(({ mode }) => {
  // Protected process inputs take precedence over the inherited tracked .env.
  // Refuse to serve or bundle a client for any unauthorized Supabase project.
  assertStagingSupabaseConfig({ ...loadEnv(mode, process.cwd(), "VITE_"), ...process.env });

  return {
    plugins: [react(), tailwindcss()],
    server: { host: true, allowedHosts: true },
    preview: { host: true, port: 8080, allowedHosts: true },
  };
});
