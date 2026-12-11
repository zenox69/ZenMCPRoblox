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

export async function startApplication() {
  const app = await createApplication();
  // The bridge is available even if Studio or its upstream server is starting.
  await app.bridge.start();
  let stopped = false;
  let inFlight: Promise<void> | undefined;
  let retry: ReturnType<typeof setTimeout> | undefined;
  const connectBackend = () => {
    if (stopped || inFlight) return;
    inFlight = (async () => {
      try {
        if (!app.backend.connected || app.controller.listTools().length === 0) {
          await app.controller.start();
          console.log(`[✓] Roblox MCP (${app.controller.listTools().length} capabilities)`);
        }
      } catch (error) {
        console.error("[Roblox MCP] Backend startup failed; bridge remains online. Retrying:", error instanceof Error ? error.message : String(error));
        await app.controller.stop().catch(() => {});
      }
    })().finally(() => {
      inFlight = undefined;
      if (!stopped) retry = setTimeout(connectBackend, 5000);
    });
  };
  connectBackend();
  return {
    ...app,
    stop: async () => {
      stopped = true;
      clearTimeout(retry);
      await app.bridge.stop();
      await app.controller.stop();
      await inFlight?.catch(() => {});
      await app.controller.stop();
    }
  };
}
