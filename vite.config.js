import react from "@vitejs/plugin-react";
import { viteSingleFile } from "vite-plugin-singlefile";
import { api } from "./server.mjs";
import { readFileSync } from "node:fs";

export default {
  // Runtime data is served by the private host only, never copied into offline exports or iOS builds.
  build: { copyPublicDir: false },
  server: {
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/.pglite/**",
        "**/__cursor/assets/**",
      ],
    },
  },
  plugins: [
    react(),
    viteSingleFile(),
    {
      name: "meridian-api",
      // Keep the atlas notices in the single-file build, including offline copies.
      transformIndexHtml(html) {
        const licenses = [
          "world-atlas",
          "d3-geo",
          "d3-array",
          "internmap",
          "topojson-client",
        ].map(
          (name) =>
            `${name}\n${readFileSync(new URL(`./node_modules/${name}/LICENSE`, import.meta.url), "utf8")}`,
        );
        return html.replace(
          "</body>",
          `<!--\n${licenses.join("\n")}\n-->\n</body>`,
        );
      },
      generateBundle() {
        for (const fileName of [
          "apple-touch-icon.png",
          "icon-192.png",
          "icon-512.png",
          "manifest.webmanifest",
          "sw.js",
        ]) {
          this.emitFile({
            type: "asset",
            fileName,
            source: readFileSync(
              new URL("./public/" + fileName, import.meta.url),
            ),
          });
        }
      },
      configureServer(server) {
        server.middlewares.use("/__cursor/assets", (_req, res) =>
          res.writeHead(404).end(),
        );
        server.middlewares.use(api);
      },
    },
  ],
};
