const state = { aiChat: false, bridge: false, authenticated: false, mode: "safe", status: null, error: null };
const pending = new Map();
const aiChatTabs = new Set();
const RECONNECT_ALARM = "zenmcp-reconnect";
let socket;
let reconnectTimer;
let heartbeatTimer;
let autoConnect = true;
let connecting;

async function getConfig() {
  await chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
  const bundled = await fetch(chrome.runtime.getURL("config.json")).then(response => response.json());
  const saved = await chrome.storage.local.get(["host", "port", "token"]);
  const config = { host: saved.host || bundled.host, port: Number(saved.port || bundled.port), token: saved.token || bundled.token };
  if (!["127.0.0.1", "localhost"].includes(config.host) || !Number.isInteger(config.port) || config.port < 1024 || config.port > 65535) throw new Error("Invalid loopback settings");
  return config;
}

function publish() { chrome.runtime.sendMessage({ type: "zenmcp-state", state }).catch(() => {}); }
function setOffline(message = "Bridge offline — run npm run start in ZenMCPRoblox") {
  state.bridge = false; state.authenticated = false; state.status = null; state.error = message; publish();
}
function scheduleReconnect(delay = 2000) {
  clearTimeout(reconnectTimer);
  if (autoConnect) reconnectTimer = setTimeout(() => void connect(), delay);
}

async function connect() {
  if (!autoConnect) return;
  if (!heartbeatTimer) startHeartbeat();
  if (socket && socket.readyState <= WebSocket.OPEN) return;
  if (connecting) return connecting;
  connecting = (async () => {
    const config = await getConfig();
    const candidate = new WebSocket(`ws://${config.host}:${config.port}/bridge`);
    socket = candidate;
    candidate.onopen = () => {
      if (socket !== candidate) return;
      state.bridge = true; state.error = null;
      candidate.send(JSON.stringify({ v: 1, type: "auth", token: config.token })); publish();
    };
    candidate.onmessage = event => {
      if (socket !== candidate) return;
      let message;
      try { message = JSON.parse(event.data); } catch { return; }
      if (message.type === "authenticated") { state.authenticated = true; state.error = null; }
      if (message.type === "status") { state.status = message.status; state.mode = message.status.mode; }
      if (message.type === "response") { const handler = pending.get(message.id); if (handler) { pending.delete(message.id); handler(message); } }
      publish();
    };
    candidate.onerror = () => {
      if (socket === candidate) setOffline();
    };
    candidate.onclose = () => {
      if (socket !== candidate) return;
      socket = undefined; setOffline();
      for (const resolve of pending.values()) resolve({ ok: false, error: { code: "DISCONNECTED", message: "Bridge disconnected" } });
      pending.clear(); scheduleReconnect();
    };
  })().finally(() => { connecting = undefined; });
  return connecting;
}

async function enableConnection() {
  autoConnect = true;
  await chrome.storage.local.set({ autoConnect: true });
  await connect();
}

async function disconnect() {
  autoConnect = false; await chrome.storage.local.set({ autoConnect: false });
  clearTimeout(reconnectTimer); clearInterval(heartbeatTimer); heartbeatTimer = undefined;
  for (const resolve of pending.values()) resolve({ ok: false, error: { code: "DISCONNECTED", message: "Disconnected by user; in-flight operation may continue" } });
  pending.clear();
  socket?.close(1000, "user disconnected"); socket = undefined;
  setOffline("Disconnected by user");
}

async function waitForAuthentication(timeoutMs = 3000) {
  if (state.authenticated && socket?.readyState === WebSocket.OPEN) return true;
  await connect();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (state.authenticated && socket?.readyState === WebSocket.OPEN) return true;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  return false;
}

async function request(payload) {
  if (!await waitForAuthentication()) return { ok: false, error: { code: "DISCONNECTED", message: "Bridge offline. Run npm run start in ZenMCPRoblox, then retry." } };
  return await new Promise(resolve => {
    pending.set(payload.id, resolve); socket.send(JSON.stringify(payload));
    setTimeout(() => { if (pending.delete(payload.id)) resolve({ ok: false, error: { code: "TIMEOUT", message: "Bridge request timed out" } }); }, 125000);
  });
}

async function refreshStatus() {
  if (!autoConnect) return;
  if (!state.authenticated) { await connect(); return; }
  const response = await request({ v: 1, type: "request", id: crypto.randomUUID(), method: "status", params: {} });
  if (response.ok) { state.status = response.result; state.mode = response.result.mode; publish(); }
}

async function setMode(mode) {
  const response = await request({ v: 1, type: "request", id: crypto.randomUUID(), method: "mode/set", params: { mode } });
  if (response.ok) {
    state.mode = response.result.mode;
    if (state.status) state.status = { ...state.status, mode: response.result.mode };
    state.error = null; publish();
  } else {
    state.error = response.error?.message || "Could not change mode"; publish();
  }
  return response;
}

function startHeartbeat() {
  clearInterval(heartbeatTimer);
  heartbeatTimer = setInterval(() => {
    if (state.authenticated && socket?.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ v: 1, type: "heartbeat", at: Date.now() }));
    else if (autoConnect) void connect();
  }, 20000);
}

chrome.runtime.onConnect.addListener(port => {
  if (port.name !== "zenmcp-webchat" || !port.sender.tab?.id) return;
  const id = port.sender.tab.id; aiChatTabs.add(id); state.aiChat = true; publish(); if (autoConnect) void connect();
  port.onDisconnect.addListener(() => { aiChatTabs.delete(id); state.aiChat = aiChatTabs.size > 0; publish(); });
});

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message?.type === "connect") { enableConnection().then(() => sendResponse({ ok: true })); return true; }
  if (message?.type === "disconnect") { disconnect().then(() => sendResponse({ ok: true })); return true; }
  if (message?.type === "presence") { if (sender.tab?.id) { aiChatTabs.add(sender.tab.id); state.aiChat = true; } if (autoConnect) void connect(); sendResponse({ ok: true }); return; }
  if (message?.type === "state") { if (autoConnect && !state.authenticated) void connect(); sendResponse(state); return; }
  if (message?.type === "panel-position-get" && sender.tab && /^panelPosition:[a-z]+$/.test(message.key)) { chrome.storage.local.get(message.key).then(sendResponse); return true; }
  if (message?.type === "panel-position-set" && sender.tab && /^panelPosition:[a-z]+$/.test(message.key)) { chrome.storage.local.set({ [message.key]: message.value }).then(() => sendResponse({ ok: true })); return true; }
  if (message?.type === "bridge-request") {
    if (!sender.tab || !["tools/list", "tools/call"].includes(message.payload?.method)) { sendResponse({ ok: false, error: { code: "FORBIDDEN", message: "Unapproved content request" } }); return; }
    request(message.payload).then(sendResponse); return true;
  }
  if (message?.type === "mode" && !sender.tab) { setMode(message.mode).then(sendResponse); return true; }
});

chrome.alarms.onAlarm.addListener(alarm => { if (alarm.name === RECONNECT_ALARM) void refreshStatus(); });
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create(RECONNECT_ALARM, { periodInMinutes: 1 }); void connect(); });
chrome.runtime.onStartup.addListener(() => { chrome.alarms.create(RECONNECT_ALARM, { periodInMinutes: 1 }); void connect(); });

chrome.alarms.create(RECONNECT_ALARM, { periodInMinutes: 1 });
void chrome.storage.local.get("autoConnect").then(saved => { autoConnect = saved.autoConnect !== false; if (autoConnect) void connect(); });
startHeartbeat();
