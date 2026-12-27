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
  plugins: [reactRouter(), emojibase(), routeFileFailure(), localTransfer(backend)],
  resolve: {
    tsconfigPaths: true,
    dedupe: ["react", "react-dom", "@headlessui/react"],
  },
  server: {
    host: "127.0.0.1",
    proxy: {
      "/api": backend,
    },
  },
}));
