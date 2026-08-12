const CHANNEL = "zenmcp-chatgpt";
const METHODS = new Set(["status", "tools/list", "tools/call", "history/list", "rollback"]);
let presence;
function connectPresence() {
  try {
    presence = chrome.runtime.connect({ name: "zenmcp-webchat" });
    presence.onDisconnect.addListener(() => setTimeout(connectPresence, 1000));
  } catch { setTimeout(connectPresence, 1000); }
}
function announcePresence() { chrome.runtime.sendMessage({ type: "presence" }).catch(() => {}); }
connectPresence();
announcePresence();
setInterval(announcePresence, 20000);
document.addEventListener("visibilitychange", () => { if (!document.hidden) announcePresence(); });
window.addEventListener("focus", announcePresence);

function validRequest(data) {
  if (!data || typeof data !== "object" || data.channel !== CHANNEL || data.v !== 1 || data.type !== "request") return false;
  if (typeof data.id !== "string" || data.id.length < 1 || data.id.length > 128 || !METHODS.has(data.method)) return false;
  if (!data.params || typeof data.params !== "object" || Array.isArray(data.params)) return false;
  if (data.method === "tools/call") {
    const keys = Object.keys(data.params);
    if (keys.some(key => !["name", "arguments"].includes(key))) return false;
    if (typeof data.params.name !== "string" || !data.params.name || data.params.name.length > 200) return false;
    if (!data.params.arguments || typeof data.params.arguments !== "object" || Array.isArray(data.params.arguments)) return false;
  }
  return true;
}

window.addEventListener("message", async event => {
  if (event.source !== window || event.origin !== location.origin || !validRequest(event.data)) return;
  const { id, method, params } = event.data;
  const response = await chrome.runtime.sendMessage({ type: "bridge-request", payload: { v: 1, type: "request", id, method, params } });
  window.postMessage({ channel: CHANNEL, v: 1, type: "response", id, ...response }, location.origin);
});

window.postMessage({ channel: CHANNEL, v: 1, type: "adapter-ready" }, location.origin);
