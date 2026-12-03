import { api } from "../../scripts/api.js";
import { MODEL_FILE } from "./model_info.js";

// The model a node gets and its base model, for the sampler presets' Auto (sampler_presets.js) and the prompt styles (prompt_styles.js): the model is
// traced back through the nodes in between to the loader, like Load Checkpoint or Load Diffusion Model; the base is Civitai's, from Model info.
const MODEL_WIDGETS = [[/ckpt|checkpoint/i, "checkpoints"], [/unet|diffusion/i, "diffusion_models"]];
function modelSource(node) {
  const seen = new Set();
  for (let current = node; current && !seen.has(current.id);) {
    seen.add(current.id);
    const slot = current.inputs?.findIndex((input) => input.type === "MODEL") ?? -1;
    const source = slot >= 0 ? current.getInputNode(slot) : null;
    if (!source) return null;
    for (const [pattern, kind] of MODEL_WIDGETS) {
      const widget = source.widgets?.find((widget) => pattern.test(widget.name) && typeof widget.value === "string" && MODEL_FILE.test(widget.value));
      if (widget) return { kind, file: widget.value };
    }
    current = source; // A node in between (another LoRA loader, Model Sampling...): follow its model input.
  }
  return null;
}
const bases = new Map(); // "kind|file" -> { base, time }: what Model info knows, asked again after a while when unknown (it may have been looked up since).
async function fetchBases(items) {
  const now = Date.now();
  const missing = items.filter(({ kind, file }) => { const known = bases.get(`${kind}|${file}`); return !known || (!known.base && now - known.time > 15000); });
  if (!missing.length) return;
  missing.forEach(({ kind, file }) => bases.set(`${kind}|${file}`, { base: bases.get(`${kind}|${file}`)?.base ?? null, time: now }));
  try {
    const response = await api.fetchApi("/diceforge/model-bases", { method: "POST", body: JSON.stringify({ items: missing }) });
    const found = (await response.json()).bases;
    missing.forEach(({ kind, file }, index) => bases.set(`${kind}|${file}`, { base: found[index] ?? null, time: now }));
  } catch { /* No answer: no warnings. */ }
}
const baseOf = (kind, file) => bases.get(`${kind}|${file}`)?.base ?? null;

export { modelSource, fetchBases, baseOf };
