(function installZenMcpActionParser(scope) {
  "use strict";
  const DELIMITERS = [
    ["ZENMCP-ACTION-BEGIN", "ZENMCP-ACTION-END"],
    ["<zenmcp-action>", "</zenmcp-action>"]
  ];
  const ID = /^[A-Za-z0-9._:-]{1,128}$/;

  function valid(value) {
    if (!value || typeof value !== "object" || Array.isArray(value)) return false;
    if (value.v !== 1 || value.method !== "tools/call" || typeof value.id !== "string" || !ID.test(value.id)) return false;
    if (Object.keys(value).some(key => !["v", "id", "method", "params"].includes(key))) return false;
    const params = value.params;
    if (!params || typeof params !== "object" || Array.isArray(params)) return false;
    if (Object.keys(params).some(key => !["name", "arguments"].includes(key))) return false;
    if (typeof params.name !== "string" || !params.name || params.name.length > 200) return false;
    return Boolean(params.arguments) && typeof params.arguments === "object" && !Array.isArray(params.arguments);
  }

  function unwrap(text) {
    const trimmed = text.trim();
    // A literal fence may survive when a provider presents a raw text view.
    const fenced = trimmed.match(/^(?:\x60{3}|~{3})(?:json|text|plaintext)?[ \t]*\r?\n([\s\S]*?)\r?\n(?:\x60{3}|~{3})$/i);
    return fenced ? fenced[1].trim() : trimmed;
  }

  function parse(text) {
    if (typeof text !== "string" || text.length > 250000) return [];
    const source = unwrap(text);
    const actions = [];
    const seen = new Set();
    function add(raw) {
      raw = unwrap(raw);
      if (!raw || raw.length > 100000) return;
      try {
        const value = JSON.parse(raw);
        if (valid(value) && !seen.has(value.id)) {
          seen.add(value.id); actions.push(value);
        }
      } catch { /* never repair or evaluate JSON */ }
    }
    // Accept a standalone envelope, but never search arbitrary prose for JSON.
    add(source);
    for (const [open, close] of DELIMITERS) {
      let cursor = 0;
      let scanned = 0;
      while (actions.length < 8 && scanned++ < 32) {
        const start = source.indexOf(open, cursor);
        if (start < 0) break;
        const end = source.indexOf(close, start + open.length);
        if (end < 0) break;
        const nested = source.indexOf(open, start + open.length);
        if (nested >= 0 && nested < end) { cursor = nested; continue; }
        add(source.slice(start + open.length, end).replace(/\\\s*$/, ""));
        cursor = end + close.length;
      }
    }
    return actions;
  }

  scope.ZenMcpActionParser = Object.freeze({ parse });
})(globalThis);
