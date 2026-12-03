# Invariants of the other DiceForge nodes on generated inputs: resolution sizes (both nodes, every group, rescale mode, multiple and seed mode),
# and the file names that must never leave their folder (model info, wildcards).
import json
import math
import os
import nodes
import pytest
from aiohttp import web
from hypothesis import example, given, settings, strategies as st
from DiceForge import model_info, wildcards_api
from DiceForge.resolution_selector_random_latent import ASPECT_RATIOS
from DiceForge.resolution_selector_random_latent import RANDOM_LISTED as SELECTOR_LISTED
from DiceForge.resolution_selector_random_latent import ResolutionSelectorRandomLatent as Selector
from DiceForge.sdxl_resolution_list_latent import (BY_PERCENTAGE, HIGH_RES, RANDOM_LISTED, STANDARD, TO_LONGEST_SIDE,
                                                   TO_WIDTH_HEIGHT, SDXLResolutionListLatent as SDXL)
scaled = lambda count: max(1, count * settings.default.max_examples // 200) # Explicit budgets follow the profile (thorough: 15 times).

SEED_MODES = ["random", "deck", "shuffle", "balanced", "sequential"]
REPRODUCIBLE = ["random", "deck", "sequential"]
seeds = st.integers(0, 2 ** 64 - 1)
multiples = st.integers(1, 32).map(lambda k: k * 8)
percents = st.integers(1, 200).map(lambda k: k * 5)
sides = st.integers(0, 2048).map(lambda k: k * 8)
rescales = st.one_of(
    st.none(),
    st.builds(lambda percent: {"rescale": BY_PERCENTAGE, "percent": percent}, percents),
    st.builds(lambda width, height: {"rescale": TO_WIDTH_HEIGHT, "width": width, "height": height}, sides, sides),
    st.builds(lambda side: {"rescale": TO_LONGEST_SIDE, "longer_side": side}, st.integers(8, 2048).map(lambda k: k * 8)),
)


@pytest.fixture
def latents(monkeypatch):
    """Empty Latent Image without the tensor (sizes up to 16384 would take gigabytes): records the sizes asked for."""
    made = []

    def generate(self, width, height, batch_size=1):
        made.append((width, height, batch_size))
        return ({"samples": None},)
    monkeypatch.setattr(nodes.EmptyLatentImage, "generate", generate)
    return made


@st.composite
def sdxl_resolutions(draw):
    group = draw(st.sampled_from(["Standard", "High-Res", "Random"]))
    sizes = {"Standard": list(STANDARD), "High-Res": list(HIGH_RES), "Random": list(RANDOM_LISTED)}[group]
    resolution = {"resolution": group, "size": draw(st.sampled_from(sizes))}
    return resolution


def sdxl(resolution, rescale, multiple=8, seed=0, mode="random", batch=1):
    output = SDXL.execute(resolution, seed, rescale, multiple, batch, mode)
    return output.result[1], output.result[2], output


def selector(aspect, megapixels=1.0, multiple=8, seed=0, mode="random", batch=1):
    output = Selector.execute(aspect, megapixels, seed, multiple, batch, mode)
    return output.result[1], output.result[2], output


def exact_size(rescale):
    return rescale is not None and rescale["rescale"] == TO_WIDTH_HEIGHT and rescale["width"] and rescale["height"]


# Every size: positive multiples of multiple, the latent of that size and batch, the same size in the preview message, the seed passed through,
# and the same size again for the same seed in the reproducible modes.
@settings(max_examples=scaled(300))
@given(resolution=sdxl_resolutions(), rescale=rescales, multiple=multiples, batch=st.integers(1, 4), seed=seeds, mode=st.sampled_from(SEED_MODES))
def test_sdxl_sizes_are_multiples_and_reported_consistently(resolution, rescale, multiple, batch, seed, mode, latents):
    width, height, output = sdxl(resolution, rescale, multiple, seed, mode, batch)
    assert isinstance(width, int) and isinstance(height, int)
    assert width % multiple == 0 and height % multiple == 0 and width >= multiple and height >= multiple
    assert latents[-1] == (width, height, batch)
    last = output.ui["dice_forge_last_size"][0]
    assert (last["width"], last["height"], last["multiple"]) == (width, height, multiple)
    json.dumps(output.ui) # The preview message goes to the browser as JSON.
    if mode in REPRODUCIBLE:
        assert sdxl(resolution, rescale, multiple, seed, mode, batch)[:2] == (width, height)


@settings(max_examples=scaled(300))
@given(aspect=st.sampled_from([*ASPECT_RATIOS, *SELECTOR_LISTED]), megapixels=st.integers(1, 160).map(lambda k: round(k * 0.1, 1)),
       multiple=multiples, batch=st.integers(1, 4), seed=seeds, mode=st.sampled_from(SEED_MODES))
def test_selector_sizes_are_multiples_and_reported_consistently(aspect, megapixels, multiple, batch, seed, mode, latents):
    width, height, output = selector(aspect, megapixels, multiple, seed, mode, batch)
    assert isinstance(width, int) and isinstance(height, int)
    assert width % multiple == 0 and height % multiple == 0 and width >= multiple and height >= multiple
    assert latents[-1] == (width, height, batch)
    last = output.ui["dice_forge_last_size"][0]
    assert (last["width"], last["height"]) == (width, height)
    json.dumps(output.ui)
    if mode in REPRODUCIBLE:
        assert selector(aspect, megapixels, multiple, seed, mode, batch)[:2] == (width, height)


@settings(max_examples=scaled(300))
@given(resolution=sdxl_resolutions(), rescale=rescales, multiple=multiples, seed=seeds, mode=st.sampled_from(SEED_MODES))
def test_sdxl_rescale_promises_hold_in_every_group(resolution, rescale, multiple, seed, mode, latents):
    width, height, _ = sdxl(resolution, rescale, multiple, seed, mode)
    check_rescale_promises(width, height, rescale, multiple)


def check_rescale_promises(width, height, rescale, multiple):
    on_grid = lambda side: side and side % multiple == 0
    if exact_size(rescale):
        if on_grid(rescale["width"]) and on_grid(rescale["height"]):
            assert (width, height) == (rescale["width"], rescale["height"])
        return # The exact size wins over the orientation.
    if rescale and rescale["rescale"] == TO_WIDTH_HEIGHT and on_grid(rescale["width"]):
        assert width == rescale["width"]
    if rescale and rescale["rescale"] == TO_WIDTH_HEIGHT and on_grid(rescale["height"]):
        assert height == rescale["height"]
    if rescale and rescale["rescale"] == TO_LONGEST_SIDE and on_grid(rescale["longer_side"]):
        assert max(width, height) == rescale["longer_side"]


@settings(max_examples=scaled(200))
@given(width=st.floats(1, 20000), height=st.floats(1, 20000), multiple=multiples, round_down=st.booleans())
@example(width=1020.0, height=1020.0, multiple=8, round_down=False)
@example(width=1536.0, height=1047.9999999999, multiple=8, round_down=True)
def test_round_to_multiple_is_the_closest_ratio_on_the_grid(width, height, multiple, round_down):
    w, h = SDXL.round_to_multiple(width, height, multiple, round_down)
    assert w % multiple == 0 and h % multiple == 0 and w >= multiple and h >= multiple
    for side, value in ((w, width), (h, height)):
        below = max(multiple, math.floor(value / multiple) * multiple)
        above = max(multiple, math.ceil(value / multiple) * multiple)
        assert side in ((below,) if round_down else (below, above))
    candidates = lambda value: {max(multiple, math.floor(value / multiple) * multiple)} | (set() if round_down else {max(multiple, math.ceil(value / multiple) * multiple)})
    best = min(round(abs(math.log(a / b) - math.log(width / height)), 9) for a in candidates(width) for b in candidates(height))
    assert round(abs(math.log(w / h) - math.log(width / height)), 9) == best # No pair on the grid keeps the ratio better.
    assert SDXL.round_to_multiple(height, width, multiple, round_down) == (h, w) # Turning the size turns the result.


@settings(max_examples=scaled(200))
@given(ratio=st.sampled_from(list(ASPECT_RATIOS.values())), megapixels=st.integers(1, 160).map(lambda k: round(k * 0.1, 1)), multiple=multiples)
def test_selector_sizes_follow_megapixels_and_ratio(ratio, megapixels, multiple):
    width, height = Selector.size_for_ratio(*ratio, megapixels, multiple)
    scale = math.sqrt(megapixels * 1024 * 1024 / (ratio[0] * ratio[1]))
    for side, exact in ((width, ratio[0] * scale), (height, ratio[1] * scale)):
        assert abs(side - exact) <= multiple / 2 + 1e-9 or side == multiple # Each side rounded to the nearest multiple.
    down = Selector.size_for_ratio(*ratio, megapixels, multiple, round_down=True)
    assert down[0] <= max(multiple, width) and down[1] <= max(multiple, height)


@given(group=st.sampled_from(list(RANDOM_LISTED)), seed=seeds, mode=st.sampled_from(SEED_MODES))
def test_random_listed_sizes_come_from_their_list(group, seed, mode, latents):
    width, height, _ = sdxl({"resolution": "Random", "size": group}, None, 8, seed, mode)
    assert (width, height) in RANDOM_LISTED[group]


@given(group=st.sampled_from(list(RANDOM_LISTED)), first=st.integers(0, 10 ** 9))
def test_deck_and_sequential_go_through_the_whole_list(group, first, latents):
    sizes = RANDOM_LISTED[group]
    for mode in ("deck", "sequential"):
        start = first * len(sizes)
        dealt = [sdxl({"resolution": "Random", "size": group}, None, 8, seed, mode)[:2] for seed in range(start, start + len(sizes))]
        assert sorted(dealt) == sorted(sizes)


# Names from the browser never reach outside their folder.
@given(name=st.text(max_size=40))
@example(name="../../x")
@example(name="..")
@example(name="/etc/passwd")
@example(name="a/../../b")
@example(name="C:\\x")
def test_model_info_files_stay_in_their_folder(name):
    for kind in model_info.KINDS:
        root = os.path.abspath(os.path.join(model_info.INFO_FOLDER, kind))
        try:
            path = model_info.info_file(kind, name)
        except web.HTTPBadRequest:
            continue
        except ValueError:
            assert "\x00" in name # Only a NUL byte, which no file name has.
            continue
        assert path.startswith(root + os.sep)


@given(name=st.text(max_size=40))
@example(name="../x")
@example(name="a/../../x")
@example(name="a//b")
def test_wildcard_names_stay_in_their_folder(name):
    try:
        clean = wildcards_api.checked_name(name)
    except web.HTTPBadRequest:
        return
    assert ".." not in clean.split("/") and not clean.startswith("/") and "\\" not in clean
    root = os.path.abspath("/wildcards")
    assert os.path.abspath(os.path.join(root, *clean.split("/")) + ".txt").startswith(root + os.sep)
