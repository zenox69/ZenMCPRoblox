(function installZenMcpActionParser(scope) {
  "use strict";
  const OPEN = "<zenmcp-action>";
  const CLOSE = "</zenmcp-action>";
  const ID = /^[A-Za-z0-9._:-]{1,128}$/;

  function parse(text) {
    if (typeof text !== "string" || text.length > 250000) return [];
    const actions = [];
    let cursor = 0;
    while (actions.length < 8) {
      const start = text.indexOf(OPEN, cursor);
      if (start < 0) break;
      const end = text.indexOf(CLOSE, start + OPEN.length);
      if (end < 0) break;
      // Markdown renderers may retain the escape before the closing delimiter.
      const raw = text.slice(start + OPEN.length, end).replace(/\\\s*$/, "").trim();
      cursor = end + CLOSE.length;
      if (!raw || raw.length > 100000) continue;
      try {
        const value = JSON.parse(raw);
        if (!valid(value)) continue;
        actions.push(value);
      } catch { /* exact JSON only */ }
    }
    return actions;
  }

  function valid(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    if (value.v !== 1 || value.method !== "tools/call" || (typeof value.id !== "string" || !ID.test(value.id))) return false;
    const topKeys = Object.keys(value);
    if (topKeys.some(key => !["v", "id", "method", "params"].includes(key))) return false;
    const params = value.params;
    if (!params || typeof params !== "object" || Array.isArray(params)) return false;
    if (Object.keys(params).some(key => !["name", "arguments"].includes(key))) return false;
    if (typeof params.name !== "string" || !params.name || params.name.length > 200) return false;
    return Boolean(params.arguments) && typeof params.arguments === "object" && !Array.isArray(params.arguments);
  }

  scope.ZenMcpActionParser = Object.freeze({ parse });
})(globalThis);
