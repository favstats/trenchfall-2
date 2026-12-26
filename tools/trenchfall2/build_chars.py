"""Builds the Trenchfall 2 cast: MakeHuman body (CC0) + tailored WW1 kit -> one baked atlas, 3 LODs, GLB.
TF2_WORK=<work> blender -b --python build_chars.py -- name[,name] [--preview] [--size 2048]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import *
import bmesh, random, time, numpy as np
from mathutils import noise
A = sys.argv[sys.argv.index('--') + 1:]; NAMES = A[0].split(','); PREVIEW = '--preview' in A; SIZE = int(A[A.index('--size') + 1]) if '--size' in A else 2048
TD = os.environ['BLENDER_USER_RESOURCES'] + '/extensions/user_default/mpfb/data/targets/'
GREY = (.105, .115, .092); KHAKI = (.165, .125, .068); COAT = (.075, .078, .07)
CAST = {
 'grunt': dict(age=.62, muscle=.42, weight=.32, height=.52, skin='z', wool=GREY, helmet='stahl', gear=1, dirt=.75, blood=.5, mouth=.55),
 'rotter': dict(age=.75, muscle=.3, weight=.22, height=.56, skin='z', wool=(.12, .10, .075), helmet=None, gear=0, torn=1, dirt=.85, blood=.9, mouth=.9),
 'gasser': dict(age=.55, muscle=.4, weight=.93, height=.45, skin='z', wool=(.10, .105, .07), helmet='stahl', mask=1, coat=1, gear=1, tank=1, dirt=.8, blood=.35, mouth=0),
 'officer': dict(age=.8, muscle=.3, weight=.2, height=.72, skin='z', wool=COAT, helmet='cap', coat=1, gear=0, belt=1, dirt=.55, blood=.75, mouth=1.35),
 'brute': dict(age=.5, muscle=1, weight=.78, height=.8, skin='z', wool=(.09, .095, .08), helmet='stahl', plate=1, gear=1, dirt=.85, blood=.7, mouth=.8),
 'heap': dict(age=.6, muscle=.95, weight=.95, height=.85, skin='z', wool=(.085, .08, .068), helmet=None, torn=1, heap=1, gear=0, dirt=.9, blood=1, mouth=1.4),
 'arms': dict(age=.48, muscle=.6, weight=.45, height=.55, skin='h', wool=KHAKI, helmet=None, gear=0, dirt=.45, blood=.12, mouth=0, arms=1),
 'tommy': dict(age=.48, muscle=.6, weight=.45, height=.55, skin='h', wool=KHAKI, helmet='brodie', gear=1, dirt=.5, blood=.05, mouth=0, grip=1),
}
BN = 'pelvis spine_01 spine_02 spine_03 clavicle_l upperarm_l lowerarm_l hand_l clavicle_r upperarm_r lowerarm_r hand_r neck_01 head thigh_l calf_l foot_l ball_l thigh_r calf_r foot_r ball_r'.split()
sm = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(max(0, min(1, (x - a) / (b - a))))

# ------------------------------------------------------------------ materials (high detail, procedural, baked later)
def img(path, cs='sRGB'):
    i = bpy.data.images.load(path, check_existing=True); i.colorspace_settings.name = cs; return i
class M:
    def __init__(s, name):
        s.m = bpy.data.materials.new(name); s.m.use_nodes = True; s.t = s.m.node_tree; s.n = s.t.nodes; s.b = s.n['Principled BSDF']; s.b.inputs['Specular IOR Level'].default_value = .3; s.geo = s.n.new('ShaderNodeNewGeometry'); s.pos = s.geo.outputs['Position']; s.bumpn = None
    def N(s, k, **kw):
        n = s.n.new('ShaderNode' + k)
        for a, v in kw.items(): setattr(n, a, v)
        return n
    def link(s, a, b): s.t.links.new(a, b)
    def val(s, sock, v):
        if hasattr(v, 'is_output'): return s.link(v, sock)
        if sock.type == 'RGBA': v = (*v, 1) if isinstance(v, tuple) and len(v) == 3 else v if isinstance(v, tuple) else (v, v, v, 1)
        sock.default_value = v
    def math(s, op, a, b=0., c=None, clamp=False):
        n = s.N('Math', operation=op, use_clamp=clamp); s.val(n.inputs[0], a); s.val(n.inputs[1], b)
        if c is not None: s.val(n.inputs[2], c)
        return n.outputs[0]
    def noise(s, sc, det=4, rough=.55, dist=0, vec=None):
        n = s.N('TexNoise'); n.inputs['Scale'].default_value = sc; n.inputs['Detail'].default_value = det; n.inputs['Roughness'].default_value = rough; n.inputs['Distortion'].default_value = dist; s.link(vec or s.pos, n.inputs['Vector']); return n.outputs[0]
    def ramp(s, v, a, b):
        n = s.N('MapRange', interpolation_type='SMOOTHSTEP'); s.val(n.inputs[0], v); n.inputs[1].default_value = a; n.inputs[2].default_value = b; return n.outputs[0]
    def mix(s, f, a, b, mode='MIX'):
        n = s.N('Mix', data_type='RGBA', blend_type=mode); s.val(n.inputs[0], f); s.val(n.inputs[6], a); s.val(n.inputs[7], b); return n.outputs[2]
    def tex(s, name, scale, kind='diff'):
        n = s.N('TexImage', projection='BOX', projection_blend=.25); n.image = img(f'{RAW}/tex/{name}_{kind}.jpg', 'sRGB' if kind == 'diff' else 'Non-Color'); mp = s.N('Mapping'); mp.inputs['Scale'].default_value = (scale,) * 3; s.link(s.pos, mp.inputs[0]); s.link(mp.outputs[0], n.inputs[0]); return n.outputs[0]
    def z(s): n = s.N('SeparateXYZ'); s.link(s.pos, n.inputs[0]); return n.outputs
    def bump(s, h, strength=.4, dist=.004):
        n = s.N('Bump'); n.inputs['Strength'].default_value = strength; n.inputs['Distance'].default_value = dist; s.link(h, n.inputs['Height'])
        if s.bumpn: s.link(s.bumpn, n.inputs['Normal'])
        s.bumpn = n.outputs[0]
    def out(s, col, rough, glow=None): s.val(s.b.inputs['Base Color'], col); s.val(s.b.inputs['Roughness'], rough); (s.bumpn and s.link(s.bumpn, s.b.inputs['Normal'])); return s.m
    def grime(s, col, rough, c, H):
        """mud climbing from the boots, blood from the mouth and in patches"""
        x, y, z = s.z(); n1 = s.noise(5.5, 6, .62, .4); n2 = s.noise(34, 5, .6); h = s.math('DIVIDE', z, H)
        lvl = s.math('ADD', s.math('MULTIPLY', h, -1.25), s.math('ADD', s.math('MULTIPLY', n1, 1.15), s.math('MULTIPLY', n2, .28))); mud = s.ramp(lvl, .52 - .32 * c['dirt'], .98 - .32 * c['dirt'])
        mc = s.mix(n2, (.030, .021, .013), (.085, .060, .038)); col = s.mix(s.math('MULTIPLY', mud, .93), col, mc); rough = s.math('ADD', rough, s.math('MULTIPLY', mud, .08), clamp=True); s.bump(s.math('MULTIPLY', mud, n2), .5, .006)
        if c['blood'] > 0:
            b1 = s.noise(7.5, 7, .68, 1.2); lv = s.math('ADD', b1, s.math('MULTIPLY', s.ramp(h, .45, .9), .10 * c['blood'])); bl = s.ramp(lv, .70 - .13 * c['blood'], .76 - .13 * c['blood']); col = s.mix(s.math('MULTIPLY', bl, .94), col, s.mix(n2, (.011, .0012, .0008), (.044, .0035, .002))); rough = s.mix(bl, rough, .42)
        return col, rough
def cloth(name, base, c, H, tex='poly_wool_herringbone', sc=5., wrap=None, var=.35):
    s = M(name); t = s.tex(tex, sc); bw = s.N('RGBToBW'); s.link(t, bw.inputs[0]); n = s.noise(3.2, 5, .6); f = s.math('MULTIPLY_ADD', bw.outputs[0], .9, .62); col = s.mix(1., base, s.mix(n, (1 - var,) * 3, (1 + var,) * 3), 'MULTIPLY'); col = s.mix(1., col, s.N('CombineColor').outputs[0] if False else s.gray(f), 'MULTIPLY')
    pt = s.ramp(s.geo.outputs['Pointiness'], .505, .56); col = s.mix(s.math('MULTIPLY', pt, .35), col, s.mix(.6, base, (.2, .18, .14))); s.bump(bw.outputs[0], .55, .002); s.bump(s.noise(26, 4, .6, .6), .35, .006); s.bump(s.noise(8, 3, .5, 1.6), .45, .02)
    if wrap:
        w = s.N('TexWave', wave_type='BANDS', bands_direction='Z', wave_profile='SAW'); mp = s.N('Mapping'); mp.inputs['Rotation'].default_value = (.16, .1, 0); s.link(s.pos, mp.inputs[0]); s.link(mp.outputs[0], w.inputs[0]); w.inputs['Scale'].default_value = wrap; w.inputs['Distortion'].default_value = .5; s.bump(w.outputs[1], .9, .008); col = s.mix(s.ramp(w.outputs[1], .16, .0), col, (.015, .013, .01))
    col, r = s.grime(col, .93, c, H); return s.out(col, r)
def _gray(s, v): n = s.N('CombineColor'); [s.link(v, n.inputs[i]) for i in range(3)]; return n.outputs[0]
M.gray = _gray
def leather(name, base, c, H):
    s = M(name); t = s.tex('brown_leather', 6.); bw = s.N('RGBToBW'); s.link(t, bw.inputs[0]); col = s.mix(1., base, s.gray(s.math('MULTIPLY_ADD', bw.outputs[0], 2.2, .5)), 'MULTIPLY'); s.bump(bw.outputs[0], .5, .003); s.bump(s.noise(30, 4), .3, .004); col, r = s.grime(col, .52, c, H); return s.out(col, r)
def steel(name, base, c, H, rust=.5):
    s = M(name); n = s.noise(9, 7, .7, .3); r1 = s.ramp(n, .62 - rust * .22, .72 - rust * .2); t = s.mix(1., s.tex('rusty_metal_02', 2.5), (.30, .22, .19), 'MULTIPLY'); col = s.mix(r1, s.mix(s.noise(3), tuple(v * .75 for v in base), tuple(v * 1.2 for v in base)), t); pt = s.ramp(s.geo.outputs['Pointiness'], .52, .6); col = s.mix(s.math('MULTIPLY', pt, .35), col, (.16, .15, .13)); s.bump(s.noise(60, 4), .15, .002); s.bump(r1, .3, .001); col, r = s.grime(col, s.math('ADD', .5, s.math('MULTIPLY', r1, .35)), {**c, 'dirt': c['dirt'] * .55, 'blood': c['blood'] * .6}, H); return s.out(col, r)
def flat(name, col, rough, glow=0):
    s = M(name); s.b.inputs['Emission Color'].default_value = (1, 1, 1, 1); s.b.inputs['Emission Strength'].default_value = glow; return s.out(col, rough)
def skin(c, H, eyes, mouth):
    s = M('skin'); uv = s.N('UVMap'); uv.uv_map = 'mh'
    def t(p, cs='sRGB'): n = s.N('TexImage'); n.image = img(p, cs); s.link(uv.outputs[0], n.inputs[0]); return n.outputs[0]
    K = MH + '/skins/'
    if c['skin'] == 'h':
        col = t(K + 'young_caucasian_male/young_lightskinned_male_diffuse.png'); col = s.mix(.32, col, (.2, .12, .08), 'MULTIPLY'); s.bump(s.noise(420, 3), .12, .001); rough = .55
    else:
        a = t(K + 'sohh_female_zombie_skin/sohh_Zombie_Female_diffuse.png'); b = t(K + 'old_caucasian_male/old_lightskinned_male_diffuse.png'); bw = s.N('RGBToBW'); s.link(b, bw.inputs[0]); col = s.mix(.75, a, s.gray(s.math('MULTIPLY', bw.outputs[0], 1.5)), 'MULTIPLY')
        hs = s.N('HueSaturation'); hs.inputs['Saturation'].default_value = .72; hs.inputs['Value'].default_value = .78; s.link(col, hs.inputs['Color']); col = s.mix(s.noise(6, 5, .6), s.mix(1., hs.outputs[0], (.82, .88, .68), 'MULTIPLY'), s.mix(1., hs.outputs[0], (.78, .70, .62), 'MULTIPLY'))
        v = s.N('TexVoronoi', feature='DISTANCE_TO_EDGE'); v.inputs['Scale'].default_value = 17; dn = s.N('Mix', data_type='VECTOR'); dn.inputs[0].default_value = .12; s.link(s.pos, dn.inputs[4]); nn = s.N('TexNoise'); nn.inputs['Scale'].default_value = 9; s.link(s.pos, nn.inputs[0]); s.link(nn.outputs[1], dn.inputs[5]); s.link(dn.outputs[1], v.inputs[0]); vein = s.math('MULTIPLY', s.ramp(v.outputs[0], .035, .0), s.ramp(s.noise(4), .45, .65)); col = s.mix(s.math('MULTIPLY', vein, .5), col, (.055, .045, .075))
        s.bump(t(K + 'sohh_female_zombie_skin/sohh_Zombie_Female_bump.png', 'Non-Color'), .8, .006); s.bump(s.noise(130, 5, .7), .35, .003); s.bump(bw.outputs[0], .6, .004); rough = s.math('SUBTRACT', .62, s.math('MULTIPLY', s.noise(20), .25))
        rot = s.ramp(s.noise(11, 6, .7, .8), .60, .66); col = s.mix(s.math('MULTIPLY', rot, .85), col, s.mix(s.noise(50), (.10, .012, .008), (.20, .05, .028))); s.bump(s.math('SUBTRACT', 1., rot), .8, .008)
    def near(p, r0, r1):
        d = s.N('VectorMath', operation='DISTANCE'); s.link(s.pos, d.inputs[0]); d.inputs[1].default_value = p; return s.ramp(s.math('ADD', d.outputs[1], s.math('MULTIPLY', s.noise(45, 4), .018)), r1, r0)
    if c['skin'] == 'z':
        for e in eyes: col = s.mix(s.math('MULTIPLY', near(e, .016, .044), .93), col, (.035, .012, .014))
        if mouth: col = s.mix(s.math('MULTIPLY', near(mouth, .02, .062), .9), col, (.055, .005, .004)); col = s.mix(s.math('MULTIPLY', near(mouth - Vector((0, 0, .06)), .02, .06), .8), col, (.07, .006, .004))
    else:
        col = s.mix(s.math('MULTIPLY', s.ramp(s.noise(9, 6, .65), .5, .68), .6), col, (.05, .034, .022))
    col, r = s.grime(col, rough, {**c, 'dirt': c['dirt'] * .4, 'blood': c['blood'] * .55}, H); return s.out(col, r)

# ------------------------------------------------------------------ geometry helpers
def dup(src, name, keep=None):
    o = src.copy(); o.data = src.data.copy(); o.name = name; o.parent = None; o.modifiers.clear(); bpy.context.collection.objects.link(o)
    if keep: cut(o, keep)
    return o
def cut(o, keep):
    """keep(v, dominant bone, {group:weight}) decides which vertices survive"""
    bm = bmesh.new(); bm.from_mesh(o.data); dl = bm.verts.layers.deform.verify(); gn = {g.index: g.name for g in o.vertex_groups}; kill = []
    for v in bm.verts:
        w = {gn[i]: x for i, x in v[dl].items()}; bw = {}
        for k, x in w.items():
            k2 = k if k in BN else 'hand_' + k[-1] if k.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb') else None
            if k2: bw[k2] = bw.get(k2, 0) + x
        d = max(bw, key=bw.get) if bw else None
        if not keep(v, d, w): kill.append(v)
    bmesh.ops.delete(bm, geom=kill, context='VERTS'); bm.to_mesh(o.data); bm.free()
def edit(o, f):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); r = f(bm); bm.normal_update(); bm.to_mesh(o.data); bm.free(); o.data.update(); return r
def subdiv(o, n=1):
    only(o); m = o.modifiers.new('s', 'SUBSURF'); m.levels = n; bpy.ops.object.modifier_apply(modifier='s')
def inflate(o, f, folds=0, fs=9., seed=0):
    def g(bm):
        off = {}
        for v in bm.verts:
            d = f(v.co); p = v.co * fs + Vector((seed, seed * 2, 0))
            if folds: n = noise.noise(Vector((p.x * .8, p.y * .8, p.z * 1.7 + noise.noise(p * .6) * 2.2))); r = 1 - abs(n) * 2; d += folds * (r * r * (1 if r > 0 else -.4) - .25)
            off[v] = v.normal * d
        for v, d in off.items(): v.co += d
    edit(o, g)
def solid(o, t):
    only(o); m = o.modifiers.new('so', 'SOLIDIFY'); m.thickness = t; m.offset = -1; m.use_rim = True; bpy.ops.object.modifier_apply(modifier='so')
def new(name, bm):
    me = bpy.data.meshes.new(name); bm.normal_update(); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); return o
def rigid(o, bone, w=1.):
    g = o.vertex_groups.get(bone) or o.vertex_groups.new(name=bone); g.add(range(len(o.data.vertices)), w, 'REPLACE')
def transfer(o, src):
    for g in src.vertex_groups:
        if g.name in BN and g.name not in o.vertex_groups: o.vertex_groups.new(name=g.name)
    only(o); m = o.modifiers.new('dt', 'DATA_TRANSFER'); m.object = src; m.use_vert_data = True; m.data_types_verts = {'VGROUP_WEIGHTS'}; m.vert_mapping = 'POLYINTERP_NEAREST'; m.layers_vgroup_select_src = 'ALL'; m.layers_vgroup_select_dst = 'NAME'; bpy.ops.object.modifier_apply(modifier='dt')
def box(sx, sy, sz, bev=.004):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); [setattr(v, 'co', Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz))) for v in bm.verts]; bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bev, segments=2, affect='EDGES'); return new('box', bm)
def caster(objs):
    from mathutils.bvhtree import BVHTree
    bm = bmesh.new()
    for o in objs: bm.from_mesh(o.data)
    t = BVHTree.FromBMesh(bm); return t
def strap(t, pts, w=.02, th=.005, n=26, closed=False, lift=.004):
    """a flat webbing strip shrink-wrapped to the body along a poly-line of (pos) hints"""
    P = [Vector(p) for p in pts]; seg = []; L = len(P) if closed else len(P) - 1
    for i in range(n if closed else n + 1):
        u = i / n * L; k = int(min(u, L - 1e-6)); f = u - k; q = P[k].lerp(P[(k + 1) % len(P)], f); h = t.find_nearest(q); seg.append((h[0] + h[1] * lift, h[1]))
    for _ in range(4):
        q = [(x[0].copy(), x[1].copy()) for x in seg]
        for i in range(len(seg)):
            if not closed and i in (0, len(seg) - 1): continue
            a, b_ = q[i - 1], q[(i + 1) % len(seg)]; m = (a[0] + b_[0]) * .5; d = m - q[i][0]; nn = q[i][1]; d -= nn * min(0, d.dot(nn)); seg[i] = (q[i][0] + d * .6, (a[1] + b_[1] + nn * 2).normalized())
    bm = bmesh.new(); rows = []
    for i, (p, nr) in enumerate(seg):
        a = seg[(i - 1) % len(seg)][0] if closed or i else p; b = seg[(i + 1) % len(seg)][0] if closed or i < len(seg) - 1 else p; d = (b - a).normalized(); s = nr.cross(d).normalized(); rows.append([bm.verts.new(p + s * w * x + nr * y) for x, y in ((-.5, 0), (-.46, th), (.46, th), (.5, 0))])
    for i in range(len(rows) if closed else len(rows) - 1):
        a, b = rows[i], rows[(i + 1) % len(rows)]
        for k in range(3): bm.faces.new((a[k], b[k], b[k + 1], a[k + 1]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return new('strap', bm)
def revolve(prof, n=36, name='rev'):
    """prof(theta) -> [(r, z)...]; theta 0 faces forward (-Y)"""
    bm = bmesh.new(); rows = []
    for i in range(n):
        a = i / n * math.tau; rows.append([bm.verts.new((math.sin(a) * r, -math.cos(a) * r, z)) for r, z in prof(a)])
    for i in range(n):
        for k in range(len(rows[0]) - 1): bm.faces.new((rows[i][k], rows[(i + 1) % n][k], rows[(i + 1) % n][k + 1], rows[i][k + 1]))
    top = [r[0] for r in rows]; bm.faces.new(top); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); return new(name, bm)

def build(name):
    c = dict(CAST[name]); t0 = time.time(); random.seed(name); reset(); HS, TS = mpfb(); mc = TS.get_default_macro_info_dict(); mc.update(gender=1, race=dict(asian=0, caucasian=1, african=0), **{k: c[k] for k in ('age', 'muscle', 'weight', 'height')})
    b = HS.create_human(macro_detail_dict=mc, detailed_helpers=True); T = []
    if c['skin'] == 'z':
        T = [('cheek/l-cheek-volume-decr', .9), ('cheek/r-cheek-volume-decr', .9), ('cheek/l-cheek-bones-incr', .7), ('cheek/r-cheek-bones-incr', .7), ('head/head-age-incr', .8), ('neck/neck-scale-horiz-decr', .45), ('eyes/l-eye-bag-incr', 1), ('eyes/r-eye-bag-incr', 1), ('asym/asym-jaw-1-l', random.uniform(.2, .9)), ('asym/asym-cheek-1-r', random.uniform(.2, .9)), ('expression/units/caucasian/mouth-open', c['mouth']), ('expression/units/caucasian/mouth-retraction', .5 * min(1, c['mouth'])), ('expression/units/caucasian/nose-compression', .5), ('expression/units/caucasian/eyebrows-left-down', .8), ('expression/units/caucasian/eyebrows-right-down', .5)]
        if c['weight'] < .5: T.append(('head/head-fat-decr', .8))
    for p, w in T:
        if w: TS.load_target(b, TD + p + '.target.gz', weight=w)
    rig = HS.add_builtin_rig(b, 'game_engine'); E = HS.add_mhclo_asset(MH + '/eyes/low-poly/low-poly.mhclo', b, asset_type='Eyes', subdiv_levels=0, material_type='GAMEENGINE'); Th = HS.add_mhclo_asset(MH + '/teeth/teeth_base/teeth_base.mhclo', b, asset_type='Teeth', subdiv_levels=0, material_type='GAMEENGINE')
    only(b); bpy.ops.object.shape_key_remove(all=True, apply_mix=True) if b.data.shape_keys else None; b.modifiers.clear()
    # curl the fingers: claws for the dead, a rifle grip for the living
    bpy.context.view_layer.update(); parts = [b, E, Th]; only(rig); bpy.ops.object.mode_set(mode='POSE'); curl = 0 if c.get('arms') else 58 if c.get('grip') else 30
    for pb in rig.pose.bones:
        f, *r = pb.name.split('_'); s = pb.name[-1]
        if f in ('index', 'middle', 'ring', 'pinky', 'thumb') and len(r) == 2:
            pb.rotation_mode = 'XYZ'; k = curl * (random.uniform(.55, 1.35) if not c.get('grip') else 1) * (.45 if f == 'thumb' else 1); pb.rotation_euler = (math.radians(k), 0, 0)
    bpy.ops.object.mode_set(mode='OBJECT')
    for o in parts:
        for m in list(o.modifiers): o.modifiers.remove(m)
        only(o); m = o.modifiers.new('arm', 'ARMATURE'); m.object = rig; bpy.ops.object.modifier_apply(modifier='arm'); mw = o.matrix_world.copy(); o.parent = None; o.data.transform(mw); o.matrix_world = Matrix()
    only(rig); bpy.ops.object.mode_set(mode='POSE'); bpy.ops.pose.armature_apply(selected=False); bpy.ops.object.mode_set(mode='OBJECT')
    J = {x.name: rig.matrix_world @ x.head_local for x in rig.data.bones}; TL = {x.name: rig.matrix_world @ x.tail_local for x in rig.data.bones}; gm = {g.index: g.name for g in b.vertex_groups}
    def gmean(n): i = b.vertex_groups[n].index; P = [v.co for v in b.data.vertices if any(g.group == i for g in v.groups)]; return sum(P, Vector()) / len(P)
    isg = lambda n: (lambda v, d, w: n in w); eyes = [gmean('helper-l-eye'), gmean('helper-r-eye')]; body = dup(b, 'body', isg('body')); H = max(v.co.z for v in body.data.vertices); th = gmean('helper-upper-teeth'); mouth = Vector((0, min(v.co.y for v in body.data.vertices if abs(v.co.z - th.z) < .012 and abs(v.co.x) < .02), th.z - .008))
    hipz, kz, az, nz, wz = J['thigh_l'].z, J['calf_l'].z, J['foot_l'].z, J['neck_01'].z, J['spine_02'].z; armb = ('clavicle_l', 'clavicle_r', 'upperarm_l', 'upperarm_r', 'lowerarm_l', 'lowerarm_r'); trunk = ('pelvis', 'spine_01', 'spine_02', 'spine_03', 'neck_01', 'head') + armb
    fat = .012 + .006 * c['weight']; out = []; add = lambda o, m: (o.data.materials.clear(), o.data.materials.append(m), out.append(o), o)[-1]
    wrist = lambda v: min((v.co - J['hand_l']).length, (v.co - J['hand_r']).length)
    m_sk = skin(c, H, eyes, mouth); m_wool = cloth('wool', c['wool'], c, H); m_tr = cloth('trouser', tuple(x * .82 for x in c['wool']), c, H); m_put = cloth('puttee', tuple(x * 1.1 for x in c['wool']), c, H, sc=8, wrap=5.2); m_lea = leather('leather', (.11, .062, .034), c, H); m_boot = leather('boot', (.05, .034, .024), c, H); m_web = cloth('web', (.20, .165, .10) if name == 'tommy' else (.12, .08, .05), c, H, tex='wool_boucle', sc=10)
    m_st = steel('steel', (.105, .12, .09) if name != 'tommy' else (.12, .105, .062), c, H, .55 if c['skin'] == 'z' else .15); m_rust = steel('rust', (.11, .105, .09), c, H, 1.0)
    # --- skin that still shows
    torn = c.get('torn'); inz = nz - .035
    body.data.uv_layers[0].name = 'mh'
    def kb(v, d, w):
        if d in ('head', 'neck_01'): return v.co.z > inz - .05
        if d and (d.startswith('hand') or d.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb')) or (d and d.startswith('lowerarm') and wrist(v) < .06): return True
        n = d or max(w, key=w.get, default='')
        if n.split('_')[0] in ('index', 'middle', 'ring', 'pinky', 'thumb'): return True
        return bool(torn) and v.co.z > hipz - .02
    cut(body, kb); add(body, m_sk)
    gl = flat('eye', (.62, .6, .5) if c['skin'] == 'z' else (.55, .5, .45), .12, 1. if c['skin'] == 'z' else 0); 
    if c['skin'] == 'z':
        g_ = M('eye'); near = [g_.N('VectorMath', operation='DISTANCE') for _ in eyes]
        for q, e in zip(near, eyes): g_.link(g_.pos, q.inputs[0]); q.inputs[1].default_value = Vector((e.x, min(v.co.y for v in E.data.vertices), e.z))
        d = g_.math('MINIMUM', near[0].outputs[1], near[1].outputs[1]); ir = g_.ramp(d, .0072, .0060); pu_ = g_.ramp(d, .0030, .0022); col = g_.mix(g_.ramp(g_.noise(300, 3), .5, .65), (.50, .44, .34), (.32, .10, .07)); col = g_.mix(ir, col, (.55, .60, .56)); col = g_.mix(pu_, col, (.10, .10, .10)); gw = g_.math('MULTIPLY', ir, g_.math('SUBTRACT', 1., g_.math('MULTIPLY', pu_, .8))); g_.b.inputs['Emission Color'].default_value = (1, 1, 1, 1); g_.link(gw, g_.b.inputs['Emission Strength']); gl = g_.out(col, .12)
    if c['skin'] == 'h': gl = M('eye'); ti = gl.N('TexImage'); ti.image = img(MH + '/eyes/materials/brown_eye.png'); gl.out(ti.outputs[0], .1); gl = gl.m
    E.data.uv_layers[0].name = 'mh'; Th.data.uv_layers[0].name = 'mh'; add(E, gl); tm = M('teeth'); n1 = tm.noise(140, 4); add(Th, tm.out(tm.mix(n1, (.10, .055, .025), (.36, .29, .17)) if c['skin'] == 'z' else (.5, .45, .36), .35))
    tights = dup(b, 'tights', isg('helper-tights')); skirt = dup(b, 'skirt', isg('helper-skirt'))
    # --- trousers, puttees, boots
    tr = dup(tights, 'trousers', lambda v, d, w: v.co.z < hipz + .13 and v.co.z > kz - .10 and d not in armb and not d.startswith('hand')); subdiv(tr); inflate(tr, lambda p: fat * .8 + .016 * sm(kz - .02, kz + .16, p.z) * (1 - sm(hipz - .05, hipz + .1, p.z)), .011, 11, 1); add(tr, m_tr)
    pu = dup(tights, 'puttee', lambda v, d, w: v.co.z < kz - .035 and v.co.z > az - .015 and d not in armb); subdiv(pu); inflate(pu, lambda p: .010, .002, 20, 2); add(pu, m_put)
    bo = dup(tights, 'boots', lambda v, d, w: v.co.z < az + .085); subdiv(bo); inflate(bo, lambda p: .013, .0025, 24, 3)
    def sole(bm):
        for v in bm.verts:
            if v.co.z < .03: v.co.z = max(-.004, v.co.z * .4); k = 1.0
        for f in [f for f in bm.faces if f.normal.z < -.6 and f.calc_center_median().z < .02]: f.material_index = 0
    edit(bo, sole); add(bo, m_boot)
    # --- tunic or torn shirt
    top = nz + .012; tu = dup(tights, 'tunic', lambda v, d, w: (d in trunk or d.startswith('thigh') and v.co.z > hipz + .02) and v.co.z > hipz - .01 and v.co.z < top + .03 and wrist(v) > .012); subdiv(tu, 1)
    inflate(tu, lambda p: fat + .010 * sm(hipz, wz, p.z) + .006 * sm(.2, .45, abs(p.x)), .013, 8.5, 5)
    if torn:
        def rip(bm):
            bmesh.ops.triangulate(bm, faces=bm.faces[:], quad_method='SHORT_EDGE'); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=1); bmesh.ops.triangulate(bm, faces=bm.faces[:])
            kill = [f for f in bm.faces if (lambda q: noise.noise(q * 5.5 + Vector((3, 1, 7))) + .5 * noise.noise(q * 17) + (.35 if abs(q.x) > .33 else 0) + (.12 if q.y < 0 else 0))(f.calc_center_median()) > .16]; bmesh.ops.delete(bm, geom=kill, context='FACES')
            seen = set(); 
            for v in bm.verts[:]:
                if v in seen: continue
                st, isl = [v], []; seen.add(v)
                while st: a = st.pop(); isl.append(a); [(seen.add(x), st.append(x)) for e in a.link_edges for x in [e.other_vert(a)] if x not in seen]
                if len(isl) < 160: bmesh.ops.delete(bm, geom=isl, context='VERTS')
            for _ in range(2):
                mv = {v: sum((e.other_vert(v).co for e in v.link_edges if e.is_boundary), Vector()) / 2 for v in bm.verts if sum(e.is_boundary for e in v.link_edges) == 2}
                for v, q in mv.items(): v.co = v.co.lerp(q, .6)
            for v in bm.verts:
                if v.is_boundary: v.co += v.normal * abs(noise.noise(v.co * 22)) * .03 - Vector((0, 0, abs(noise.noise(v.co * 31)) * .018))
        edit(tu, rip)
    if not c.get('arms'): solid(tu, .005)
    add(tu, m_wool)
    if not torn:
        lo = kz - .1 if c.get('coat') else hipz - .19; sk = dup(skirt, 'skirt', lambda v, d, w: v.co.z > lo); subdiv(sk); t2 = dup(tu, 't2', lambda v, d, w: abs(v.co.x) < .32 and not (d or '').startswith(('lowerarm', 'upperarm', 'hand'))); bvh = caster([tr, t2]); bpy.data.objects.remove(t2)
        def drape(bm):
            for v in bm.verts:
                f = sm(hipz + .1, lo, v.co.z); r = Vector((v.co.x, v.co.y, 0)); L = r.length or 1; d = r / L; a = math.atan2(d.x, -d.y); hit = bvh.ray_cast(Vector((d.x * .8, d.y * .8, v.co.z)), -d); base = max(L, (.8 - hit[3]) if hit[0] else L); v.co = d * (base + .009 + f * (.018 + .017 * math.sin(a * 9 + 1) + .008 * math.sin(a * 17))) + Vector((0, 0, v.co.z + f * .012 * math.sin(a * 5 + 2)))
        edit(sk, drape); solid(sk, .005); add(sk, m_wool)
        col = strap(caster([tu, body]), [Vector((math.sin(a) * .085, -math.cos(a) * .085 + J['neck_01'].y - .01, nz + .028 - .014 * math.cos(a))) for a in [i / 14 * math.tau for i in range(14)]], w=.052, th=.007, n=30, closed=True, lift=.006); transfer(col, tu); add(col, m_wool)
        trs = dup(tu, 'trs', lambda v, d, w: abs(v.co.x) < .30 and not (d or '').startswith(('lowerarm', 'upperarm'))); cv = caster([trs, sk]); bpy.data.objects.remove(trs); f = lambda x, z: cv.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
        for i in range(5):
            z = hipz + .15 + (nz - hipz - .2) * i / 4; h = f(.004, z)
            if h[0]: bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=8, v_segments=5, radius=.0085); q = new('btn', bm); q.scale = (1, .5, 1); q.location = h[0]; only(q); bpy.ops.object.transform_apply(); transfer(q, tu); add(q, m_rust)
        for sx, z, w2 in ((.075, nz - .16, .078), (-.075, nz - .16, .078), (.095, hipz + .02, .1), (-.095, hipz + .02, .1)):
            h = f(sx, z)
            if h[0]: q = box(w2, .012, w2 * 1.05, .003); q.rotation_euler = h[1].to_track_quat('-Y', 'Z').to_euler(); q.location = h[0]; only(q); bpy.ops.object.transform_apply(); transfer(q, tu); add(q, m_wool)
        # belt and webbing
        bz = hipz + .115; belt = strap(cv, [Vector((math.sin(a) * .3, -math.cos(a) * .3, bz)) for a in [i / 12 * math.tau for i in range(12)]], w=.045, th=.006, n=36, closed=True); transfer(belt, tu); add(belt, m_lea)
        h = f(0, bz); q = box(.055, .01, .05, .003); q.location = h[0] + Vector((0, -.008, 0)); only(q); bpy.ops.object.transform_apply(); transfer(q, tu); add(q, m_rust)
        if c['gear']:
            for sx in (-1, 1):
                s = strap(cv, [Vector((sx * .10, -.3, bz)), Vector((sx * .095, -.3, nz - .13)), Vector((sx * .085, -.06, nz + .06)), Vector((sx * .05, .3, nz - .12)), Vector((sx * -.04, .3, bz))], w=.032, n=30); transfer(s, tu); add(s, m_web)
                for k in range(3):
                    a = sx * (.32 + k * .3); d = Vector((math.sin(a), -math.cos(a), 0)); h = cv.ray_cast(Vector((d.x * .8, d.y * .8, bz - .012)), -d)
                    if h[0]: q = box(.064, .036, .078, .007); q.rotation_euler = (0, 0, math.atan2(d.x, -d.y)); q.location = h[0] + d * .017; only(q); bpy.ops.object.transform_apply(); transfer(q, tu); add(q, m_lea if name != 'tommy' else m_web)
            h = cv.ray_cast(Vector((-.12, .8, bz - .09)), Vector((0, -1, 0)))
            if h[0]: q = box(.15, .055, .17, .016); q.location = h[0] + Vector((0, .026, 0)); only(q); bpy.ops.object.transform_apply(); transfer(q, sk); add(q, m_web)
            h = cv.ray_cast(Vector((0, .9, nz - .2)), Vector((0, -1, 0)))
            if h[0] and not c.get('tank'):
                q = box(.29, .12, .28, .03); subdiv(q); inflate(q, lambda p: 0, .008, 14, 4); q.location = h[0] + Vector((0, .055, 0)); only(q); bpy.ops.object.transform_apply(); rigid(q, 'spine_03'); add(q, m_web)
                r = revolve(lambda a: [(.0, .19), (.058, .19), (.064, .18), (.064, -.18), (.058, -.19), (.001, -.19)], 16); r.rotation_euler = (0, math.pi / 2, 0); r.location = h[0] + Vector((0, .06, .175)); only(r); bpy.ops.object.transform_apply(); inflate(r, lambda p: 0, .005, 15, 9); rigid(r, 'spine_03'); add(r, m_wool)
            if c.get('tank'):
                for sx in (-.085, .085):
                    r = revolve(lambda a: [(.0, .24), (.03, .238), (.06, .215), (.075, .17), (.075, -.17), (.06, -.215), (.001, -.225)], 20); r.location = h[0] + Vector((sx, .085, .02)); only(r); bpy.ops.object.transform_apply(); rigid(r, 'spine_03'); add(r, m_rust)
    # --- headgear
    hv = [v.co for v in body.data.vertices if v.co.z > nz + .09]; cx = 0; cy = (min(p.y for p in hv if p.z > H - .1) + max(p.y for p in hv if p.z > H - .1)) / 2; rx = max(abs(p.x) for p in hv if p.z > H - .09); ry = (max(p.y for p in hv if p.z > H - .1) - min(p.y for p in hv if p.z > H - .1)) / 2
    if c['helmet'] in ('stahl', 'brodie'):
        st = c['helmet'] == 'stahl'
        def prof(a):
            cs = math.cos(a); side = abs(math.sin(a)); R = 1. / math.sqrt((math.sin(a) / (rx + .022)) ** 2 + (cs / (ry + .024)) ** 2); P = [(R * math.sin(k / 7 * math.pi / 2) ** .92 * (1 if k else .001) + (0 if k else .001), H + .016 - .098 * (1 - math.cos(k / 7 * math.pi / 2) ** .8)) for k in range(8)]; z = P[-1][1]
            if st:
                back = sm(.25, -.35, cs); dr = .010 + .066 * back + .026 * side * (1 - back); fl = .034 * sm(.55, 1, cs) + .012 * side + .03 * back; P += [(R + .003, z - dr * .4), (R + .006 + fl * .3, z - dr * .72), (R + .008 + fl, z - dr), (R + .011 + fl, z - dr - .003)]
            else: P = [(r * 1.02, H + .022 - (H + .022 - q) * .82) for r, q in P]; z = P[-1][1]; P += [(R + .012, z - .012), (R + .036, z - .021), (R + .058, z - .026), (R + .061, z - .028)]
            return P
        h = revolve(prof, 40); h.location = (cx, cy, 0); h.rotation_euler = (0, 0, 0); only(h); bpy.ops.object.transform_apply()
        def dent(bm):
            for v in bm.verts: v.co += v.normal * (.0035 * noise.noise(v.co * 14)) * (c['skin'] == 'z')
            if False:
                hole = Vector((.055, cy - .09, H - .02)); bmesh.ops.delete(bm, geom=[f for f in bm.faces if (f.calc_center_median() - hole).length < .021], context='FACES')
        edit(h, dent); solid(h, .0028); piv = Vector((0, cy, H - .07)); tilt = Matrix.Translation(piv) @ Matrix.Rotation(math.radians(random.uniform(-9, -4) if c['skin'] == 'z' else -3), 4, 'X') @ Matrix.Rotation(math.radians(random.uniform(-5, 5) if c['skin'] == 'z' else 0), 4, 'Y') @ Matrix.Translation(-piv); h.data.transform(tilt); rigid(h, 'head'); add(h, m_st)
        if not c.get('mask'):
            s = strap(caster([body]), [Vector((sx * x, cy + y, z)) for sx, x, y, z in ((1, .08, -.01, H - .10), (1, .075, -.04, H - .17), (1, .03, -.06, mouth.z - .045), (-1, .03, -.06, mouth.z - .045), (-1, .075, -.04, H - .17), (-1, .08, -.01, H - .10))], w=.014, th=.003, n=22); rigid(s, 'head'); add(s, m_lea)
    if c['helmet'] == 'cap':
        q = revolve(lambda a: [(.001, H + .052 + .012 * math.cos(a)), (.10, H + .05 + .014 * math.cos(a)), (.128, H + .036 + .014 * math.cos(a)), (.12, H + .018), (rx + .017, H - .012), (rx + .018, H - .05), (rx + .012, H - .052)], 36); q.scale = (1, (ry + .02) / (rx + .02), 1); q.location = (0, cy, 0); only(q); bpy.ops.object.transform_apply(); inflate(q, lambda p: 0, .006, 13, 2); rigid(q, 'head'); add(q, m_wool)
        bm = bmesh.new(); R = []; 
        for i in range(15): a = (i / 14 - .5) * 1.9; R.append([bm.verts.new((math.sin(a) * (rx + .02 + e * .055 * math.cos(a * .8)), cy - math.cos(a) * (ry + .02 + e * .055 * math.cos(a * .8)), H - .046 - e * .022)) for e in (0, .5, 1)])
        for i in range(14): [bm.faces.new((R[i][k], R[i + 1][k], R[i + 1][k + 1], R[i][k + 1])) for k in (0, 1)]
        q = new('peak', bm); solid(q, .004); rigid(q, 'head'); add(q, m_boot)
    if c.get('mask'):
        bf = set(bpy.data.objects); bpy.ops.import_scene.gltf(filepath=RAW + '/models/old_gas_mask/old_gas_mask.gltf'); g = [o for o in bpy.data.objects if o not in bf and o.type == 'MESH'][0]; mw = g.matrix_world.copy(); g.parent = None; g.data.transform(mw); g.matrix_world = Matrix(); mt = [v.co.copy() for v in g.data.vertices if v.co.z > -.16]; w = max(abs(p.x) for p in mt); fy = min(p.y for p in mt); sc = (rx + .016) / w; ez = sum(e.z for e in eyes) / 2; bfy = min(v.co.y for v in body.data.vertices if v.co.z > nz + .08); g.data.transform(Matrix.Translation((0, bfy - .028, ez)) @ Matrix.Scale(sc, 4) @ Matrix.Translation((0, -fy, -.035))); g.data.uv_layers[0].name = 'mh'; cv2 = caster([tu, sk])
        def hang(bm):
            for v in bm.verts:
                if v.co.z < nz - .02:
                    h = cv2.ray_cast(Vector((0, -1, v.co.z)), Vector((0, 1, 0))); k = sm(nz - .02, nz - .12, v.co.z)
                    if h[0]: v.co.y += k * (h[0].y - .075 - (bfy - .028))
        edit(g, hang); transfer(g, tu); gi = {x.name: x.index for x in g.vertex_groups}; hd = g.vertex_groups.get('head') or g.vertex_groups.new(name='head')
        for v in g.data.vertices:
            if v.co.z > nz + .0:
                for q in list(v.groups): g.vertex_groups[q.group].remove([v.index])
                hd.add([v.index], 1, 'REPLACE')
        gm2 = g.data.materials[0]; out.append(g); cut(body, lambda v, d, w: not (d in ('head', 'neck_01') and v.co.z > mouth.z - .02 and v.co.z < H - .05 and v.co.y < cy - .015))
    if c.get('plate'):
        for i, (z0, z1, hw) in enumerate(((wz + .06, nz - .03, .17), (wz - .02, wz + .075, .165), (wz - .10, wz - .005, .16), (hipz - .03, wz - .085, .15))):
            cv3 = caster([tu, sk]); bm = bmesh.new(); rows = []
            for k in range(6):
                z = z0 + (z1 - z0) * k / 5; row = []
                for x in range(11):
                    X = (x / 10 - .5) * 2 * hw * (1 - .18 * (k / 5) ** 3 * (i == 0)); h = cv3.ray_cast(Vector((X, -1, z)), Vector((0, 1, 0))); y = (h[0].y if h[0] else -.1); row.append(bm.verts.new((X, y - .022 - .004 * (3 - i) + X * X * 1.2, z)))
                rows.append(row)
            for k in range(5): [bm.faces.new((rows[k][x], rows[k][x + 1], rows[k + 1][x + 1], rows[k + 1][x])) for x in range(10)]
            q = new('plate', bm); solid(q, .006); only(q); m = q.modifiers.new('b', 'BEVEL'); m.width = .003; m.segments = 1; bpy.ops.object.modifier_apply(modifier='b'); rigid(q, 'spine_03' if i < 2 else 'spine_02' if i == 2 else 'spine_01'); add(q, m_rust)
        for sx, bn in ((1, 'upperarm_l'), (-1, 'upperarm_r')):
            p0, p1 = J[bn], J[bn.replace('upper', 'lower')]; q = revolve(lambda a: [(.001, .085), (.06, .078), (.10, .045), (.118, -.0), (.122, -.05), (.118, -.055)], 20); solid(q, .005); d = (p1 - p0).normalized(); q.data.transform(Matrix.Translation(p0 + d * .015 + Vector((0, 0, .02))) @ (-d).to_track_quat('Z', 'Y').to_matrix().to_4x4()); rigid(q, bn); add(q, m_rust)
    if c.get('heap'):
        # the boss: other men, fused into the back and shoulders of one
        base = dup(b, 'src', isg('body')); base.data.uv_layers[0].name = 'mh'; base.vertex_groups.clear
        for pos, rot, sc, bn, who in [((.30, .16, nz + .10), (-.5, .35, .7), .92, 'spine_03', 'bust'), ((-.32, .14, nz + .02), (-.4, -.6, -.8), .95, 'spine_03', 'bust'), ((.02, .26, nz - .05), (-.9, .1, 3.0), .95, 'spine_03', 'bust'), ((-.10, .22, wz + .1), (-1.2, .3, 2.2), .85, 'spine_02', 'arm'), ((.26, .05, wz + .02), (.3, .2, 1.4), .9, 'spine_02', 'arm'), ((-.30, -.02, wz - .02), (.2, .4, -1.3), .9, 'spine_02', 'arm')]:
            q = dup(base, who, (lambda v, d, w: v.co.z > nz - .30 and abs(v.co.x) < .50) if who == 'bust' else (lambda v, d, w: v.co.x > .13 and v.co.z > hipz)); ctr = Vector((0, 0, nz - .18)) if who == 'bust' else J['upperarm_l']; from mathutils import Euler; q.data.transform(Matrix.Translation(pos) @ Euler(rot).to_matrix().to_4x4() @ Matrix.Scale(sc, 4) @ Matrix.Translation(-ctr)); edit(q, lambda bm: bmesh.ops.triangulate(bm, faces=bmesh.ops.holes_fill(bm, edges=[e for e in bm.edges if e.is_boundary], sides=0)['faces'])); q.vertex_groups.clear(); rigid(q, bn); add(q, m_sk)
        bpy.data.objects.remove(base)
    if c.get('arms'):
        for o in out[:]:
            if o not in (body, tu): out.remove(o); bpy.data.objects.remove(o)
        cut(body, lambda v, d, w: wrist(v) < .30 and v.co.z < nz - .1 and abs(v.co.x) > .3); cut(tu, lambda v, d, w: (d or '').startswith(('upperarm', 'lowerarm', 'hand'))); BUD.update(body=9000, tunic=4200)
    for o in (tights, skirt): bpy.data.objects.remove(o)
    b.hide_render = True
    for o in out:
        only(o); bpy.ops.object.shade_smooth(); 
        if 'mh' not in o.data.uv_layers: o.data.uv_layers.new(name='mh')
        for u in [u.name for u in o.data.uv_layers if u.name != 'mh']: o.data.uv_layers.remove(o.data.uv_layers[u])
    print(name, 'built', round(time.time() - t0, 1), 's; hi tris', sum(len(p.vertices) - 2 for o in out for p in o.data.polygons)); gpu(16, (620, 900)); studio()
    if PREVIEW:
        bpy.context.scene.cycles.samples = 8
        for i, (loc, tg, ln) in enumerate([((.9, -3.6, 1.35), (0, 0, H * .5), 60), ((.42, -.95, H - .05), (0, -.02, H - .14), 62), ((-1.6, 3.2, 1.6), (0, 0, H * .52), 50)]): shoot(f'{W}/p_{name}_{i}.png', loc, tg, ln)
        return
    bake(name, c, rig, out, b, H)

# ------------------------------------------------------------------ low poly + atlas + bake
BUD = {'body': 5200, 'tunic': 2300, 'trousers': 1300, 'puttee': 700, 'boots': 1100, 'skirt': 1000, 'rev': 520, 'old_gas_mask': 2400, 'strap': 240, 'box': 90, 'btn': 24, 'plate': 160, 'bust': 2200, 'arm': 900, 'peak': 60}
def bake(name, c, rig, hi, src, H):
    lows = []; key = lambda o: next((k for k in BUD if o.name.startswith(k)), None)
    for o in hi:
        l = o.copy(); l.data = o.data.copy(); l.name = 'lo_' + o.name; bpy.context.collection.objects.link(l); n = sum(len(p.vertices) - 2 for p in l.data.polygons); bud = BUD.get(key(o), 400 if 'eye' not in o.name else 170)
        if 'teeth' in o.name: bud = 420
        if n > bud: only(l); m = l.modifiers.new('d', 'DECIMATE'); m.ratio = bud / n; m.use_collapse_triangulate = True; bpy.ops.object.modifier_apply(modifier='d')
        l.data.uv_layers.new(name='atlas'); l.data.uv_layers['atlas'].active = True; l.data.uv_layers.active = l.data.uv_layers['atlas']; a = l.data.uv_layers['atlas'].data; isb = o.name.startswith(('body', 'bust', 'arm', 'old_gas'))
        if isb: mh = l.data.uv_layers['mh'].data; [setattr(a[i], 'uv', mh[i].uv) for i in range(len(a))]
        else: only(l); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=.004); bpy.ops.object.mode_set(mode='OBJECT')
        at = l.data.attributes.new('part', 'INT', 'FACE'); at.data.foreach_set('value', [len(lows)] * len(l.data.polygons)); lows.append(l)
    bpy.ops.object.select_all(action='DESELECT'); [l.select_set(True) for l in lows]; bpy.context.view_layer.objects.active = lows[0]; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.average_islands_scale(); bpy.ops.object.mode_set(mode='OBJECT')
    for l in lows:
        k = 2.0 if l.name.startswith('lo_body') else 1.3 if 'gas' in l.name else 1.5 if 'eye' in l.name.lower() or 'low-poly' in l.name else 1
        if k != 1: [setattr(d, 'uv', d.uv * k) for d in l.data.uv_layers['atlas'].data]
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(margin=.003, rotate=True); bpy.ops.object.mode_set(mode='OBJECT')
    def grp(n):
        n = n.replace('lo_', '')
        for g, ks in enumerate((('body', 'Human.low', 'Human.lo'), ('Human.teeth',), ('tunic', 'puttee', 'peak'), ('trousers', 'boots', 'rev'), ('skirt',), ('box', 'btn', 'plate'), ('strap',), ('old_gas',), ('bust',), ('arm',))):
            if n.startswith(ks): return g
        return 20 + hash(n) % 50
    def merge(L):
        G = {}; [G.setdefault(grp(o.name), []).append(o) for o in L]; res = []
        for g in sorted(G):
            bpy.ops.object.select_all(action='DESELECT'); [o.select_set(True) for o in G[g]]; bpy.context.view_layer.objects.active = G[g][0]
            for o in G[g]: o.hide_render = False
            if len(G[g]) > 1: bpy.ops.object.join()
            res.append(G[g][0])
        return res
    hi = merge(hi); lows = merge(lows); print('groups', [(h.name, l.name) for h, l in zip(hi, lows)], flush=True)
    sc = bpy.context.scene; im = {k: bpy.data.images.new(k, SIZE, SIZE, float_buffer=False) for k in ('diff', 'nor', 'rough', 'ao', 'emit')}
    for k in ('nor', 'rough', 'ao', 'emit'): im[k].colorspace_settings.name = 'Non-Color'
    bm = bpy.data.materials.new('atlas'); bm.use_nodes = True; nt = bm.node_tree; tn = nt.nodes.new('ShaderNodeTexImage'); nt.nodes.active = tn
    for l in lows: l.data.materials.clear(); l.data.materials.append(bm); l.hide_render = False
    r = sc.render.bake; r.use_selected_to_active = True; r.use_clear = False; r.margin = 6; r.cage_extrusion = .006; r.max_ray_distance = .02; sc.cycles.use_denoising = False
    for o in hi: o.hide_render = True
    tb = time.time()
    for kind, key2, smp in (('DIFFUSE', 'diff', 6), ('NORMAL', 'nor', 6), ('ROUGHNESS', 'rough', 2), ('EMIT', 'emit', 1)):
        sc.cycles.samples = smp; tn.image = im[key2]
        for h, l in zip(hi, lows):
            if kind == 'EMIT' and not h.name.startswith('body'): continue
            h.hide_render = False; bpy.ops.object.select_all(action='DESELECT'); h.select_set(True); l.select_set(True); bpy.context.view_layer.objects.active = l
            for q in lows: q.hide_render = q is not l
            print(kind, h.name, round(time.time() - tb, 1), flush=True); bpy.ops.object.bake(type=kind, **({'pass_filter': {'COLOR'}} if kind == 'DIFFUSE' else {})); h.hide_render = True
    for q in lows: q.hide_render = False
    r.use_selected_to_active = False; sc.cycles.samples = 24; tn.image = im['ao']; sc.world.light_settings.distance = .25
    for l in lows: only(l); bpy.ops.object.bake(type='AO')
    px = {k: np.array(v.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4) for k, v in im.items()}; ao = np.clip(px['ao'][..., :1], 0, 1); d = px['diff'].copy(); d[..., :3] *= .42 + .58 * ao; d[..., 3] = 1; im['diff'].pixels.foreach_set(d.ravel()); orm = np.ones((SIZE, SIZE, 4), np.float32); orm[..., 0] = ao[..., 0]; orm[..., 1] = px['rough'][..., 0]; orm[..., 2] = px['emit'][..., 0]; io = bpy.data.images.new('orm', SIZE, SIZE); io.colorspace_settings.name = 'Non-Color'; io.pixels.foreach_set(orm.ravel()); io.scale(SIZE // 2, SIZE // 2); im['nor'].update(); im['diff'].update(); io.update()
    for i in (im['diff'], im['nor'], io): i.pack()
    b = nt.nodes['Principled BSDF']; tn.image = im['diff']; nt.links.new(tn.outputs[0], b.inputs['Base Color']); t2 = nt.nodes.new('ShaderNodeTexImage'); t2.image = im['nor']; nm = nt.nodes.new('ShaderNodeNormalMap'); nt.links.new(t2.outputs[0], nm.inputs[1]); nt.links.new(nm.outputs[0], b.inputs['Normal']); t3 = nt.nodes.new('ShaderNodeTexImage'); t3.image = io; sp = nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t3.outputs[0], sp.inputs[0]); nt.links.new(sp.outputs[1], b.inputs['Roughness']); nt.links.new(sp.outputs[2], b.inputs['Metallic'])
    for l in lows:
        l.data.uv_layers.remove(l.data.uv_layers['mh'])
        for g in [g for g in l.vertex_groups if g.name not in rig.data.bones]: l.vertex_groups.remove(g)
    bpy.ops.object.select_all(action='DESELECT'); [l.select_set(True) for l in lows]; bpy.context.view_layer.objects.active = lows[0]; bpy.ops.object.join(); L0 = lows[0]; L0.name = L0.data.name = 'lod0'; only(L0); bpy.ops.object.vertex_group_limit_total(limit=4); bpy.ops.object.vertex_group_normalize_all(lock_active=False); bpy.ops.object.shade_smooth(); bpy.context.view_layer.update()
    lod = [L0]
    for i, k in ((1, .36), (2, .1)):
        l = L0.copy(); l.data = L0.data.copy(); l.name = l.data.name = f'lod{i}'; bpy.context.collection.objects.link(l); only(l); m = l.modifiers.new('d', 'DECIMATE'); m.ratio = k; bpy.ops.object.modifier_apply(modifier='d'); lod.append(l)
    for o in list(bpy.data.objects):
        if o not in lod and o is not rig and o.type in ('MESH', 'EMPTY'): bpy.data.objects.remove(o)
    for l in lod: l.parent = rig; m = l.modifiers.new('arm', 'ARMATURE'); m.object = rig
    print(name, 'LODs', [sum(len(p.vertices) - 2 for p in l.data.polygons) for l in lod])
    for l in lod[1:]: l.hide_render = True
    b.inputs['Metallic'].default_value = 0
    for lk in list(nt.links):
        if lk.to_socket == b.inputs['Metallic']: nt.links.remove(lk)
    gpu(16, (620, 900)); H2 = H
    for i, (loc, tg, ln) in enumerate([((.9, -3.6, 1.35), (0, 0, H2 * .5), 50), ((.42, -.95, H2 - .05), (0, -.02, H2 - .14), 62), ((-1.6, 3.2, 1.6), (0, 0, H2 * .52), 50)]): shoot(f'{W}/b_{name}_{i}.png', loc, tg, ln)
    nt.links.new(sp.outputs[2], b.inputs['Metallic']); os.makedirs(OUT, exist_ok=True); bpy.ops.object.select_all(action='DESELECT'); rig.select_set(True); [(setattr(l, 'hide_render', False), l.select_set(True)) for l in lod]
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{name}.glb', use_selection=True, export_format='GLB', export_image_format='JPEG', export_jpeg_quality=86, export_animations=False, export_skins=True, export_yup=True, export_all_influences=False); print('WROTE', name, round(os.path.getsize(f'{OUT}/{name}.glb') / 1e6, 2), 'MB')
for n in NAMES: build(n)
