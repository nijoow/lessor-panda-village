"""Re-export a saved Atelier rig using Blender 5.1 in background mode.

blender -b --factory-startup --disable-autoexec --python-exit-code 1 \
  --python scripts/canon-player/export_atelier.py -- SOURCE.blend OUTPUT.glb
Use an existing destination directory and a fresh filename. Verify the candidate
before copying it to public and updating its SHA-256 prefix in atelierModelProfiles.
"""
import json
import struct
import sys
from pathlib import Path

import bpy
import numpy as np


def encode_morphs(doc, blob, name):
    # The two skin nodes have an identity rig parent in Blender. glTF skinning
    # already consumes the skeleton world transforms, so promote meshes to roots.
    by_name = {node["name"]: i for i, node in enumerate(doc["nodes"])}
    face = by_name[name + "Face"]
    rig = doc["nodes"][by_name[name + "Rig"]]
    if any(k in rig for k in ("translation", "matrix", "scale", "rotation")):
        raise ValueError("Apply the armature transform before exporting")
    for i in list(rig["children"]):
        if "skin" in doc["nodes"][i]:
            rig["children"].remove(i)
            doc["scenes"][0]["nodes"].append(i)

    def floats(rows, limits=False):
        values = np.asarray(rows, dtype="<f4").ravel()
        blob.extend(bytes(-len(blob) % 4))
        view = {"buffer": 0, "byteOffset": len(blob), "byteLength": values.nbytes}
        accessor = {
            "componentType": 5126, "type": "SCALAR", "count": len(values),
            "bufferView": len(doc["bufferViews"]),
        }
        if limits:
            accessor.update(min=[float(values.min())], max=[float(values.max())])
        doc["bufferViews"].append(view)
        doc["accessors"].append(accessor)
        blob.extend(values.tobytes())
        return len(doc["accessors"]) - 1

    # Blender may export only the active action's KE slot. Sample all six
    # authored curves explicitly in the same order as the morph targets.
    keys = doc["meshes"][doc["nodes"][face]["mesh"]]["extras"]["targetNames"]
    if len(keys) != 6 or len(doc["animations"]) != 11:
        raise ValueError("Expected six expressions and eleven actions")
    for animation in doc["animations"]:
        if any(ch["target"]["path"] == "weights" for ch in animation["channels"]):
            raise ValueError("Disable automatic shape-key animation export")
        action = bpy.data.actions[animation["name"]]
        bags = action.layers[0].strips[0].channelbags
        slot = next(b for b in bags if b.slot.target_id_type == "KEY")
        curves = {fc.data_path: fc for fc in slot.fcurves}
        frames = range(round(action.frame_range[1]) + 1)
        values = [
            [max(0, min(1, curves[f'key_blocks["{k}"].value'].evaluate(t))) for k in keys]
            for t in frames
        ]
        sampler = {
            "input": floats([f / 100 for f in frames], True),
            "output": floats(values),
            "interpolation": "LINEAR",
        }
        animation["channels"].append({
            "sampler": len(animation["samplers"]),
            "target": {"node": face, "path": "weights"},
        })
        animation["samplers"].append(sampler)


def finish(path, name):
    raw = path.read_bytes()
    length = struct.unpack_from("<I", raw, 12)[0]
    doc = json.loads(raw[20:20 + length])
    start = 28 + length
    blob = bytearray(raw[start:start + doc["buffers"][0]["byteLength"]])
    encode_morphs(doc, blob, name)
    doc["buffers"][0]["byteLength"] = len(blob)
    meta = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode()
    meta += b" " * (-len(meta) % 4)
    blob.extend(bytes(-len(blob) % 4))
    header = struct.pack("<4sIII4s", b"glTF", 2, 28 + len(meta) + len(blob), len(meta), b"JSON")
    path.write_bytes(header + meta + struct.pack("<I4s", len(blob), b"BIN\0") + blob)


def main(source, destination):
    if destination.suffix != ".glb" or destination.exists() or not destination.parent.is_dir():
        raise ValueError("Choose a new .glb in an existing folder")
    bpy.ops.wm.open_mainfile(filepath=str(source), load_ui=False, use_scripts=False)
    scene = bpy.context.scene
    if scene.render.fps != 100 or scene.render.fps_base != 1:
        raise ValueError("This rig's clock is 100 Hz")
    arm, = [o for o in scene.objects if o.type == "ARMATURE"]
    name = arm.name.removesuffix("Rig")
    face = bpy.data.objects[name + "Face"]
    body = bpy.data.objects[name + "Coat"]
    bpy.ops.object.select_all(action="DESELECT")
    for o in (body, face, arm):
        o.select_set(True)
    bpy.context.view_layer.objects.active = arm
    action = bpy.data.actions[name + "Idle"]
    for block in (arm, face.data.shape_keys):
        data = block.animation_data_create()
        data.action = action
        data.action_slot = next(s for s in action.slots if s.target_id_type == block.id_type)
    scene.frame_set(0)
    result = bpy.ops.export_scene.gltf(
        filepath=str(destination), export_format="GLB", use_selection=True,
        export_materials="EXPORT", export_animations=True, export_animation_mode="ACTIONS",
        export_merge_animation="ACTION", export_frame_step=1, export_skins=True,
        export_rest_position_armature=True, export_optimize_animation_size=True,
        export_morph=True, export_morph_normal=True, export_morph_animation=False,
        export_yup=True, export_cameras=False, export_lights=False, export_extras=False,
        export_force_sampling=True,
    )
    if result != {"FINISHED"}:
        raise RuntimeError(result)
    finish(destination, name)


if __name__ == "__main__":
    main(*(Path(arg).resolve() for arg in sys.argv[sys.argv.index("--") + 1:]))
