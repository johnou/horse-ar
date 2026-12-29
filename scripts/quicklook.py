"""Export each animation separately so AR Quick Look plays the selected clip."""
from pathlib import Path
import bpy
from pxr import Usd, UsdSkel

models = Path(__file__).resolve().parents[1] / "public" / "models"
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 60
bpy.ops.import_scene.gltf(filepath=str(models / "arabian.glb"))
rig = next(obj for obj in scene.objects if obj.type == "ARMATURE")
rig.animation_data.use_nla = False
for image in bpy.data.images:
    image.filepath_raw = "//" + image.name + ".jpg"

for clip in bpy.data.actions:
    rig.animation_data.action = clip
    rig.animation_data.action_slot = clip.slots[0]
    scene.frame_start = 0
    scene.frame_end = round(clip.frame_range[1])
    scene.frame_set(0)
    target = models / f"{clip.name}.usdz"
    bpy.ops.wm.usd_export(
        filepath=str(target), export_animation=True, export_armatures=True,
        export_custom_properties=False, author_blender_name=False, convert_orientation=True,
        export_global_up_selection='Y', export_global_forward_selection='NEGATIVE_Z',
        export_lights=False, export_cameras=False, convert_world_material=False,
        generate_materialx_network=False, root_prim_path="/Arabian")
    stage = Usd.Stage.Open(str(target))
    anim, = [UsdSkel.Animation(p) for p in stage.Traverse() if p.IsA(UsdSkel.Animation)]
    rotations = anim.GetRotationsAttr()
    assert rotations.GetNumTimeSamples() >= 2
    assert rotations.Get(0) != rotations.Get(scene.frame_end // 3)
    print(target.name, stage.GetEndTimeCode(), rotations.GetNumTimeSamples(), 'rotation frames')
    del rotations, anim, stage
