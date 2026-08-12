import { appendFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { PROJECT_ROOT } from "../config/index.js";
import type { Risk } from "../types/index.js";

export interface HistoryEntry {
  id: string;
  timestamp: string;
  tool: string;
  args: Record<string, unknown>;
  risk: Risk;
  ok: boolean;
}

export class ChangeHistory {
  readonly file = path.join(PROJECT_ROOT, ".agent-history", "history.jsonl");

  async record(entry: HistoryEntry): Promise<void> {
    await mkdir(path.dirname(this.file), { recursive: true });
    await appendFile(this.file, `${JSON.stringify(entry)}\n`, "utf8");
  }

  async list(limit = 50): Promise<HistoryEntry[]> {
    try {
      const lines = (await readFile(this.file, "utf8")).trim().split(/\r?\n/).filter(Boolean);
      return lines.slice(-Math.max(1, Math.min(limit, 500))).map(line => JSON.parse(line) as HistoryEntry);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw error;
    }
  }
}
