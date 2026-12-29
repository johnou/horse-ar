"""Build Quick Look packages with selectable skeletal animations."""
from pathlib import Path
from tempfile import TemporaryDirectory
from zipfile import ZipFile

import bpy
from pxr import Sdf, Usd, UsdSkel

models = Path(__file__).resolve().parents[1] / "public" / "models"
# All variants share the same playback clock. Fit whole cycles into four seconds.
frames = 240
cycles = {"idle": 1, "walk": 3, "canter": 5, "run": 7, "jump": 3}


def export_clip(rig, clip, target):
    scene = bpy.context.scene
    rig.animation_data.action = clip
    rig.animation_data.action_slot = clip.slots[0]
    scene.frame_start = 0
    scene.frame_end = round(clip.frame_range[1])
    scene.frame_set(0)
    bpy.ops.wm.usd_export(
        filepath=str(target), export_animation=True, export_armatures=True,
        export_custom_properties=False, author_blender_name=False, convert_orientation=True,
        export_global_up_selection='Y', export_global_forward_selection='NEGATIVE_Z',
        export_lights=False, export_cameras=False, convert_world_material=False,
        generate_materialx_network=False, root_prim_path="/Arabian")


def skeleton(stage):
    prim, = [p for p in stage.Traverse() if p.IsA(UsdSkel.Skeleton)]
    return prim


def combine(directory):
    base = Usd.Stage.Open(str(directory / "idle.usdz"))
    stage = Usd.Stage.CreateInMemory()
    stage.GetRootLayer().TransferContent(base.GetRootLayer())
    stage.SetEndTimeCode(frames)
    rig = skeleton(stage)
    # A direct binding would take precedence over every variant.
    rig.RemoveProperty("skel:animationSource")
    variants = stage.GetDefaultPrim().GetVariantSets().AddVariantSet("Animation")
    for name, count in cycles.items():
        source = Usd.Stage.Open(str(directory / f"{name}.usdz"))
        animation, = [p for p in source.Traverse() if p.IsA(UsdSkel.Animation)]
        assert animation.GetAttribute("joints").Get() == rig.GetAttribute("joints").Get()
        path = rig.GetPath().AppendChild(name)
        Sdf.CopySpec(source.GetRootLayer(), animation.GetPath(), stage.GetRootLayer(), path)
        for attr in animation.GetAttributes():
            if attr.GetNumTimeSamples() < 2:
                continue
            dst = stage.GetPrimAtPath(path).GetAttribute(attr.GetName())
            dst.Clear()
            for frame in range(frames + 1):
                fraction = (frame * count % frames) / frames
                dst.Set(attr.Get(fraction * source.GetEndTimeCode()), frame)
        variants.AddVariant(name.title())
        variants.SetVariantSelection(name.title())
        with variants.GetVariantEditContext():
            UsdSkel.BindingAPI(rig).CreateAnimationSourceRel().SetTargets([path])
    return stage


def verify(package):
    stage = Usd.Stage.Open(str(package))
    stage.SetEditTarget(stage.GetSessionLayer())
    rig = skeleton(stage)
    variants = stage.GetDefaultPrim().GetVariantSet("Animation")
    assert variants.GetVariantSelection() == package.stem.title()
    assert set(variants.GetVariantNames()) == {name.title() for name in cycles}
    for name in cycles:
        variants.SetVariantSelection(name.title())
        path, = rig.GetRelationship("skel:animationSource").GetTargets()
        assert path.name == name
        rotations = UsdSkel.Animation.Get(stage, path).GetRotationsAttr()
        assert rotations.GetNumTimeSamples() == frames + 1
        assert rotations.Get(0) == rotations.Get(frames)
        assert rotations.Get(0) != rotations.Get(12)
    print(package.name, "verified all five animation bindings and loops")


def build(directory):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.fps = 60
    bpy.ops.import_scene.gltf(filepath=str(models / "arabian.glb"))
    rig = next(obj for obj in bpy.context.scene.objects if obj.type == "ARMATURE")
    rig.animation_data.use_nla = False
    for image in bpy.data.images:
        image.filepath_raw = "//" + image.name + ".jpg"
    for name in cycles:
        export_clip(rig, bpy.data.actions[name], directory / f"{name}.usdz")

    stage = combine(directory)
    with ZipFile(directory / "idle.usdz") as archive:
        textures = [path for path in archive.namelist() if path.startswith("textures/")]
        archive.extractall(directory, textures)
    output = directory / "output"
    output.mkdir()
    for name in cycles:
        stage.GetDefaultPrim().GetVariantSet("Animation").SetVariantSelection(name.title())
        layer = directory / f"{name}.usdc"
        # Export the layer directly. Flattening the stage removes the variants.
        stage.GetRootLayer().Export(str(layer))
        package = output / f"{name}.usdz"
        with Sdf.ZipFileWriter.CreateNew(str(package)) as writer:
            writer.AddFile(str(layer), layer.name)
            for path in textures:
                writer.AddFile(str(directory / path), path)
        verify(package)
    for package in output.glob("*.usdz"):
        package.replace(models / package.name)


with TemporaryDirectory(dir=models.parent.parent / ".work") as tmp:
    build(Path(tmp))
