import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";
import path from "node:path";

const r = (p) => fileURLToPath(new URL(p, import.meta.url));
const mocks = r("./src/__harness__/mocks.jsx");

// Temporary config for cross-device UI testing only.
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: [
      { find: /^(.*)\/context\/AuthContext(\.jsx)?$/, replacement: mocks + "?auth" },
      { find: /^(.*)\/context\/ToastContext(\.jsx)?$/, replacement: mocks + "?toast" },
      { find: /^(.*)\/store\/contentApi(\.js)?$/, replacement: r("./src/__harness__/storeMock.jsx") },
      { find: /^(.*)\/hooks\/useStudentDetailsCatalog(\.js)?$/, replacement: mocks + "?catalog" },
    ],
  },
  css: { preprocessorOptions: { scss: { api: "modern-compiler" } } },
  server: { port: 5199, strictPort: true, host: "127.0.0.1" },
  build: { outDir: path.resolve(r("./dist-harness")) },
});
