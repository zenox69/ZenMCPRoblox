import { timingSafeEqual } from "node:crypto";
import { createServer, type IncomingMessage, type Server as HttpServer } from "node:http";
import { WebSocketServer, WebSocket } from "ws";
import { z } from "zod";
import type { ZenConfig } from "../config/index.js";
import type { ZenController } from "../server/controller.js";
import { authMessageSchema, failure, heartbeatSchema, requestSchema, success, type BridgeRequest } from "./protocol.js";

const callParams = z.object({ name: z.string().min(1).max(200), arguments: z.record(z.unknown()).default({}) }).strict();
const modeParams = z.object({ mode: z.enum(["safe", "edit"]) }).strict();
const historyParams = z.object({ limit: z.number().int().min(1).max(500).optional() }).strict();
const rollbackParams = z.object({ instance_id: z.string().optional() }).strict();

interface Session { authenticated: boolean; requests: number[]; alive: boolean; mode: "safe" | "edit"; seen: Set<string> }

export class LocalBridge {
  private http?: HttpServer;
  private wss?: WebSocketServer;
  private heartbeat?: NodeJS.Timeout;
  private sessions = new Map<WebSocket, Session>();

  constructor(private readonly controller: ZenController, private readonly config: ZenConfig) {}
  get connectedClients(): number { return [...this.sessions.values()].filter(s => s.authenticated).length; }

  async start(): Promise<void> {
    if (this.http) return;
    if (!["127.0.0.1", "localhost"].includes(this.config.host)) throw new Error("Bridge must bind to loopback");
    this.http = createServer((req, res) => {
      if (req.url === "/health" && req.method === "GET") {
        void this.controller.status(true).then(status => {
          res.writeHead(200, { "content-type": "application/json", "cache-control": "no-store" });
          res.end(JSON.stringify({ bridge: status.bridge, controller: status.controller, upstream: status.upstream, extension: status.extension, studio: status.studio }));
        });
        return;
      }
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not_found" }));
    });
    this.wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
    this.http.on("upgrade", (req, socket, head) => {
      if (req.url !== "/bridge" || !this.validOrigin(req)) { socket.destroy(); return; }
      this.wss!.handleUpgrade(req, socket, head, ws => this.wss!.emit("connection", ws, req));
    });
    this.wss.on("connection", ws => this.accept(ws));
    try {
      await new Promise<void>((resolve, reject) => {
        this.http!.once("error", reject);
        this.http!.listen(this.config.port, this.config.host, resolve);
      });
    } catch (error) {
      await this.stop();
      throw error;
    }
    this.heartbeat = setInterval(() => this.pulse(), 15000);
  }

  async stop(): Promise<void> {
    if (this.heartbeat) clearInterval(this.heartbeat);
    for (const ws of this.sessions.keys()) ws.close(1001, "bridge stopping");
    this.sessions.clear();
    this.controller.extensionConnected = false;
    await new Promise<void>(resolve => this.wss?.close(() => resolve()) ?? resolve());
    await new Promise<void>(resolve => this.http?.close(() => resolve()) ?? resolve());
    this.http = undefined; this.wss = undefined;
  }

  private validOrigin(req: IncomingMessage): boolean {
    const origin = req.headers.origin;
    if (!origin) return process.env.NODE_ENV === "test";
    if (/^chrome-extension:\/\/[a-p]{32}$/.test(origin)) return true;
    return false; // browser page origins are never trusted
  }

  private accept(ws: WebSocket): void {
    const session: Session = { authenticated: false, requests: [], alive: true, mode: "safe", seen: new Set() };
    this.sessions.set(ws, session);
    const authTimer = setTimeout(() => ws.close(4001, "authentication timeout"), 5000);
    ws.on("error", () => { ws.terminate(); });
    ws.on("pong", () => { session.alive = true; });
    ws.on("close", () => {
      clearTimeout(authTimer); this.sessions.delete(ws);
      this.controller.extensionConnected = this.connectedClients > 0;
    });
    ws.on("message", data => {
      void this.onMessage(ws, session, data.toString()).then(authenticated => {
        if (authenticated) clearTimeout(authTimer);
      }).catch(error => { console.error("[bridge] request failed:", error instanceof Error ? error.message : String(error)); ws.close(1011, "bridge request failed"); });
    });
  }

  private async onMessage(ws: WebSocket, session: Session, raw: string): Promise<boolean> {
    let value: unknown;
    try { value = JSON.parse(raw); } catch { ws.send(JSON.stringify(failure("unknown", "INVALID_JSON", "Message must be valid JSON"))); return false; }
    if (!session.authenticated) {
      const parsed = authMessageSchema.safeParse(value);
      if (!parsed.success || !secureEqual(parsed.data.token, this.config.token)) { ws.close(4003, "authentication failed"); return false; }
      session.authenticated = true; this.controller.extensionConnected = true;
      ws.send(JSON.stringify({ v: 1, type: "authenticated" }));
      ws.send(JSON.stringify({ v: 1, type: "status", status: { ...await this.controller.status(true), mode: session.mode } }));
      return true;
    }
    if (heartbeatSchema.safeParse(value).success) { ws.send(JSON.stringify({ v: 1, type: "heartbeat", at: Date.now() })); return true; }
    const parsed = requestSchema.safeParse(value);
    if (!parsed.success) { ws.send(JSON.stringify(failure("unknown", "INVALID_REQUEST", "Request does not match the ZenMCP protocol", parsed.error.flatten()))); return true; }
    if (!this.consumeRate(session)) { ws.send(JSON.stringify(failure(parsed.data.id, "RATE_LIMITED", "Too many requests"))); return true; }
    if (session.seen.has(parsed.data.id) || session.seen.size >= 10000) { ws.send(JSON.stringify(failure(parsed.data.id, "DUPLICATE_OR_SESSION_LIMIT", "Duplicate request or session limit reached; reconnect when idle"))); return true; }
    session.seen.add(parsed.data.id);
    const response = await this.withTimeout(this.dispatch(parsed.data, session), this.config.requestTimeoutMs)
      .then(result => success(parsed.data.id, result))
      .catch(error => failure(parsed.data.id, error instanceof z.ZodError ? "INVALID_PARAMS" : "REQUEST_FAILED", error instanceof Error ? error.message : String(error)));
    ws.send(JSON.stringify(response));
    return true;
  }

  private async dispatch(request: BridgeRequest, session: Session): Promise<unknown> {
    if (request.method === "status") return { ...await this.controller.status(true), mode: session.mode };
    if (request.method === "tools/list") return this.controller.listTools();
    if (request.method === "tools/call") { const p = callParams.parse(request.params); return await this.controller.callTool(p.name, p.arguments, session.mode); }
    if (request.method === "mode/set") { const p = modeParams.parse(request.params); session.mode = p.mode; return { mode: p.mode }; }
    if (request.method === "history/list") { const p = historyParams.parse(request.params); return await this.controller.history.list(p.limit); }
    const p = rollbackParams.parse(request.params); return await this.controller.callTool("zen_rollback", p, session.mode);
  }

  private consumeRate(session: Session): boolean {
    const cutoff = Date.now() - 60000;
    session.requests = session.requests.filter(time => time > cutoff);
    if (session.requests.length >= this.config.rateLimitPerMinute) return false;
    session.requests.push(Date.now()); return true;
  }
  private pulse(): void {
    for (const [ws, session] of this.sessions) {
      if (!session.alive) { ws.terminate(); continue; }
      session.alive = false; ws.ping();
    }
  }
  private async withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: NodeJS.Timeout | undefined;
    return await Promise.race([promise, new Promise<T>((_, reject) => { timer = setTimeout(() => reject(new Error(`Request timed out after ${ms}ms; operation may still be running. Reconcile before retrying`)), ms); })]).finally(() => timer && clearTimeout(timer));
  }
}

function secureEqual(a: string, b: string): boolean {
  const left = Buffer.from(a); const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
