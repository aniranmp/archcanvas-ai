import { bindings, defineConfig, triggers } from "cf/config";
import * as entrypoint from "./src/index.ts" with { type: "cf-worker" };

export default defineConfig({
  worker: {
    name: "archcanvas-ai-bot",
    entrypoint,
    compatibilityDate: "2026-12-27",
    triggers: [triggers.scheduled({ schedule: "30 * * * *" })],
    env: {
      AI: bindings.ai(),
    },
  },
});
