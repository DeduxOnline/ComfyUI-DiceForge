# The settings KSampler's Auto preset sets (DiceForge/sampler_presets.py): one for each model family, with samplers and schedulers of this ComfyUI.
import comfy.samplers
from DiceForge import sampler_presets


def test_every_preset_uses_a_sampler_and_scheduler_of_this_comfyui():
    assert [item["name"] for item in sampler_presets.BUILTIN] == ["Anima", "Anima Turbo", "Illustrious", "NoobAI (eps)", "NoobAI (v-pred)"]
    for item in sampler_presets.BUILTIN:
        assert item["sampler_name"] in comfy.samplers.KSampler.SAMPLERS and item["scheduler"] in comfy.samplers.KSampler.SCHEDULERS
        assert 1 <= item["steps"] <= 100 and 0 <= item["cfg"] <= 30
    vpred = next(item for item in sampler_presets.BUILTIN if item["name"] == "NoobAI (v-pred)")
    assert vpred["sampler_name"] == "euler" # Other samplers don't work properly with it.


def test_the_route_gives_the_presets(api):
    status, answer = api("GET", "/diceforge/sampler-presets")
    assert status == 200 and answer == {"builtin": sampler_presets.BUILTIN}
