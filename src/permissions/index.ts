import type { Mode, Risk, ToolDescriptor } from "../types/index.js";

const DESTRUCTIVE = /^(delete_|mass_|set_script_source|import_|upload_|eval_|execute_luau|manage_|undo$|redo$|zen_rollback$)/;
const READ = new Set([
  "get_place_info", "get_instance_properties", "get_project_structure", "get_file_tree",
  "get_script_source", "get_attributes", "grep_scripts", "search_objects", "search_files",
  "get_connected_instances", "get_runtime_logs", "get_request_status", "get_roblox_docs",
  "get_roblox_skills", "get_simulation_state", "get_device_simulator_state",
  "get_memory_breakdown", "get_scene_analysis", "search_assets", "get_asset_details",
  "get_asset_thumbnail", "preview_asset", "get_services", "get_instance_children",
  "get_descendants", "get_selection", "mass_get_property", "zen_status", "zen_history",
  "zen_debug", "zen_find_tools"
]);

export function classifyRisk(tool: ToolDescriptor): Risk {
  if (tool.annotations?.destructiveHint) return "destructive";
  if (READ.has(tool.name)) return "read";
  if (DESTRUCTIVE.test(tool.name)) return "destructive";
  // Unknown tools are write-gated, regardless of upstream read-only hints.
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
