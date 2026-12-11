import { randomBytes } from "node:crypto";
import { cp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = process.cwd();
const configDir = path.join(root, ".zenmcp");
const configFile = path.join(configDir, "config.json");
await mkdir(configDir, { recursive: true });
let config;
try { config = JSON.parse(await readFile(configFile, "utf8")); }
catch (error) {
  if (error.code !== 'ENOENT') throw error;
  config = { host: "127.0.0.1", port: 39393, token: randomBytes(32).toString("hex"), mode: "safe", requestTimeoutMs: 30000, rateLimitPerMinute: 120, allowedOrigins: [], autoInstallPlugin: true };
  await writeFile(configFile, `${JSON.stringify(config, null, 2)}\n`, { mode: 0o600 });
}
if (!["127.0.0.1", "localhost"].includes(config.host) || typeof config.token !== "string" || config.token.length < 32) throw new Error("Invalid local configuration; run doctor");
const output = path.join(root, "dist", "extension");
await cp(path.join(root, "extension"), output, { recursive: true });
await writeFile(path.join(output, "config.json"), `${JSON.stringify({ host: config.host, port: config.port, token: config.token })}\n`);
console.log(`Extension built: ${output}`);
