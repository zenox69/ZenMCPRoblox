import { parseTextJson } from "../context/index.js";
import type { ToolBackend } from "../types/index.js";

export class StudioInstanceManager {
  constructor(private readonly backend: ToolBackend) {}

  async list(): Promise<unknown[]> {
    if (!this.backend.connected) return [];
    const parsed = parseTextJson(await this.backend.callTool("get_connected_instances", {}, 5000));
    if (Array.isArray(parsed)) return parsed;
    if (parsed && typeof parsed === "object") {
      const value = (parsed as Record<string, unknown>).instances;
      return Array.isArray(value) ? value : [parsed];
    }
    return [];
  }
}
