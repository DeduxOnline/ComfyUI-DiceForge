# Random Image: the folder it reads, loading like Load Image, its preview and errors.
import os
import numpy as np
import pytest
from PIL import Image
from DiceForge import model_lists
from DiceForge.random_image import RandomImageLoader
from DiceForge.seed_modes import random_pick


def seed_for(name, names):
    """A seed that picks `name` of the folder's images."""
    return next(seed for seed in range(1000) if random_pick(names, seed) == name)


NAMES = ["red.png", "sub/blue.png"]
RED, BLUE = seed_for("red.png", NAMES), seed_for("sub/blue.png", NAMES)


@pytest.fixture
def images(tmp_path):
    folder = tmp_path / "pictures"
    (folder / "sub").mkdir(parents=True)
    (folder / "clipspace").mkdir()
    (folder / ".hidden").mkdir()
    Image.new("RGB", (32, 16), (255, 0, 0)).save(folder / "red.png")
    rgba = Image.new("RGBA", (8, 8), (0, 0, 255, 255))
    rgba.putpixel((0, 0), (0, 0, 255, 0))
    rgba.save(folder / "sub" / "blue.png")
    Image.new("RGB", (4, 4)).save(folder / ".hidden" / "no.png")
    (folder / "notes.txt").write_text("not an image")
    return folder


def test_image_files_skip_hidden_folders_and_clipspace(images):
    assert model_lists.image_files(str(images)) == ["red.png", "sub/blue.png"]
    assert model_lists.image_folders(str(images)) == ["(all)", "sub"]


def test_random_image_loads_like_load_image(images):
    image, mask, name = RandomImageLoader.execute(seed=BLUE, path=str(images)).result
    assert name == "sub/blue.png"
    assert tuple(image.shape) == (1, 8, 8, 3) and float(image[0, 0, 0, 2]) > 0.99
    assert tuple(mask.shape) == (1, 8, 8) and float(mask[0, 0, 0]) == 1.0 and float(mask[0, 1, 1]) == 0.0
    image, _, name = RandomImageLoader.execute(seed=RED, path=str(images)).result
    assert name == "red.png" and tuple(image.shape) == (1, 16, 32, 3)
    assert np.allclose(image[0, 0, 0].cpu().numpy(), [1.0, 0.0, 0.0])


def test_random_image_sends_its_pick_to_the_node_preview(images, monkeypatch):
    output = RandomImageLoader.execute(seed=BLUE, path=str(images)) # Another folder: a temporary copy to show.
    shown = output.ui["dice_forge_image"][0]
    assert {key: shown[key] for key in ("file", "folder", "width", "height", "frames", "seed")} == \
        {"file": "sub/blue.png", "folder": os.path.abspath(str(images)), "width": 8, "height": 8, "frames": 1, "seed": BLUE}
    assert shown["view"]["type"] == "temp" and shown["view"]["filename"].endswith(".png")
    assert set(output.ui) == {"dice_forge_image"} # Only this preview: not also ComfyUI's image preview.
    monkeypatch.setattr(model_lists.folder_paths, "get_input_directory", lambda: str(images)) # The input folder: shown from there.
    shown = RandomImageLoader.execute(folder="sub", seed=0).ui["dice_forge_image"][0]
    assert shown["file"] == "sub/blue.png" and shown["folder"] == "input/sub" and shown["view"] == {"filename": "blue.png", "subfolder": "sub", "type": "input"}
    shown = RandomImageLoader.execute(seed=RED).ui["dice_forge_image"][0]
    assert shown["folder"] == "input" and shown["view"] == {"filename": "red.png", "subfolder": "", "type": "input"}


def test_random_image_errors(tmp_path, images):
    with pytest.raises(ValueError, match="is not a folder"):
        RandomImageLoader.execute(path=str(tmp_path / "missing"))
    empty = tmp_path / "empty"
    empty.mkdir()
    with pytest.raises(ValueError, match="no images"):
        RandomImageLoader.execute(path=str(empty))
