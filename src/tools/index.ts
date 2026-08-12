import type { ToolDescriptor } from "../types/index.js";

export class CapabilityRegistry {
  private tools = new Map<string, ToolDescriptor>();

  replace(discovered: ToolDescriptor[], composites: ToolDescriptor[] = []): void {
    this.tools = new Map([...discovered, ...composites].map(tool => [tool.name, tool]));
  }

  list(): ToolDescriptor[] { return [...this.tools.values()]; }
  get(name: string): ToolDescriptor | undefined { return this.tools.get(name); }
}
