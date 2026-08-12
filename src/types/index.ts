export type Mode = "safe" | "edit";
export type Risk = "read" | "write" | "destructive";

export interface ToolDescriptor {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
  annotations?: { readOnlyHint?: boolean; destructiveHint?: boolean };
}

export interface ToolCallResult {
  content: Array<{ type: string; text?: string; [key: string]: unknown }>;
  isError?: boolean;
  [key: string]: unknown;
}

export interface ToolBackend {
  connect(): Promise<void>;
  close(): Promise<void>;
  listTools(): Promise<ToolDescriptor[]>;
  callTool(name: string, args: Record<string, unknown>, timeoutMs?: number): Promise<ToolCallResult>;
  readonly connected: boolean;
}

export interface ZenStatus {
  bridge: boolean;
  controller: boolean;
  upstream: boolean;
  extension: boolean;
  studio: boolean;
  mode: Mode;
  instances: unknown[];
}
