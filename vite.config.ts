import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import { componentTagger } from "lovable-tagger";

export default defineConfig(({ mode }) => ({
  server: {
    host: "0.0.0.0",
    port: 8080,
    hmr: { overlay: false },
    headers: {
      "Cross-Origin-Opener-Policy": "same-origin",
      "Cross-Origin-Embedder-Policy": "credentialless",
    },
  },
  plugins: [react(), mode === "development" && componentTagger()].filter(Boolean),
  // The background-removal package resolves its model manifest at runtime.
  // Keeping it out of Vite's dependency pre-bundle prevents an old cached
  // package version from continuing to request /models/isnet_quint8 after an
  // upgrade/downgrade.
  optimizeDeps: {
    exclude: ["@imgly/background-removal"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
