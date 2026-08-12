import { z } from "zod";

export const PROTOCOL_VERSION = 1;
export const authMessageSchema = z.object({ v: z.literal(1), type: z.literal("auth"), token: z.string().min(32).max(256) }).strict();
export const heartbeatSchema = z.object({ v: z.literal(1), type: z.literal("heartbeat"), at: z.number().optional() }).strict();
export const requestSchema = z.object({
  v: z.literal(1),
  type: z.literal("request"),
  id: z.string().min(1).max(128),
  method: z.enum(["status", "tools/list", "tools/call", "mode/set", "history/list", "rollback"]),
  params: z.record(z.unknown()).default({})
}).strict();

export type BridgeRequest = z.infer<typeof requestSchema>;

export function success(id: string, result: unknown) {
  return { v: PROTOCOL_VERSION, type: "response", id, ok: true, result } as const;
}
export function failure(id: string, code: string, message: string, details?: unknown) {
  return { v: PROTOCOL_VERSION, type: "response", id, ok: false, error: { code, message, details } } as const;
}
