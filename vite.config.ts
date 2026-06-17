import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import webExtension from "vite-plugin-web-extension";
import { viteStaticCopy } from "vite-plugin-static-copy";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    webExtension({
      manifest: "./manifest.json",
      watchFilePaths: ["src/**/*", "manifest.json"],
    }),
    viteStaticCopy({
      targets: [{ src: "icons/*", dest: "icons" }],
    }),
  ],
});
