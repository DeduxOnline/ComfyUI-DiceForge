import fnmatch
import os
import re
import folder_paths
# Model files by the name people type, and Random Image's folders.
ALL_FOLDERS = "(all)"
# The files of a kind a name stands for, as people type them: the file name with or without folder and extension ("style/ink", "ink",
# "ink.safetensors"), or a pattern ("style/*"). Sorted; none when nothing matches.
def stem(name):
    return re.sub(r"\.[^./]+$", "", name.replace("\\", "/")).lower()
def matching_files(kind, name):
    wanted, pattern = stem(name), name.replace("\\", "/").lower()
    return sorted((file for file in folder_paths.get_filename_list(kind) if fnmatch.fnmatch(file.replace("\\", "/").lower(), pattern)
                   or stem(file) == wanted or stem(file).split("/")[-1] == wanted), key=str.lower)
# Image files for Random Image: the images under a folder (subfolders included, hidden folders and the mask editor's clipspace left out), as paths
# relative to it with "/", sorted by name.
IMAGE_EXTENSIONS = (".png", ".jpg", ".jpeg", ".webp", ".bmp", ".gif", ".tif", ".tiff")
def image_files(root):
    found = []
    for folder, subfolders, files in os.walk(root):
        subfolders[:] = [name for name in subfolders if not name.startswith(".") and not (folder == root and name == "clipspace")]
        relative = os.path.relpath(folder, root).replace("\\", "/")
        found += [name if relative == "." else f"{relative}/{name}" for name in files if name.lower().endswith(IMAGE_EXTENSIONS)]
    return sorted(found, key=str.lower)
def image_folders(root):
    folders = set()
    for name in image_files(root):
        parts = name.split("/")[:-1]
        folders.update("/".join(parts[:depth]) for depth in range(1, len(parts) + 1))
    return [ALL_FOLDERS, *sorted(folders, key=str.lower)]
def images_in_folder(root, folder):
    files = image_files(root)
    return files if folder == ALL_FOLDERS else [name for name in files if name.startswith(folder + "/")]
