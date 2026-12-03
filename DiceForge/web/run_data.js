import { app } from "../../scripts/app.js";
import { api } from "../../scripts/api.js";

// What nodes keep of their last runs: Danbooru Tag Enhancer's last prompt and post, Random Image's picked file (and the prompt history of
// CLIP Dual Text Encode that workflows saved before it was removed still hold). A run's workflow goes without it:
// ComfyUI saves that one in the images the run makes (their metadata), where it would hand earlier prompts and file names to whoever gets a picture. The graph, the tab's autosave and a saved workflow keep it; a run opened again
// from the queue or from its picture doesn't have it.
const RUN_DATA = ["dice_forge_history", "dice_forge_danbooru", "dice_forge_image"];
export function withoutRunData(workflow) {
  if (!workflow) return workflow;
  const clean = (nodes) => nodes?.map((node) => RUN_DATA.some((key) => key in (node.properties ?? {}))
    ? { ...node, properties: Object.fromEntries(Object.entries(node.properties).filter(([key]) => !RUN_DATA.includes(key))) } : node);
  const subgraphs = workflow.definitions?.subgraphs;
  return { ...workflow, nodes: clean(workflow.nodes),
    ...(subgraphs && { definitions: { ...workflow.definitions, subgraphs: subgraphs.map((graph) => ({ ...graph, nodes: clean(graph.nodes) })) } }) };
}

app.registerExtension({
  name: "DiceForge.RunData",
  setup() {
    const queuePrompt = api.queuePrompt;
    api.queuePrompt = function (number, data, ...rest) {
      // The same object goes on: another extension's wrapper may change its output, which the frontend reads back after the call.
      if (data?.workflow) data.workflow = withoutRunData(data.workflow);
      return queuePrompt.call(this, number, data, ...rest);
    };
  },
});
