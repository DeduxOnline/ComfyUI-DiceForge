from aiohttp import web
from .routes import get_routes
# The sampler preset of KSampler's node menu (web/sampler_presets.js): steps, CFG, sampler and scheduler for a model family, from the models' own
# recommendations. "Auto" picks the one for the base model of the connected checkpoint, from Model info, or else from its file name.
BUILTIN = [
    {"name": "Anima", "steps": 30, "cfg": 4.5, "sampler_name": "er_sde", "scheduler": "simple",
     "note": "Anima base / aesthetic (CircleStone Labs): 30-50 steps, CFG 4-6 (the aesthetic version also at 3); er_sde is its maker's default, euler_ancestral is softer."},
    {"name": "Anima Turbo", "steps": 10, "cfg": 1.0, "sampler_name": "euler", "scheduler": "simple",
     "note": "Anima Turbo, the distilled version: CFG 1 and 8-12 steps."},
    {"name": "Illustrious", "steps": 28, "cfg": 6.0, "sampler_name": "euler_ancestral", "scheduler": "normal",
     "note": "Illustrious XL and its merges: Euler a, 20-30 steps, CFG 5-7."},
    {"name": "NoobAI (eps)", "steps": 28, "cfg": 5.0, "sampler_name": "euler_ancestral", "scheduler": "normal",
     "note": "NoobAI-XL epsilon versions: Euler a, 28 steps, CFG 4-6."},
    {"name": "NoobAI (v-pred)", "steps": 30, "cfg": 4.5, "sampler_name": "euler", "scheduler": "normal",
     "note": "NoobAI-XL v-prediction: Euler only (other samplers and Karras don't work properly), 28-35 steps, CFG 4-5. A checkpoint not marked as v-pred needs ModelSamplingDiscrete (v_prediction) in front."},
]
def register_routes():
    routes = get_routes()
    if routes is None: # Loaded outside the ComfyUI server (tests): no routes.
        return
    @routes.get("/diceforge/sampler-presets")
    async def list_presets(request):
        return web.json_response({"builtin": BUILTIN})
register_routes()
