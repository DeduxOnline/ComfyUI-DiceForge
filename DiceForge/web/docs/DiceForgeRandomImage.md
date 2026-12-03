Loads an image picked from a folder, like Load Image, with the file picked at random from the seed.

## Inputs

- `folder` (COMBO, default `(all)`): The folder in ComfyUI/input to pick the image from, subfolders included. (all): every image in input. Refresh the node definitions (R) after adding folders.
- `seed` (INT, default `0`): Seed for the random pick: the same seed gives the same image.

## Advanced inputs

Under **Show advanced inputs** on the node (Nodes 2.0), or **Show Advanced** in its right-click menu (classic design).

- `path` (STRING): Any folder on this computer to pick from instead of the input folder, for example D:/refs/poses (subfolders included). Empty: use folder.

## Outputs

- `image` (IMAGE): The picked image (all frames of an animated image).
- `mask` (MASK): The mask from the image's alpha channel (1 where transparent), as in Load Image.
- `file_name` (STRING): The picked file, relative to the folder, for example for the file name of the result.

More in the [DiceForge guide](https://github.com/DeduxOnline/ComfyUI-DiceForge#random-image): examples, tips, and how it works with the other nodes.
