/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(), 
  ],
  base: "/",
  // Only this public address belongs in the browser. In particular the
  // legacy VITE_NASA_API_KEY is for the Node prebuild step alone.
  envPrefix: "VITE_CAMPUS_ONLINE_URL",
  build: {
    // read by copy-404.js to start the campus's code early on /cmu and
    // /derby (then deleted, so it isn't published)
    manifest: true,
  },
  test: {
    // Some suites (physics sims, chess) run for seconds; on a busy CI runner
    // vitest's 5 s default can time them out and block a deploy.
    testTimeout: 30000,
  },
});
