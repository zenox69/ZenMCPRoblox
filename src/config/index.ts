import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

const schema = z.object({
  host: z.string().default("127.0.0.1"),
  port: z.number().int().min(1024).max(65535).default(39393),
  token: z.string().min(32),
  mode: z.enum(["safe", "edit"]).default("safe"),
  requestTimeoutMs: z.number().int().min(1000).max(120000).default(30000),
  rateLimitPerMinute: z.number().int().min(1).max(1000).default(120),
  allowedOrigins: z.array(z.string()).default(["https://chatgpt.com", "https://chat.openai.com"]),
  autoInstallPlugin: z.boolean().default(true)
});

export type ZenConfig = z.infer<typeof schema>;
export const PROJECT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
export const CONFIG_DIR = path.join(PROJECT_ROOT, ".zenmcp");
export const CONFIG_FILE = path.join(CONFIG_DIR, "config.json");

export async function ensureConfig(): Promise<ZenConfig> {
  await mkdir(CONFIG_DIR, { recursive: true });
  try {
    return schema.parse(JSON.parse(await readFile(CONFIG_FILE, "utf8")));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    const config = schema.parse({ token: randomBytes(32).toString("hex") });
    await writeFile(CONFIG_FILE, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
    return config;
  }
}

export async function saveConfig(config: ZenConfig): Promise<void> {
  await mkdir(CONFIG_DIR, { recursive: true });
  await writeFile(CONFIG_FILE, `${JSON.stringify(schema.parse(config), null, 2)}\n`, { mode: 0o600 });
}
