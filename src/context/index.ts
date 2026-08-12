import type { ToolCallResult } from "../types/index.js";

export function summarizeResult(result: ToolCallResult, maxChars = 12000): ToolCallResult {
  let remaining = maxChars;
  return {
    ...result,
    content: result.content.map(item => {
      if (typeof item.text !== "string") return item;
      const text = item.text.slice(0, Math.max(remaining, 0));
      remaining -= text.length;
      return { ...item, text: text.length < item.text.length ? `${text}\n…[truncated by ZenMCP]` : text };
    })
  };
}

export function parseTextJson(result: ToolCallResult): unknown {
  const text = result.content.find(item => item.type === "text" && typeof item.text === "string")?.text;
  if (!text) return undefined;
  try { return JSON.parse(text); } catch { return text; }
}
