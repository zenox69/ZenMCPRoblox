const connectionIds = ["aiChat", "bridge", "upstream", "studio"];
function setConnection(id, connected) {
  const element = document.getElementById(id);
  element.textContent = connected ? "Connected" : "Offline";
  element.classList.toggle("on", Boolean(connected));
}
function paint(state) {
  const status = state.status || {};
  const connections = { aiChat: state.aiChat, bridge: state.authenticated, upstream: status.upstream, studio: status.studio };
  connectionIds.forEach(id => setConnection(id, connections[id]));
  const mode = status.mode || state.mode || "safe";
  const badge = document.getElementById("mode"); badge.textContent = mode.toUpperCase(); badge.className = `mode-pill ${mode}`;
  const toggle = document.getElementById("toggle"); toggle.classList.toggle("edit", mode === "edit");
  toggle.querySelector("strong").textContent = mode === "safe" ? "Enable Edit Mode" : "Return to Safe Mode";
  toggle.querySelector("small").textContent = mode === "safe" ? "Allow approved changes in Studio" : "Writes enabled — click to lock";
  const ready = connections.bridge && connections.upstream && connections.studio;
  const partial = connections.bridge || connections.upstream || connections.studio;
  const dot = document.getElementById("summary-dot"); dot.className = `pulse ${ready ? "ready" : partial ? "" : "offline"}`;
  document.getElementById("summary-title").textContent = ready ? "Ready for Roblox" : connections.bridge && !connections.upstream ? "Waiting for Roblox MCP" : partial ? "Waiting for Studio" : state.bridge ? "Authenticating local bridge" : "Bridge is offline";
  document.getElementById("summary-copy").textContent = ready ? `${status.instances?.length || 1} Studio instance${status.instances?.length === 1 ? "" : "s"} available` : connections.bridge && !connections.upstream ? "Check the backend startup messages in your terminal" : partial ? "Open Studio and check its MCP plugin" : "Check local bridge status and connection settings";
  document.getElementById("error").textContent = state.error || "";
}
async function refresh() { paint(await chrome.runtime.sendMessage({ type: "state" })); }
document.getElementById("connect").onclick = async () => { await chrome.runtime.sendMessage({ type: "connect" }); setTimeout(refresh, 300); };
document.getElementById("disconnect").onclick = async () => { await chrome.runtime.sendMessage({ type: "disconnect" }); await refresh(); };
document.getElementById("toggle").onclick = async event => {
  const button = event.currentTarget; button.disabled = true;
  const current = await chrome.runtime.sendMessage({ type: "state" });
  const response = await chrome.runtime.sendMessage({ type: "mode", mode: (current.status?.mode || current.mode) === "safe" ? "edit" : "safe" });
  if (!response?.ok) document.getElementById("error").textContent = response?.error?.message || "Could not change mode";
  await refresh(); button.disabled = false;
};
document.getElementById("docs").onclick = () => chrome.tabs.create({ url: "https://create.roblox.com/docs/reference/engine" });
document.getElementById("settings").onclick = () => chrome.runtime.openOptionsPage();
chrome.runtime.onMessage.addListener(message => { if (message.type === "zenmcp-state") paint(message.state); });
refresh();
