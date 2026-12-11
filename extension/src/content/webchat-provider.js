(function startWebChatProvider() {
  "use strict";
  if (window.top !== window) return;
  if (!globalThis.ZenMcpActionParser || !globalThis.ZenMcpProviderProfiles || !globalThis.ZenMcpSessionInstruction) { console.warn("[ZenMCP] Content-script dependencies missing; reload the extension and refresh the page."); return; }
  const profile = globalThis.ZenMcpProviderProfiles.resolve(location.hostname);
  if (!profile) return;
  const state = { active: false, busy: false, steps: 0, prefix: "", processed: new Set(), observer: null, settleTimer: null, starting: false, pollTimer: null, candidate: "", candidateAt: 0 };
  const MAX_STEPS = 30;
  const POSITION_KEY = `panelPosition:${profile.id}`;
  let bar;
  let drag;

  function isVisible(element) {
    if (!(element instanceof Element) || element.closest("#zenmcp-webchat-bar")) return false;
    const style = getComputedStyle(element);
    return style.display !== "none" && style.visibility !== "hidden" && element.getClientRects().length > 0;
  }
  function queryFirst(selectors) {
    for (const selector of selectors) {
      try {
        const candidates = [...document.querySelectorAll(selector)].filter(isVisible).sort((left, right) => right.getBoundingClientRect().bottom - left.getBoundingClientRect().bottom);
        if (candidates[0]) return candidates[0];
      } catch { /* stale site selector */ }
    }
    return null;
  }
  function queryAll(selectors) {
    const found = new Set();
    for (const selector of selectors) {
      try { document.querySelectorAll(selector).forEach(element => found.add(element)); } catch { /* stale site selector */ }
    }
    return [...found];
  }
  function mount() {
    if (document.getElementById("zenmcp-webchat-bar")) return;
    if (!document.body) return;
    // Build with DOM APIs so restrictive page policies cannot block innerHTML.
    function el(tag, attrs = {}, text = "") {
      const node = document.createElement(tag);
      for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
      if (text) node.textContent = text;
      return node;
    }
    bar = el("section", { id: "zenmcp-webchat-bar" });
    const header = el("header");
    const brand = el("span", { class: "zen-brand" });
    const brandText = el("span");
    brandText.append(el("strong", {}, "ZenMCPRoblox"), el("small", {}, profile.name + " · drag to move"));
    brand.append(el("img", { class: "zen-logo", src: chrome.runtime.getURL("assets/icon-128.png"), alt: "" }), brandText);
    const controls = el("span", { class: "zen-tools" });
    controls.append(el("span", { class: "zen-state" }, state.active ? "Session active" : "Idle"), el("button", { "data-zen": "minimize", class: "icon", title: "Minimize", type: "button" }, "−"));
    header.append(brand, controls);
    const body = el("div", { class: "zen-body" });
    const actions = el("div", { class: "zen-actions" });
    actions.append(el("button", { "data-zen": "start", type: "button" }, "Start session"), el("button", { "data-zen": "stop", class: "secondary", type: "button" }, "Stop"));
    const docs = el("a", { class: "zen-docs", href: "https://create.roblox.com/docs/reference/engine", target: "_blank", rel: "noopener noreferrer" }, "Roblox Engine documentation ");
    docs.append(el("span", {}, "↗"));
    const note = el("p", { class: "zen-note" });
    note.append(el("span"), document.createTextNode("Strict structured actions only · page prose is ignored"));
    body.append(actions, docs, note);
    bar.append(header, body);
    document.body.appendChild(bar);
    toggleButtons();
    bar.querySelector('[data-zen="start"]').addEventListener("click", () => void begin());
    bar.querySelector('[data-zen="stop"]').addEventListener("click", stop);
    bar.querySelector('[data-zen="minimize"]').addEventListener("click", event => { bar.classList.toggle("minimized"); event.currentTarget.textContent = bar.classList.contains("minimized") ? "+" : "−"; requestAnimationFrame(() => { const rect = bar.getBoundingClientRect(); placePanel(rect.left, rect.top); }); });
    enableDragging(bar.querySelector("header"));
    void restorePosition().catch(error => console.warn("[ZenMCP] Panel position unavailable:", error?.message));
  }
  function enableDragging(handle) {
    handle.addEventListener("pointerdown", event => {
      if (event.button !== 0 || event.target.closest("button, a")) return;
      const rect = bar.getBoundingClientRect();
      drag = { pointerId: event.pointerId, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top };
      bar.style.left = `${rect.left}px`; bar.style.top = `${rect.top}px`; bar.style.right = "auto"; bar.style.bottom = "auto";
      bar.classList.add("dragging"); handle.setPointerCapture(event.pointerId); event.preventDefault();
    });
    handle.addEventListener("pointermove", event => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      placePanel(event.clientX - drag.offsetX, event.clientY - drag.offsetY);
    });
    const finish = event => {
      if (!drag || drag.pointerId !== event.pointerId) return;
      drag = null; bar.classList.remove("dragging");
      const rect = bar.getBoundingClientRect();
      void chrome.runtime.sendMessage({ type: "panel-position-set", key: POSITION_KEY, value: { left: Math.round(rect.left), top: Math.round(rect.top) } });
    };
    handle.addEventListener("pointerup", finish); handle.addEventListener("pointercancel", finish);

  }
  function placePanel(left, top) {
    const margin = 8; const width = bar.offsetWidth; const height = bar.offsetHeight;
    bar.style.left = `${Math.max(margin, Math.min(left, innerWidth - width - margin))}px`;
    bar.style.top = `${Math.max(margin, Math.min(top, innerHeight - height - margin))}px`;
    bar.style.right = "auto"; bar.style.bottom = "auto";
  }
  async function restorePosition() {
    const saved = (await chrome.runtime.sendMessage({ type: "panel-position-get", key: POSITION_KEY }))?.[POSITION_KEY];
    if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) placePanel(saved.left, saved.top);
  }
  async function begin() {
    if (state.active || state.starting) return;
    state.starting = true; toggleButtons(); setStatus("Connecting…");
    const listing = await bridgeRequest("tools/list", {});
    state.starting = false; toggleButtons();
    if (!listing.ok) { setStatus(listing.error?.message || "Bridge offline"); return; }
    const tools = Array.isArray(listing.result) ? listing.result : [];
    if (!tools.length) { setStatus("No MCP tools discovered"); return; }
    state.active = true; state.steps = 0; state.prefix = crypto.randomUUID(); state.processed.clear(); state.candidate = ""; state.candidateAt = 0; toggleButtons(); observe();
    const catalogue = tools.map(tool => ({ name: tool.name, description: tool.description || "", inputSchema: tool.inputSchema || { type: "object" }, readOnly: tool.annotations?.readOnlyHint === true }));
    try {
      await sendMessage(globalThis.ZenMcpSessionInstruction.build(catalogue, { prefix: state.prefix, provider: profile.name }));
      setStatus("Session active", true);
    } catch (error) { stop(); setStatus(error instanceof Error ? error.message : String(error)); }
  }
  function stop() {
    state.active = false; state.prefix = ""; state.busy = false; clearTimeout(state.settleTimer); state.settleTimer = null; clearInterval(state.pollTimer); state.pollTimer = null; state.observer?.disconnect(); state.observer = null; toggleButtons(); setStatus("Stopped");
  }
  function observe() {
    state.observer?.disconnect(); state.observer = new MutationObserver(scheduleScan);
    state.observer.observe(document.body, { childList: true, subtree: true, characterData: true });
    clearInterval(state.pollTimer); state.pollTimer = setInterval(scheduleScan, 1200); scheduleScan();
  }
  function scheduleScan() {
    if (!state.active || state.busy || state.settleTimer !== null) return;
    state.settleTimer = setTimeout(() => {
      state.settleTimer = null;
      void scan().catch(error => { state.busy = false; setStatus(error?.message || "Reply detection failed"); });
    }, 900);
  }
  async function scan() {
    if (!state.active || state.busy || generationInProgress()) return;
    const messages = queryAll(profile.assistant);
    // Inspect reply containers, including the actual text inside code blocks.
    // Never scan the page body, user messages or composer.
    for (const message of messages.reverse()) {
      if (message.closest('[data-message-author-role="user"], [hidden], [aria-hidden="true"]')) continue;
      const blocks = [...message.querySelectorAll("pre code, pre")];
      const rendered = [...blocks.map(block => block.textContent || ""), message.innerText || "", message.textContent || ""];
      for (const text of rendered) {
        for (const action of globalThis.ZenMcpActionParser.parse(text)) {
          if (!state.active || !action.id.startsWith(`${state.prefix}:`) || state.processed.has(action.id)) continue;
          const candidate = JSON.stringify(action);
          if (state.candidate !== candidate) {
            state.candidate = candidate; state.candidateAt = Date.now(); scheduleScan(); return;
          }
          if (Date.now() - state.candidateAt < 600) { scheduleScan(); return; }
          state.candidate = ""; state.processed.add(action.id); await execute(action); return;
        }
      }
    }
  }
  async function execute(action) {
    if (++state.steps > MAX_STEPS) { stop(); setStatus("Stopped: 30-step safety limit"); return; }
    const sessionPrefix = state.prefix;
    state.busy = true; setStatus(`Running ${action.params.name}…`, true);
    const response = await bridgeRequest("tools/call", action.params, action.id);
    if (!state.active || state.prefix !== sessionPrefix) return;
    const envelope = response.ok ? { v: 1, id: action.id, ok: true, result: response.result } : { v: 1, id: action.id, ok: false, error: response.error || { code: "UNKNOWN", message: "Tool failed" } };
    const feedback = `<zenmcp-result>\n${JSON.stringify(envelope)}\n</zenmcp-result>\nContinue the task. Emit another zenmcp-action only if another tool call is required; otherwise answer the user normally.`;
    try { await sendMessage(feedback, sessionPrefix); if (!state.active || state.prefix !== sessionPrefix) return; setStatus(`Waiting for ${profile.name}…`, true); }
    catch (error) { stop(); setStatus(error instanceof Error ? error.message : String(error)); return; }
    state.busy = false; scheduleScan();
  }
  async function sendMessage(text, prefix = state.prefix) {
    const composer = await waitFor(profile.composer, `${profile.name} composer was not found`);
    if (!state.active || state.prefix !== prefix) return;
    const existing = composer.value ?? composer.textContent ?? "";
    if (existing.trim()) throw new Error("Composer contains unsent text; clear it before continuing ZenMCP");
    writeComposer(composer, text);
    const send = await waitForSend();
    if (state.active && state.prefix === prefix) send.click();
  }
  function writeComposer(composer, text) {
    composer.focus();
    if (composer instanceof HTMLTextAreaElement || composer instanceof HTMLInputElement) {
      const proto = composer instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value")?.set?.call(composer, text);
      composer.dispatchEvent(new Event("input", { bubbles: true, composed: true }));
      composer.dispatchEvent(new Event("change", { bubbles: true, composed: true }));
      return;
    }
    const selection = getSelection();
    const range = document.createRange(); range.selectNodeContents(composer);
    selection?.removeAllRanges(); selection?.addRange(range);
    const inserted = document.execCommand("insertText", false, text);
    if (!inserted) composer.replaceChildren(document.createTextNode(text));
    composer.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertText", data: text }));
  }
  function iconButton(iconName) {
    if (!iconName) return null;
    const icons = [...document.querySelectorAll(`mat-icon[fonticon="${iconName}"], mat-icon`)];
    const icon = icons.find(element => isVisible(element) && (element.getAttribute("fonticon") === iconName || element.textContent?.trim() === iconName));
    return icon?.closest("button") || null;
  }
  function sendControl() { return iconButton(profile.sendIcon) || queryFirst(profile.send); }
  async function waitForSend() {
    for (let i = 0; i < 120; i++) {
      const element = sendControl();
      if (element && !element.disabled && !element.hasAttribute("disabled") && element.getAttribute("aria-disabled") !== "true" && !element.classList.contains("disabled") && !element.classList.contains("stop")) return element;
      await delay(100);
    }
    throw new Error(`${profile.name} send control was not available. Refresh the page after reloading ZenMCPRoblox.`);
  }
  async function waitFor(selectors, error, accept = () => true) {
    for (let i = 0; i < 50; i++) { const element = queryFirst(selectors); if (element && accept(element)) return element; await delay(100); }
    throw new Error(error);
  }
  function generationInProgress() { return Boolean(iconButton(profile.stopIcon) || queryFirst(profile.stop)); }
  async function bridgeRequest(method, params, id = crypto.randomUUID()) {
    try {
      return await chrome.runtime.sendMessage({ type: "bridge-request", payload: { v: 1, type: "request", id, method, params } }) || { ok: false, error: { message: "No response from extension; reload and refresh." } };
    } catch (error) { return { ok: false, error: { message: error?.message || String(error) } }; }
  }
  function delay(ms) { return new Promise(resolve => setTimeout(resolve, ms)); }
  function toggleButtons() { if (!bar) return; bar.querySelector('[data-zen="start"]').disabled = state.active || state.starting; bar.querySelector('[data-zen="stop"]').disabled = !state.active; }
  function setStatus(value, on = false) { if (!bar) return; const element = bar.querySelector(".zen-state"); element.textContent = value; element.classList.toggle("on", on); }
  document.addEventListener("visibilitychange", () => { if (!document.hidden) scheduleScan(); });
  window.addEventListener("focus", scheduleScan);
  function ensurePanel() {
    if (!document.body || document.getElementById("zenmcp-webchat-bar")) return;
    try { mount(); } catch (error) { console.error("[ZenMCP] Panel initialization failed:", error?.message); }
  }
  window.addEventListener("resize", () => { if (bar?.isConnected) { const rect = bar.getBoundingClientRect(); placePanel(rect.left, rect.top); } });
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ensurePanel, { once: true }); else ensurePanel();
  setInterval(ensurePanel, 2000);
})();
