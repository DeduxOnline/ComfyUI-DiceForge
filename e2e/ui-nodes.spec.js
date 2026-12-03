// End-to-end in the browser, the nodes: adding every DiceForge node, the resolution previews, KSampler presets,
// Random Image and node heights, in both node designs (Nodes 2.0 and classic), against the real server. Each test builds its own graph.
const fs = require("fs");
const { test, expect, basePath, openComfy, drawn, addNodes, connect, widgetValue, setWidget, menuItems, clickMenu, queueFromPage, nodeElement, answerQuestions } = require("./helpers");
const { ALL_NODES, lookUp, submenu, clickSubmenu } = require("./ui-shared");
const { measure, reloadTall } = require("./qa/lib");

for (const vue of [true, false]) {
  test.describe(vue ? "Nodes 2.0" : "classic nodes", () => {
    test.beforeEach(async ({ page }) => openComfy(page, { vue }));

    test("every DiceForge node can be added", async ({ page }) => {
      const ids = await addNodes(page, ALL_NODES.map((type, index) => ({ type, pos: [40 + (index % 4) * 420, 40 + Math.floor(index / 4) * 420] })));
      const widgets = await page.evaluate((ids) => ids.map((id) => window.app.graph.getNodeById(id)?.widgets?.length ?? -1), ids);
      expect(widgets.every((count) => count > 0)).toBe(true);
      if (vue) await expect(nodeElement(page, ids[0])).toBeVisible();
    });

    test("every DiceForge node shows all its content, also from a workflow saved too tall", async ({ page }) => { // NOSONAR: expect.poll(...) below.
      const ids = await addNodes(page, ALL_NODES.map((type, index) => ({ type, pos: [40 + (index % 4) * 520, 40 + Math.floor(index / 4) * 700] })));
      // Nothing fits a node's height any more: a classic node keeps the height it was made with, so a panel that grew after that can be
      // 8–16 px shorter than its content (the user drags the corner). A workflow saved tall shows everything.
      const problems = async (fresh) => {
        const found = [];
        for (const [index, id] of ids.entries()) found.push(...(await measure(page, id)).problems.filter((problem) => !problem.includes("empty") && !(fresh && !vue && problem.startsWith("shorter"))).map((problem) => `${ALL_NODES[index]}: ${problem}`));
        return found;
      };
      await expect.poll(() => problems(true)).toEqual([]); // The checks of the tester's tools (qa/lib.js): previews, lists and the node itself.
      await reloadTall(page, 900);
      await expect.poll(() => problems(false)).toEqual([]);
    });

    test("SDXL Resolution List previews fixed sizes live and random sizes after a run", async ({ page, request }) => {
      const [id, preview] = await addNodes(page, [{ type: "DiceForgeSDXLResolutionList", widgets: { "resolution.size": "1216 x 832" } }, { type: "PreviewAny", pos: [500, 40] }]);
      await connect(page, id, 1, preview, 0); // An output, so the workflow can run.
      await expect.poll(() => widgetValue(page, id, "preview_ratio")).toBe("1216:832");
      await setWidget(page, id, "rescale.percent", 150); // Each side: 1216 x 832 becomes 1824 x 1248.
      await expect.poll(() => widgetValue(page, id, "preview_ratio")).toBe("1824:1248");
      await setWidget(page, id, "rescale", "to longest side");
      await expect.poll(() => widgetValue(page, id, "preview_ratio")).toBe("1536:1048"); // longer_side 1536 by default.
      await setWidget(page, id, "rescale", "to Width/Height");
      await setWidget(page, id, "rescale.width", 1920);
      await setWidget(page, id, "rescale.height", 1080);
      await expect.poll(() => widgetValue(page, id, "preview_ratio")).toBe("1920:1080");
      await setWidget(page, id, "rescale", "by percentage");
      await setWidget(page, id, "resolution", "Random");
      await expect.poll(() => widgetValue(page, id, "preview_ratio")).toBe(""); // Not run yet: "—".
      await queueFromPage(page, request);
      await expect.poll(() => widgetValue(page, id, "preview_ratio")).toMatch(/^\d+:\d+$/);
      if (vue) await expect(nodeElement(page, id)).toContainText("×");
    });

    test("Resolution Selector previews its size", async ({ page }) => {
      const [id] = await addNodes(page, [{ type: "DiceForgeResolutionSelector", widgets: { aspect_ratio: "16:9 (Widescreen)" } }]);
      await expect.poll(() => widgetValue(page, id, "preview_ratio")).toBe("1368:768");
      if (vue) await expect(nodeElement(page, id)).toContainText("1368 × 768");
    });

    test("KSampler presets: the right-click submenu, Auto from the checkpoint's base model, saving and deleting your own", async ({ page, request }) => {
      await lookUp(request, "checkpoints", "illustrious_base.safetensors");
      const [checkpoint, sampler] = await addNodes(page, [
        { type: "CheckpointLoaderSimple", widgets: { ckpt_name: "illustrious_base.safetensors" } },
        { type: "KSampler", pos: [460, 200] },
      ]);
      expect(await menuItems(page, sampler, "DiceForge.SamplerPresets")).toEqual(["Sampler presets"]);
      expect(await menuItems(page, checkpoint, "DiceForge.SamplerPresets")).toEqual([]);
      const values = () => Promise.all(["steps", "cfg", "sampler_name", "scheduler"].map((name) => widgetValue(page, sampler, name)));
      // The real right-click menu: the submenu lists the built-in presets.
      if (vue) {
        await nodeElement(page, sampler).locator(".lg-node-header, [data-testid='node-title']").first().click({ button: "right" });
      } else {
        const point = await page.evaluate((id) => {
          const canvas = window.app.canvas, node = window.app.graph.getNodeById(id), box = canvas.canvas.getBoundingClientRect();
          const [x, y] = canvas.ds.convertCanvasToOffset([node.pos[0] + 60, node.pos[1] + 40]);
          return { x: box.left + x, y: box.top + y };
        }, sampler);
        await page.mouse.click(point.x, point.y, { button: "right" });
      }
      await page.getByText("Sampler presets").first()[vue ? "hover" : "click"](); // Nodes 2.0 opens submenus on hover, the classic menu on click.
      await page.getByText(/Illustrious · 28 steps/).first().click();
      await expect.poll(values).toEqual([28, 6, "euler_ancestral", "normal"]);
      // Auto: the connected checkpoint is Illustrious on Civitai; with nothing connected it says so and changes nothing.
      await setWidget(page, sampler, "steps", 7);
      await page.evaluate(() => window.app.extensionManager.toast.removeAll?.());
      await clickSubmenu(page, sampler, "Auto");
      await expect(page.getByText(/connected to the model input/).first()).toBeVisible();
      expect((await values())[0]).toBe(7);
      await connect(page, checkpoint, 0, sampler, 0);
      await expect.poll(() => submenu(page, sampler)).toContain("Auto: Illustrious"); // What Auto picks, named in the menu.
      await clickSubmenu(page, sampler, "NoobAI (v-pred)");
      await expect.poll(values).toEqual([30, 4.5, "euler", "normal"]);
      await clickSubmenu(page, sampler, "Auto");
      await expect.poll(values).toEqual([28, 6, "euler_ancestral", "normal"]);
      // Your own: saved from the node's values, then in the menu, then deleted.
      await setWidget(page, sampler, "steps", 21);
      await setWidget(page, sampler, "scheduler", "karras");
      await answerQuestions(page, ({ prompt }) => (prompt ? "E2E mine" : true));
      await clickSubmenu(page, sampler, "Save current");
      await expect.poll(async () => (await (await request.get("/diceforge/sampler-presets")).json()).user.map((item) => item.name)).toContain("E2E mine");
      await expect.poll(() => submenu(page, sampler)).toContain("E2E mine · 21 steps · CFG 6");
      expect(await submenu(page, sampler)).toContain("Yours"); // Under their own heading.
      await setWidget(page, sampler, "steps", 5);
      await clickSubmenu(page, sampler, "E2E mine");
      await expect.poll(values).toEqual([21, 6, "euler_ancestral", "karras"]);
      await clickSubmenu(page, sampler, "Delete one of yours");
      await page.locator(".df-menu button", { hasText: "Delete E2E mine" }).click();
      await expect.poll(() => submenu(page, sampler)).not.toContain("E2E mine · 21 steps · CFG 6");
      expect((await (await request.get("/diceforge/sampler-presets")).json()).user).toEqual([]);
    });

    test("Random Image shows the picked image, its file and seed, also from the cache and after a reload", async ({ page, request }) => {
      const [image, name] = await addNodes(page, [
        { type: "DiceForgeRandomImage", widgets: { folder: "e2e", seed: 1, control_after_generate: "fixed", seed_mode: "sequential" } },
        { type: "PreviewAny", pos: [500, 40] },
      ]);
      await connect(page, image, 2, name, 0);
      const panel = page.locator(".dfip").first();
      await expect(panel).toContainText("Run the workflow to see the picked image here.");
      await queueFromPage(page, request);
      const history = Object.values(await (await request.get("/history?max_items=1")).json())[0];
      const file = history.outputs[String(name)].text[0]; // e2e/red.png or e2e/blue.png, by the seed.
      await expect(panel.locator(".file")).toHaveText(file);
      await expect(panel.locator(".head")).toHaveText("Last run · seed 1 (sequential)");
      await expect(panel.locator(".size")).toHaveText(file.endsWith("red.png") ? "32 × 16 · input/e2e" : "16 × 24 · input/e2e");
      await expect(panel.locator("img")).toHaveJSProperty("naturalWidth", file.endsWith("red.png") ? 32 : 16); // From the input folder.
      await page.evaluate((id) => { delete window.app.graph.getNodeById(id).properties.dice_forge_image; }, image);
      await expect(panel).toContainText("Run the workflow");
      await queueFromPage(page, request); // The same inputs: the node comes from ComfyUI's cache, and still shows its pick.
      await expect(panel.locator(".file")).toHaveText(file);
      const workflow = await page.evaluate(() => window.app.graph.serialize());
      await page.evaluate(async (data) => { window.app.graph.clear(); await window.app.loadGraphData(data); }, workflow);
      await expect(page.locator(".dfip").first().locator(".file")).toHaveText(file); // Kept with the workflow.
      await expect(page.locator(".dfip").first().locator("img")).toHaveJSProperty("naturalWidth", file.endsWith("red.png") ? 32 : 16);
    });

    test("Random Image's picked image: a click opens it full size, the file name copies it, a file that is gone says so", async ({ page }) => {
      const [image] = await addNodes(page, [{ type: "DiceForgeRandomImage", widgets: { folder: "e2e", seed: 1, control_after_generate: "fixed", seed_mode: "sequential" } }]);
      const panel = page.locator(".dfip").first();
      const pick = (file, width) => ({ file, folder: "e2e", seed: 1, seed_mode: "sequential", width, height: width / 2, frames: 1, view: { filename: file, subfolder: "e2e", type: "input" } });
      await page.evaluate(([id, result]) => window.app.graph.getNodeById(id).onExecuted({ dice_forge_image: [result] }), [image, pick("red.png", 32)]);
      await expect(panel.locator("img")).toHaveJSProperty("naturalWidth", 32);
      const opened = page.context().waitForEvent("page");
      await panel.locator("img").click(); // Full size, in a new tab.
      const full = await opened;
      await expect(full).toHaveURL(/\/view\?.*filename=red\.png/);
      await full.close();
      await panel.locator(".file").click(); // The file name is copied, and flashes as copied for a moment.
      await expect(panel.locator(".file")).toHaveClass(/copied/);
      await expect(panel.locator(".file")).not.toHaveClass(/copied/);
      await page.evaluate(([id, result]) => window.app.graph.getNodeById(id).onExecuted({ dice_forge_image: [result] }), [image, pick("gone.png", 8)]);
      await expect(panel.locator(".empty")).toHaveText("gone.png is no longer there.");
    });

    test("a node saved taller than it shows keeps its height, in both designs: nothing fits it", async ({ page }) => {
      const [plain, sampler, image, clip] = await addNodes(page, [{ type: "DiceForgeResolutionSelector" }, { type: "DiceForgeSDXLResolutionList", pos: [400, 40] },
        { type: "DiceForgeRandomImage", pos: [800, 40] }, { type: "DiceForgeCLIPDualTextEncode", pos: [1200, 40] }]);
      const workflow = await page.evaluate(() => window.app.graph.serialize());
      for (const node of workflow.nodes) node.size = [node.size[0], 900]; // As a workflow saved taller than what the node shows.
      await page.evaluate(async (data) => { window.app.graph.clear(); await window.app.loadGraphData(data); }, workflow);
      const stored = (id) => page.evaluate((id) => window.app.graph.getNodeById(id).size[1], id);
      for (const id of [plain, sampler, image, clip]) expect(await stored(id)).toBe(900);
    });

    test("a node the user made taller keeps its height, also after a reload", async ({ page }) => {
      const [plain, image] = await addNodes(page, [{ type: "DiceForgeResolutionSelector" }, { type: "DiceForgeRandomImage", pos: [400, 40] }]);
      const stored = (id) => page.evaluate((id) => window.app.graph.getNodeById(id).size[1], id);
      await page.evaluate((ids) => { // As a drag of the corner: the frontend sets the size.
        for (const id of ids) { const node = window.app.graph.getNodeById(id); node.setSize([node.size[0], 700]); }
      }, [plain, image]);
      await page.evaluate((id) => window.app.graph.getNodeById(id).onExecuted({ dice_forge_image: [{ seed: 1, seed_mode: "random" }] }), image);
      const workflow = await page.evaluate(() => window.app.graph.serialize());
      await page.evaluate(async (data) => { window.app.graph.clear(); await window.app.loadGraphData(data); }, workflow);
      await drawn(page);
      expect(await stored(plain)).toBe(700);
      expect(await stored(image)).toBe(700); // Its preview asked for its own height: the user's stays.
      if (vue) await expect.poll(async () => (await nodeElement(page, plain).boundingBox()).height).toBeGreaterThan(500); // Drawn that tall too.
    });

    test("bypassed, Variation Seed passes the model on", async ({ page }) => {
      const [checkpoint, variation, sampler] = await addNodes(page, [
        { type: "CheckpointLoaderSimple" },
        { type: "DiceForgeVariationSeed", pos: [420, 40] },
        { type: "KSampler", pos: [820, 40] },
      ]);
      const inputs = (bypass) => page.evaluate(async ([ids, bypass]) => {
        const node = (id) => window.app.graph.getNodeById(id);
        const [checkpoint, variation, sampler] = ids;
        const link = (from, to) => node(from).connect(0, node(to), node(to).findInputSlot("model"));
        if (!bypass) { // Linked once, by input name: widget inputs have slots too.
          link(checkpoint, variation);
          link(variation, sampler);
        }
        node(variation).mode = bypass ? 4 : 0;
        const { output } = await window.app.graphToPrompt();
        return { model: output[sampler].inputs.model, left: String(variation) in output };
      }, [[checkpoint, variation, sampler], bypass]);
      expect(await inputs(false)).toEqual({ model: [String(variation), 0], left: true });
      expect(await inputs(true)).toEqual({ model: [String(checkpoint), 0], left: false }); // Straight from the checkpoint.
    });

  });
}
