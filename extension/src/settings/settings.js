const result = document.getElementById("result");
async function load() {
  document.querySelector(".brand img").src = chrome.runtime.getURL("assets/icon-128.png");
  const response = await fetch(chrome.runtime.getURL("config.json"), { cache: "no-store" });
  if (!response.ok) throw new Error("Run npm run build and reload the dist/extension folder.");
  const bundled = await response.json();
  const saved = await chrome.storage.local.get(["host", "port", "token"]);
  for (const key of ["host", "port", "token"]) document.getElementById(key).value = saved[key] ?? bundled[key];
}
async function reconnect() {
  const stop = await chrome.runtime.sendMessage({ type: "disconnect" });
  if (!stop?.ok) throw new Error(stop?.error?.message || "Disconnect failed");
  const start = await chrome.runtime.sendMessage({ type: "connect" });
  if (!start?.ok) throw new Error(start?.error?.message || "Reconnect failed");
  result.textContent = "Reconnecting. Check connection status in the toolbar popup.";
}
function report(error) { result.textContent = error instanceof Error ? error.message : String(error); }
document.getElementById("save").onclick = async () => {
  try {
    const host = document.getElementById("host").value.trim();
    const port = Number(document.getElementById("port").value);
    const token = document.getElementById("token").value.trim();
    if (!["127.0.0.1", "localhost"].includes(host) || !Number.isInteger(port) || port < 1024 || port > 65535 || token.length < 32 || token.length > 256) throw new Error("Invalid local settings");
    await chrome.storage.local.set({ host, port, token });
    await reconnect();
  } catch (error) { report(error); }
};
document.getElementById("reset").onclick = async () => {
  try {
    await chrome.storage.local.remove(["host", "port", "token"]);
    await load();
    await reconnect();
  } catch (error) { report(error); }
};
load().catch(report);
