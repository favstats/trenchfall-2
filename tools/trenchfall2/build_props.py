"""Scanned Poly Haven props, decimated and re-textured at game size -> props.glb"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import *
reset(); P = {'wooden_military_crate': ('crate', 2600, 512), 'old_military_crate': ('ammo', 3000, 512), 'vintage_radio_transceiver': ('radio', 5000, 512), 'wooden_lantern_01': ('lantern', 2200, 512), 'wine_barrel_01': ('barrel', 1800, 512), 'tree_stump_01': ('stump', 2600, 512), 'dead_tree_trunk_02': ('log', 3200, 512), 'root_cluster_01': ('roots', 4200, 512), 'barrel_stove': ('stove', 3000, 512), 'metal_jerrycan_green': ('can', 1400, 256), 'cannon_01': ('cannon', 5000, 512), 'old_gas_mask': ('mask', 3200, 512)}
keep = []
for n, (k, tris, tx) in P.items():
    bf = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=f'{RAW}/models/{n}/{n}.gltf'); nw = [o for o in bpy.data.objects if o not in bf]; ms = [o for o in nw if o.type == 'MESH']; bpy.context.view_layer.update()
    if k == 'ammo': ms = [o for o in ms if o.matrix_world.translation.x == o.matrix_world.translation.x and (o.name.endswith('_a') or '_a.' in o.name or 'crate_a' in o.name)] or ms
    bpy.ops.object.select_all(action='DESELECT')
    for o in ms: o.data = o.data.copy(); mw = o.matrix_world.copy(); o.parent = None; o.data.transform(mw); o.matrix_world = Matrix(); o.select_set(True)
    bpy.context.view_layer.objects.active = ms[0]
    if len(ms) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = o.data.name = k; c = [v.co for v in o.data.vertices]; mn = [min(v[i] for v in c) for i in range(3)]; mx = [max(v[i] for v in c) for i in range(3)]; o.data.transform(Matrix.Translation((-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]))); t = sum(len(p.vertices) - 2 for p in o.data.polygons)
    if t > tris: only(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / t; bpy.ops.object.modifier_apply(modifier='d')
    for s in o.material_slots:
        for nd in s.material.node_tree.nodes:
            if nd.type == 'TEX_IMAGE' and nd.image and nd.image.size[0] > tx: nd.image.scale(tx, tx); nd.image.pack()
    print(k, [round(mx[i] - mn[i], 2) for i in range(3)], sum(len(p.vertices) - 2 for p in o.data.polygons), len(o.material_slots)); keep.append(o)
bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in keep]; bpy.ops.export_scene.gltf(filepath=OUT + '/props.glb', use_selection=True, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=84, export_animations=False, export_yup=True); print('PROPS', round(os.path.getsize(OUT + '/props.glb') / 1e6, 2))
