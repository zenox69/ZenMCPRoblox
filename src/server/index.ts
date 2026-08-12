import { LocalBridge } from "../bridge/index.js";
import { ensureConfig } from "../config/index.js";
import { RobloxMcpBackend } from "../upstream/index.js";
import { ZenController } from "./controller.js";

export async function createApplication() {
  const config = await ensureConfig();
  const backend = new RobloxMcpBackend(config.autoInstallPlugin);
  const controller = new ZenController(backend, config.mode, config.requestTimeoutMs);
  const bridge = new LocalBridge(controller, config);
  return { config, backend, controller, bridge };
}

export async function startApplication(): Promise<Awaited<ReturnType<typeof createApplication>>> {
  const app = await createApplication();
  await app.controller.start();
  await app.bridge.start();
  return app;
}
