(function defineZenMcpProviderProfiles() {
  "use strict";
  const common = {
    composer: ['textarea', '[contenteditable="true"][role="textbox"]', '[contenteditable="true"]'],
    send: ['button[type="submit"]', 'button[aria-label*="Send" i]', 'button[title*="Send" i]'],
    stop: ['button[aria-label*="Stop" i]', 'button[title*="Stop" i]'],
    assistant: ['[data-message-author-role="assistant"]', '[data-role="assistant"]']
  };
  const profiles = [
    {
      id: "chatgpt", name: "ChatGPT", hosts: ["chatgpt.com", "chat.openai.com"],
      composer: ['#prompt-textarea', 'textarea[data-testid="prompt-textarea"]', '[contenteditable="true"][data-testid="prompt-textarea"]'],
      send: ['[data-testid="send-button"]', 'button[aria-label="Send prompt"]', 'button[aria-label="Send message"]'],
      stop: ['[data-testid="stop-button"]', 'button[aria-label="Stop generating"]', 'button[aria-label="Stop streaming"]'],
      assistant: ['[data-message-author-role="assistant"]', '[data-turn="assistant"]', '[data-testid^="conversation-turn-"]:has([data-message-author-role="assistant"])']
    },
    {
      id: "deepseek", name: "DeepSeek", hosts: ["chat.deepseek.com"],
      composer: ['textarea:not(.ds-textarea--bordered)'], send: ['.ds-button--primary'], stop: ['.ds-loading'],
      assistant: ['.ds-message:has(.ds-markdown)', '.ds-markdown:not(.ds-think-content .ds-markdown)']
    },
    {
      id: "gemini", name: "Gemini", hosts: ["gemini.google.com"],
      composer: ['input-area-v2 .ql-editor[contenteditable="true"]', 'rich-textarea .ql-editor[contenteditable="true"]'],
      sendIcon: "arrow_upward", stopIcon: "stop", assistant: ['model-response']
    },
    {
      id: "kimi", name: "Kimi", hosts: ["kimi.com", "www.kimi.com"],
      composer: ['.chat-box .chat-input-editor[data-lexical-editor]', '.chat-input-editor'],
      send: ['.send-button-container:not(.stop)'], stop: ['.send-button-container.stop'], assistant: ['.segment-assistant']
    },
    {
      id: "glm", name: "Z.ai / GLM", hosts: ["chat.z.ai"],
      composer: ['#chat-input'], send: ['#send-message-button'], stop: ['button.rounded-full.bg-black:not(#send-message-button)'], assistant: ['.chat-assistant']
    },
    {
      id: "qwen", name: "Qwen", hosts: ["chat.qwen.ai"],
      composer: ['textarea.message-input-textarea'], send: ['button.send-button'], stop: ['button.stop-button'], assistant: ['.qwen-chat-message-assistant']
    },
    {
      id: "arena", name: "Arena", hosts: ["arena.ai"],
      composer: ['form textarea:not([aria-hidden="true"])'], send: ['button[aria-label="Send message"]', 'button[aria-label*="Send" i]'],
      stop: ['button[aria-label="Stop generation"]', 'button[aria-label*="Stop" i]'], assistant: ['ol.flex-col-reverse > div:not(.justify-end):has(.prose)', '[role="region"][aria-roledescription="carousel"]']
    },
    {
      id: "meta", name: "Meta AI", hosts: ["meta.ai", "www.meta.ai"],
      composer: ['textarea[data-testid="composer-input"]', '[data-testid="composer-input"][contenteditable="true"]'],
      send: ['[data-testid="composer-send-button"]'], stop: ['[data-testid="composer-stop-button"]'], assistant: ['[data-testid="assistant-message"]']
    }
  ];
  function unique(values) { return [...new Set(values)]; }
  function resolve(hostname) {
    const profile = profiles.find(item => item.hosts.includes(hostname));
    if (!profile) return null;
    return {
      ...common, ...profile,
      composer: unique([...(profile.composer || []), ...common.composer]),
      send: unique([...(profile.send || []), ...common.send]),
      stop: profile.id === "chatgpt" ? profile.stop : unique([...(profile.stop || []), ...common.stop]),
      assistant: unique([...(profile.assistant || []), ...common.assistant])
    };
  }
  globalThis.ZenMcpProviderProfiles = Object.freeze({ resolve, supported: profiles.map(({ id, name, hosts }) => ({ id, name, hosts })) });
})();
