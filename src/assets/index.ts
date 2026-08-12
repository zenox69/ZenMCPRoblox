const ASSET_TOOL = /(asset|decal|mesh|audio|image|upload|import)/i;
const ROBLOX_HOST = /(^|\.)(roblox\.com|rbxcdn\.com)$/i;

export function validateAssetArguments(toolName: string, args: Record<string, unknown>): void {
  if (!ASSET_TOOL.test(toolName)) return;
  visit(args);
}

function visit(value: unknown): void {
  if (typeof value === "string") { validateString(value); return; }
  if (Array.isArray(value)) { for (const item of value) visit(item); return; }
  if (value && typeof value === "object") for (const item of Object.values(value as Record<string, unknown>)) visit(item);
}

function validateString(value: string): void {
  if (/file:\/\/|(?:^|[\\/])\.\.(?:[\\/]|$)|^[a-z]:[\\/]|^\\\\/i.test(value)) {
    throw new Error("Asset request contains a forbidden local or traversal path");
  }
  if (!/^https?:\/\//i.test(value)) return;
  const url = new URL(value);
  if (url.protocol !== "https:") throw new Error("Asset URLs must use HTTPS");
  if (!ROBLOX_HOST.test(url.hostname)) throw new Error(`Asset URL host is not approved: ${url.hostname}`);
}
