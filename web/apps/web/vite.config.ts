import { reactRouter } from "@react-router/dev/vite";
import { defineConfig } from "vite";
import { emojibase } from "./emojibase";
import { localTransfer } from "./local-transfer";
import { routeFileFailure } from "./route-file-failure";

/** The Go server that answers during development: `make run`'s, or another's (README, the frontend's section). */
const backend = process.env.NERVE_DEV_API_URL ?? "http://127.0.0.1:8080";

export default defineConfig(() => ({
  build: {
    assetsInlineLimit: 0,
  },
  plugins: [
    {
      name: "connection-documents",
      configureServer(server) {
        server.middlewares.use((request, response, next) => {
          const path = request.url?.split("?")[0];
          if (path === "/settings/connections" || path === "/settings/connections/authorize") {
            response.setHeader("Referrer-Policy", "no-referrer");
            response.setHeader("X-Frame-Options", "DENY");
            response.setHeader("Cache-Control", "no-store");
            response.setHeader(
              "Content-Security-Policy",
              "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
            );
          }
          next();
        });
      },
    },
    reactRouter(),
    emojibase(),
    routeFileFailure(),
    localTransfer(backend),
  ],
  resolve: {
    tsconfigPaths: true,
    dedupe: ["react", "react-dom", "@headlessui/react"],
  },
  server: {
    host: "127.0.0.1",
    proxy: {
      "/.well-known": backend,
      "/api": backend,
    },
  },
}));
