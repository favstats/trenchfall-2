"""Shared Blender helpers for the Trenchfall 2 asset build (run headless with BLENDER_USER_RESOURCES pointing at an isolated folder)."""
import bpy, os, sys, math, importlib
from mathutils import Vector, Matrix
W = os.environ['TF2_WORK']; RAW = W + '/raw'; MH = W + '/ex/mh'
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'trenchfall2', 'assets')
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def mpfb():
    bpy.ops.preferences.addon_enable(module='bl_ext.user_default.mpfb')
    b = 'bl_ext.user_default.mpfb.services.'
    return importlib.import_module(b + 'humanservice').HumanService, importlib.import_module(b + 'targetservice').TargetService
def gpu(samples=24, res=(900, 900)):
    s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences if 'cycles' in bpy.context.preferences.addons else None
    if not p: bpy.ops.preferences.addon_enable(module='cycles'); p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'METAL'; p.get_devices()
    if hasattr(p, 'kernel_optimization_level'): p.kernel_optimization_level = 'OFF'
    for d in p.devices: d.use = True
    s.cycles.device = 'GPU'; s.render.use_simplify = True; s.cycles.texture_limit_render = '2048'; s.cycles.use_auto_tile = False; s.cycles.samples = samples; s.cycles.use_denoising = True; s.render.resolution_x, s.render.resolution_y = res; s.view_settings.view_transform = 'AgX'
def studio(key=900):
    w = bpy.data.worlds.new('w'); bpy.context.scene.world = w; w.use_nodes = True; w.node_tree.nodes['Background'].inputs[0].default_value = (.32, .35, .4, 1); w.node_tree.nodes['Background'].inputs[1].default_value = .55
    for loc, e, c, sz in [((3, -4, 4), key, (1, .93, .82), 2), ((-4, -2, 2.5), key * .35, (.7, .82, 1), 3), ((1.5, 4, 3.5), key * .8, (.8, .9, 1), 1.5)]:
        l = bpy.data.lights.new('l', 'AREA'); l.energy = e * .5; l.color = c; l.size = sz; o = bpy.data.objects.new('l', l); o.location = loc; bpy.context.collection.objects.link(o); o.rotation_euler = (Vector((0, 0, 1)) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
def shoot(path, loc, target, lens=50):
    c = bpy.data.cameras.new('c'); c.lens = lens; o = bpy.data.objects.new('c', c); bpy.context.collection.objects.link(o); o.location = loc; o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    bpy.context.scene.camera = o; bpy.context.scene.render.filepath = path; bpy.ops.render.render(write_still=True)
def only(o):
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def apply_mods(o, keep=('ARMATURE',)):
    only(o)
    if o.data.shape_keys: bpy.ops.object.shape_key_remove(all=True, apply_mix=True)
    for m in list(o.modifiers):
        if m.type in keep: continue
        try: bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception as e: print('mod', m.name, e); o.modifiers.remove(m)
