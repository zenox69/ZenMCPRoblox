import type { Mode, Risk, ToolDescriptor } from "../types/index.js";

const DESTRUCTIVE = /^(delete_|mass_|set_script_source|import_|upload_|eval_)/;
const READ = /^(get_|search_|list_|grep_|preview_|compare_|mass_get_property$|capture_(screenshot|script_profiler|micro_profiler|device_matrix)$|zen_(status|history|debug)$)/;

export function classifyRisk(tool: ToolDescriptor): Risk {
  if (tool.annotations?.readOnlyHint) return "read";
  if (tool.annotations?.destructiveHint) return "destructive";
  if (READ.test(tool.name)) return "read";
  if (DESTRUCTIVE.test(tool.name)) return "destructive";
  // Fail closed: a newly discovered upstream tool is write-gated until Chris
  // marks it read-only or ZenMCP recognizes its read-only naming convention.
  return "write";
}

export class PermissionManager {
  constructor(private currentMode: Mode = "safe") {}
  get mode(): Mode { return this.currentMode; }
  setMode(mode: Mode): void { this.currentMode = mode; }

  assertAllowed(tool: ToolDescriptor): Risk {
    const risk = classifyRisk(tool);
    if (this.currentMode === "safe" && risk !== "read") {
      throw new Error(`Tool ${tool.name} is ${risk}; switch to Edit Mode explicitly to allow it`);
    }
    return risk;
  }
}
