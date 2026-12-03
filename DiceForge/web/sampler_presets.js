import { app } from "../../scripts/app.js";
import { background } from "./dom.js";
import { modelSource, fetchBases, baseOf } from "./model_bases.js";
import { request, toast } from "./comfy.js";

// The sampler preset in the right-click menu of KSampler, KSampler Advanced and any node with steps, cfg, sampler_name and scheduler: Auto sets the
// settings recommended for the connected checkpoint's family (Anima, Anima Turbo, Illustrious, NoobAI eps and v-pred), by its base model from
// Model info, or else from its file name (sampler_presets.py has the settings).
const FIELDS = ["steps", "cfg", "sampler_name", "scheduler"];
let presets = { builtin: [] };
async function loadPresets() {
  try { presets = await request("/diceforge/sampler-presets"); } catch { /* No answer: the menu offers what it had. */ }
  return presets;
}
const widgetsOf = (node) => Object.fromEntries(FIELDS.map((name) => [name, node.widgets?.find((widget) => widget.name === name)]));
const isSampler = (node) => Object.values(widgetsOf(node)).every(Boolean);

// Sets the node's widgets to a preset; a sampler or scheduler this ComfyUI doesn't have is left as it is. Returns the names of the ones skipped.
export function applyPreset(node, preset) {
  const skipped = [];
  for (const [name, widget] of Object.entries(widgetsOf(node))) {
    const value = preset[name];
    const values = widget.options?.values;
    if (value === undefined || (Array.isArray(values) && !values.includes(value))) {
      skipped.push(name);
      continue;
    }
    widget.value = value;
    widget.callback?.(value);
  }
  node.setDirtyCanvas?.(true, true);
  app.graph?.setDirtyCanvas?.(true, true);
  return skipped;
}
function applyAndSay(node, preset) {
  const skipped = applyPreset(node, preset);
  const settings = `${preset.steps} steps, CFG ${preset.cfg}, ${preset.sampler_name}, ${preset.scheduler}`;
  if (skipped.length) toast("warn", `Sampler preset ${preset.name}`, `${settings}; not set (this ComfyUI doesn't have it): ${skipped.join(", ")}`);
  else toast("success", `Sampler preset ${preset.name}`, preset.note ? `${settings}. ${preset.note}` : settings);
}

// The built-in preset for a model: by its Civitai base model, else by its file name. null when it is none of these families.
export function presetNameFor(file, base) {
  const name = file.split(/[\\/]/).pop();
  const vpred = /v[-_ ]?pred/i.test(name);
  const family = (text) => {
    if (/anima/i.test(text)) return /turbo/i.test(name) ? "Anima Turbo" : "Anima";
    if (/noob/i.test(text)) return vpred ? "NoobAI (v-pred)" : "NoobAI (eps)";
    if (/illustrious|(^|[^a-z])ilxl/i.test(text)) return "Illustrious";
    return null;
  };
  return (base && family(base)) || family(name);
}
// The preset Auto picks for the connected model; its base is asked for in the background, so the menu names the pick by the next time.
function autoPreset(source) {
  background(fetchBases([source]));
  return presets.builtin.find((item) => item.name === presetNameFor(source.file, baseOf(source.kind, source.file))) ?? null;
}
async function applyAuto(node) {
  const source = modelSource(node);
  if (!source) {
    toast("warn", "Sampler presets", "Auto needs a checkpoint or diffusion model connected to the model input.");
    return;
  }
  await fetchBases([source]);
  const base = baseOf(source.kind, source.file);
  const preset = autoPreset(source);
  if (preset) applyAndSay(node, preset);
  else toast("warn", "Sampler presets", `No preset for ${source.file.split(/[\\/]/).pop()}${base ? ` (${base})` : ""}: Anima, Illustrious and NoobAI are known.`);
}
const run = (promise) => promise.catch((error) => toast("error", "Sampler presets", error.message));
// The menu's one entry (also what the tests click), with what Auto would pick.
export function presetItem(node) {
  const source = modelSource(node), auto = source && autoPreset(source);
  return { content: auto ? `Sampler preset: ${auto.name}` : "Sampler preset: Auto", callback: () => run(applyAuto(node)) };
}

app.registerExtension({
  name: "DiceForge.SamplerPresets",
  setup() {
    background(loadPresets());
  },
  getNodeMenuItems(node) {
    return isSampler(node) ? [presetItem(node)] : [];
  },
});
