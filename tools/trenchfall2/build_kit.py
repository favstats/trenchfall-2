"""World kit: every built thing in the trenches. Geometry + tiling UVs + baked vertex occlusion; surfaces are named slots the game fills with scanned materials.
blender -b --python build_kit.py [-- --preview]"""
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bl_common import *
import bmesh, random
from mathutils import noise, Euler
from mathutils.bvhtree import BVHTree
A = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
MATS = ['plank', 'iron', 'burlap', 'metal', 'stone', 'brick', 'concrete', 'bark', 'dirt', 'dark', 'wax', 'paint']; TILE = dict(plank=1.5, iron=2., burlap=.8, metal=1.2, stone=2.4, brick=2.4, concrete=3., bark=1., dirt=2., dark=1., wax=1., paint=1.6)
reset(); mats = {}
for k, c in dict(plank=(.2, .14, .09), iron=(.25, .15, .1), burlap=(.32, .26, .17), metal=(.12, .12, .12), stone=(.3, .29, .26), brick=(.32, .2, .15), concrete=(.35, .35, .33), bark=(.12, .1, .08), dirt=(.16, .11, .07), dark=(.02, .02, .02), wax=(.7, .62, .45), paint=(.16, .17, .12)).items():
    m = bpy.data.materials.new(k); m.use_nodes = True; m.node_tree.nodes['Principled BSDF'].inputs[0].default_value = (*c, 1); m.node_tree.nodes['Principled BSDF'].inputs['Roughness'].default_value = .85; mats[k] = m
R = random.Random(5); u = R.uniform; ITEMS = {}
class P:
    """one kit piece under construction"""
    def __init__(s): s.bm = bmesh.new()
    def _put(s, bm, mat, mx):
        me = bpy.data.meshes.new('t'); bm.normal_update(); bm.to_mesh(me); bm.free(); me.transform(mx); n = len(s.bm.faces); s.bm.from_mesh(me); s.bm.faces.ensure_lookup_table(); i = MATS.index(mat)
        for f in s.bm.faces[n:]: f.material_index = i
        bpy.data.meshes.remove(me)
    def box(s, mat, x, y, z, sx, sy, sz, rot=(0, 0, 0), bev=.008, jit=0., seg=1, cuts=0):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for v in bm.verts: v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz)) + Vector((u(-jit, jit), u(-jit, jit), u(-jit, jit)))
        if cuts: L = max(sx, sy, sz); ax = (sx, sy, sz).index(L); bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co)[ax]) > L * .6], cuts=cuts, use_grid_fill=True); [setattr(v, 'co', v.co + Vector([0 if k == ax else noise.noise(v.co * 3 + Vector((x * 7, z * 9, y))) * .012 for k in range(3)])) for v in bm.verts]
        if bev: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > .8], offset=min(bev, min(sx, sy, sz) * .35), segments=seg, affect='EDGES')
        s._put(bm, mat, Matrix.Translation((x, y, z)) @ Euler(rot).to_matrix().to_4x4()); return s
    def cyl(s, mat, a, b, r0, r1=None, n=10, cap=True, wob=0, rings=1):
        a, b = Vector(a), Vector(b); r1 = r0 if r1 is None else r1; d = b - a; q = d.to_track_quat('Z', 'Y').to_matrix().to_4x4(); bm = bmesh.new(); L = d.length; rows = []
        for k in range(rings + 1): f = k / rings; r = r0 + (r1 - r0) * f; rows.append([bm.verts.new((math.cos(i / n * math.tau) * r * (1 + wob * noise.noise(Vector((i * .9, k * .7, r0 * 31)))), math.sin(i / n * math.tau) * r * (1 + wob * noise.noise(Vector((i * .9 + 9, k * .7, r0 * 31)))), L * f)) for i in range(n)])
        for k in range(rings): [bm.faces.new((rows[k][i], rows[k][(i + 1) % n], rows[k + 1][(i + 1) % n], rows[k + 1][i])) for i in range(n)]
        if cap: bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
        s._put(bm, mat, Matrix.Translation(a) @ q); return s
    def lathe(s, mat, prof, mx=Matrix(), n=20):
        bm = bmesh.new(); rows = [[bm.verts.new((math.cos(i / n * math.tau) * r, math.sin(i / n * math.tau) * r, z)) for r, z in prof] for i in range(n)]
        for i in range(n): [bm.faces.new((rows[i][k], rows[(i + 1) % n][k], rows[(i + 1) % n][k + 1], rows[i][k + 1])) for k in range(len(prof) - 1)]
        bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=.0004); bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); s._put(bm, mat, mx); return s
    def prism(s, mat, pts, t, mx=Matrix(), bev=.0):
        """extrude an XZ outline along Y by t (centred)"""
        bm = bmesh.new(); f = bm.faces.new([bm.verts.new((x, -t / 2, z)) for x, z in pts]); g = bmesh.ops.extrude_face_region(bm, geom=[f]); [setattr(v, 'co', v.co + Vector((0, t, 0))) for v in g['geom'] if isinstance(v, bmesh.types.BMVert)]; bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        if bev: bmesh.ops.bevel(bm, geom=[e for e in bm.edges if e.calc_face_angle(0) > .5], offset=bev, segments=1, affect='EDGES')
        bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); s._put(bm, mat, mx); return s
    def bag(s, x, y, z, yaw=0, L=.62, W=.34, H=.17, sag=0):
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1); bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=2, use_grid_fill=True); o = Vector((u(0, 90), u(0, 90), 0))
        for v in bm.verts:
            c = v.co * 2; e = (abs(c.x) ** 6 + abs(c.y) ** 3 + abs(c.z) ** 3) ** (1 / 3.4) or 1; c = c / max(e, .82); pin = 1 - .5 * max(0, abs(c.x) - .74) / .26; c = Vector((c.x * L / 2, c.y * W / 2 * pin, c.z * H / 2 * pin)); c += c.normalized() * noise.noise(c * 9 + o) * .024; c.z = max(c.z, -H * .43); c.z -= sag * (c.x / L * 2) ** 2; v.co = c
        s._put(bm, 'burlap', Matrix.Translation((x, y, z)) @ Euler((u(-.05, .05), u(-.06, .06), yaw)).to_matrix().to_4x4()); return s
    def rock(s, mat, x, y, z, r, flat=.7, sub=2):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=1); o = Vector((u(0, 99), u(0, 99), u(0, 99)))
        for v in bm.verts: d = 1 + .55 * noise.noise(v.co * 1.3 + o) + .22 * noise.noise(v.co * 3.1 + o); v.co = Vector((v.co.x * d * r, v.co.y * d * r, v.co.z * d * r * flat))
        s._put(bm, mat, Matrix.Translation((x, y, z)) @ Euler((u(0, 6), 0, u(0, 6)) if flat > .9 else (0, 0, u(0, 6))).to_matrix().to_4x4()); return s
    def wall(s, mat, w, h, t, hole=None, broken=0, seed=0, mx=Matrix(), res=.22):
        """masonry slab on a grid: optional window/door (fn(x,z)->bool cut) and a shell-torn top edge"""
        nx, nz = max(2, round(w / res)), max(2, round(h / res)); top = lambda x: h - broken * (.5 + .5 * noise.noise(Vector((x * .55 + seed, seed * 3.1, 0))) + .22 * noise.noise(Vector((x * 2.4, seed, 4)))) ; on = {}
        for i in range(nx):
            for k in range(nz):
                X, Z = -w / 2 + (i + .5) * w / nx, (k + .5) * h / nz; on[i, k] = Z < top(X) and not (hole and hole(X, Z))
        bm = bmesh.new(); V = {}
        def gv(i, k, y):
            q = (i, k, y)
            if q not in V: X, Z = -w / 2 + i * w / nx, k * h / nz; j = Vector((X * 2.3 + seed, Z * 2.3, y)); rim = broken and Z > .3 and any(not on.get((i + a, k + b_), True) for a in (0, -1) for b_ in (0, -1)); V[q] = bm.verts.new((X + (noise.noise(j * 1.7) * .09 if rim else 0), y * t / 2 + noise.noise(j) * .018, Z + (noise.noise(j * 1.9 + Vector((5, 0, 0))) * .11 if rim else 0)))
            return V[q]
        for (i, k), a in on.items():
            if not a: continue
            bm.faces.new((gv(i, k, -1), gv(i + 1, k, -1), gv(i + 1, k + 1, -1), gv(i, k + 1, -1))); bm.faces.new((gv(i, k, 1), gv(i, k + 1, 1), gv(i + 1, k + 1, 1), gv(i + 1, k, 1)))
            for di, dk, p, q in ((-1, 0, (i, k + 1), (i, k)), (1, 0, (i + 1, k), (i + 1, k + 1)), (0, -1, (i, k), (i + 1, k)), (0, 1, (i + 1, k + 1), (i, k + 1))):
                if not on.get((i + di, k + dk)): bm.faces.new((gv(*p, -1), gv(*p, 1), gv(*q, 1), gv(*q, -1)))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:]); s._put(bm, mat, mx); return s
    def tube(s, mat, pts, r, n=5):
        for a, b in zip(pts, pts[1:]): s.cyl(mat, a, b, r, n=n, cap=False)
        return s
    def done(s, name, x=0, ao=1.2, smooth=35):
        bm = s.bm; bm.normal_update(); uv = bm.loops.layers.uv.new('UVMap'); col = bm.loops.layers.float_color.new('Color'); tree = BVHTree.FromBMesh(bm); cache = {}; rr = random.Random(1); dirs = []
        while len(dirs) < 22:
            d = Vector((rr.uniform(-1, 1), rr.uniform(-1, 1), rr.uniform(-1, 1)))
            if .1 < d.length < 1: dirs.append(d.normalized())
        for f in bm.faces:
            m = MATS[f.material_index]; T = TILE[m]; n = f.normal; ax = max(range(3), key=lambda i: abs(n[i])); off = (f.material_index * .37 + (hash((round(f.calc_center_median().z * 4), 0)) % 7) * .143 if m == 'plank' else 0)
            c = f.calc_center_median(); ex = [max(v.co[i] for v in f.verts) - min(v.co[i] for v in f.verts) for i in range(3)]
            for l in f.loops:
                p = l.vert.co; a, b = ((p.y, p.z), (p.x, p.z), (p.x, p.y))[ax]
                l[uv].uv = (a / T, b / T + off)
                k = l.vert.index
                if k not in cache:
                    nn = l.vert.normal; h = t = 0
                    for d in dirs:
                        dd = d if d.dot(nn) > 0 else -d; q = tree.ray_cast(p + nn * .012, dd, .9); t += 1; h += 0 if q[0] is None else 1 - q[3] / .9
                    cache[k] = max(.12, 1 - h / t * ao)
                g = cache[k]; l[col] = (g, g, g, 1)
        me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); used = sorted({p.material_index for p in me.polygons}); [me.materials.append(mats[MATS[i]]) for i in used]; rm = {i: k for k, i in enumerate(used)}; [setattr(p, 'material_index', rm[p.material_index]) for p in me.polygons]
        o = bpy.data.objects.new(name, me); bpy.context.collection.objects.link(o); only(o); bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth)); ITEMS[name] = o; print(name, sum(len(p.vertices) - 2 for p in me.polygons)); return o
V3 = Vector; T_ = Matrix.Translation; RX = lambda a: Matrix.Rotation(a, 4, 'X'); RY = lambda a: Matrix.Rotation(a, 4, 'Y'); RZ = lambda a: Matrix.Rotation(a, 4, 'Z')

# ---- trench lining. Panels span x -1..1, face -Y (into the trench), stand on z=0
for v in range(2):
    p = P(); z = .02
    while z < 2.12: h = u(.17, .24); p.box('plank', u(-.05, .05), u(0, .02), z + h / 2, 2.0 + u(-.08, .1), .035, h - .012, (0, u(-.012, .012), u(-.008, .008)), jit=.004, cuts=3) if u(0, 1) > .05 else None; z += h
    for x in (-.86, .06, .9): p.cyl('bark', (x + u(-.03, .03), -.065, -.1), (x, -.03, 2.32 + u(-.1, .15)), .05, .042, 8, wob=.35, rings=5)
    p.done(f'wall_plank{v}')
p = P(); 
for x, w, h in ((-.52, 1.04, 2.05), (.5, 1.06, 2.2)):
    bm = bmesh.new(); n = 26; rows = [[bm.verts.new((x - w / 2 + w * i / n, .02 + .022 * math.sin(i / n * w / .076 * math.tau) + (.05 * max(0, zz / h - .8) * u(.4, 1.4) if i in (0, n) else 0) + noise.noise(V3((i * .3, zz * 1.2, x))) * .018, zz + (.03 * noise.noise(V3((i * .4, x, 0))) if zz else 0))) for i in range(n + 1)] for zz in [h * k / 5 for k in range(6)]]
    for k in range(5): [bm.faces.new((rows[k][i], rows[k][i + 1], rows[k + 1][i + 1], rows[k + 1][i])) for i in range(n)]
    p._put(bm, 'iron', Matrix())
for x in (-.98, 0, .95): p.box('plank', x, -.05, 1.1, .09, .09, 2.35, (0, u(-.02, .02), 0), jit=.006, cuts=4)
p.box('plank', 0, -.05, 1.35, 2.02, .06, .11, (0, u(-.02, .02), 0), jit=.005, cuts=3).done('wall_iron')
def bags(p, n, layers, y0, z0, step=.0, miss=0, L=.62):
    for k in range(layers):
        for i in range(n):
            if u(0, 1) < miss * (k / layers): continue
            p.bag(-n * L * .46 + (i + .5) * L * .94 + (L * .45 if k % 2 else 0) - L * .2, y0 + k * step + u(-.025, .025), z0 + .075 + k * .145, u(-.09, .09), L=L + u(-.05, .04))
p = P(); bags(p, 3, 14, .02, 0, .012); p.done('wall_bags')
for v in range(2): p = P(); bags(p, 3, 3, 0, 0, miss=.5); bags(p, 3, 2, .36, 0, miss=.6); p.done(f'parapet{v}')
p = P(); bags(p, 3, 6, 0, 0, miss=.12); p.done('barricade')
p = P(); [p.box('plank', -.93 + i * .143, u(-.01, .01), .075, .105, .82 + u(-.05, .04), .03, (u(-.02, .02), 0, u(-.04, .04)), jit=.005) for i in range(14) if i != 9]; [p.box('plank', 0, y, .03, 2.0, .07, .05, jit=.004) for y in (-.3, .3)]; p.done('duckboard')
p = P(); [p.box('plank', x, 0, 1.45, .07, .05, 2.95, (0, 0, 0), jit=.006, cuts=4) for x in (-.24, .24)]; [p.box('plank', 0, -.03, .25 + i * .31, .56, .035, .06, (0, u(-.04, .04), 0), jit=.005) for i in range(9)]; p.done('ladder')
# ---- wire
def coil(p, L, r, turns, seed):
    pts = []; n = turns * 14
    for i in range(n + 1): a = i / 14 * math.tau; q = V3((-L / 2 + L * i / n, math.cos(a) * r, r + math.sin(a) * r * .92)); pts.append(q + V3([noise.noise(q * 2.2 + V3((seed, k, 0))) * .09 for k in range(3)]))
    p.tube('metal', pts, .0045, 3)
    for i in range(0, n, 3): q = pts[i]; [p.cyl('metal', q - d, q + d, .003, .0015, 3, cap=False) for d in (V3((u(-.03, .03), u(-.03, .03), u(-.03, .03))),)]
p = P(); coil(p, 2.6, .42, 9, 1); coil(p, 2.6, .34, 8, 5); [p.cyl('metal', (x, y, -.3), (x + u(-.06, .06), y, 1.15), .011, n=6) for x, y in ((-1.2, .1), (0, -.15), (1.2, .1))]
for z in (.55, 1.05): p.tube('metal', [(-1.3 + i * .26, .1 - .25 * abs((i % 5) - 2.5) / 2.5 * .4, z - .08 * math.sin(i / 10 * math.pi) + u(-.02, .02)) for i in range(11)], .004, 3)
p.done('wire', ao=.6)
p = P(); [(p.box('plank', x, 0, .52, .07, .07, 1.5, (.72, 0, 0), jit=.006), p.box('plank', x, 0, .52, .07, .07, 1.5, (-.72, 0, 0), jit=.006)) for x in (-.95, .95)]; p.box('plank', 0, 0, .56, 2.4, .08, .08, jit=.008, cuts=3); [p.tube('metal', [(-1 + i * .2, math.cos(a + i * .5) * .4 * (1 if i % 2 else .7), .55 + math.sin(a + i * .5) * .4) for i in range(11)], .0045, 3) for a in (0, 1.6, 3.1, 4.7)]; p.done('knife_rest', ao=.6)
# ---- dugout, tunnel
p = P(); [p.box('plank', x, 0, 1.0, .18, .2, 2.05, (0, u(-.015, .015), 0), jit=.012, cuts=4) for x in (-.78, .78)]; p.box('plank', 0, 0, 2.1, 1.95, .24, .2, jit=.012, cuts=4); p.box('plank', 0, .0, .02, 1.6, .16, .05, jit=.006); p.done('frame')
p = P(); [p.cyl('bark', (-1.35 + u(-.08, .08), y, .12), (1.35 + u(-.08, .08), y + u(-.03, .03), .12), .12 + u(-.02, .02), .11, 9, wob=.4, rings=6) for y in [-.88 + i * .22 for i in range(9)]]; bags(p, 4, 1, -.95, .22); bags(p, 4, 1, .8, .22); p.done('logroof')
p = P(); [(p.box('plank', sx * .98, 0, 1.12, .16, .18, 2.25, (0, sx * -.05, 0), jit=.012, cuts=4), p.box('plank', sx * .72, 0, 2.0, .1, .12, .62, (0, sx * -.78, 0), jit=.008)) for sx in (-1, 1)]; p.box('plank', 0, 0, 2.28, 2.2, .2, .18, jit=.012, cuts=5); [p.box('plank', -.95 + i * .27, .5, 2.39, .24, 1.3 + u(-.1, .1), .035, (0, u(-.02, .02), 0), jit=.006) for i in range(8)]; p.done('mineframe')
p = P(); [p.box('metal', x, 0, .1, .05, 2.02, .07, bev=.01) for x in (-.3, .3)]; [p.box('plank', 0, y, .03, .95, .14, .08, (0, 0, u(-.04, .04)), jit=.008) for y in (-.75, -.25, .25, .75)]; p.done('rails')
p = P(); p.box('iron', 0, 0, .72, .78, 1.15, .06); [p.box('iron', *q, bev=.012) for q in ((-.42, 0, 1.0, .04, 1.2, .62, (0, -.14, 0)), (.42, 0, 1.0, .04, 1.2, .62, (0, .14, 0)), (0, -.6, 1.0, .86, .04, .62), (0, .6, 1.0, .86, .04, .62))]; [p.lathe('metal', [(.001, -.05), (.17, -.05), (.17, -.02), (.21, -.02), (.21, .01), (.0, .01)], T_((sx * .33, y, .32)) @ RY(sx * math.pi / 2), 14) for sx in (-1, 1) for y in (-.36, .36)]; [p.cyl('metal', (-.36, y, .32), (.36, y, .32), .03) for y in (-.36, .36)]; p.box('metal', 0, 0, .52, .3, 1.0, .12); [p.rock('dirt', u(-.25, .25), u(-.4, .4), 1.2, u(.14, .26)) for _ in range(9)]; p.done('minecart')
# ---- furniture
p = P(); [p.box('plank', 0, -.3 + i * .2, .78, 1.6, .19, .04, (0, 0, u(-.01, .01)), jit=.004) for i in range(4)]; [p.box('plank', x, y, .38, .07, .07, .76, jit=.005) for x in (-.7, .7) for y in (-.28, .28)]; [p.box('plank', x, 0, .62, .05, .6, .08) for x in (-.7, .7)]; p.done('table')
p = P(); [(p.box('plank', x, y, .95, .08, .08, 1.9, jit=.006, cuts=3)) for x in (-.98, .98) for y in (-.38, .38)]
for z in (.45, 1.25): [p.box('plank', 0, y, z, 2.0, .05, .1, jit=.005) for y in (-.38, .38)]; [p.box('plank', -.85 + i * .24, 0, z, .12, .8, .02) for i in range(8)]; bg = P.bag; [p.bag(-.62 + i * .42, 0, z + .08, math.pi / 2 + u(-.05, .05), L=.78, W=.46, H=.13) for i in range(4)]; p.bag(.75, 0, z + .13, math.pi / 2, L=.6, W=.3, H=.15)
p.done('bunk')
p = P(); [p.box('plank', x, 0, .9, .05, .3, 1.8, jit=.004) for x in (-.6, .6)]; [p.box('plank', 0, 0, z, 1.2, .3, .03, jit=.003) for z in (.25, .75, 1.25, 1.75)]
for z in (.27, .77, 1.27): [p.lathe('metal', [(.001, 0), (.045, 0), (.045, .12), (.04, .125), (.001, .125)], T_((x, u(-.06, .06), z)), 10) if u(0, 1) < .6 else p.box('plank' if u(0, 1) < .5 else 'paint', x, 0, z + .06, .13, .18, .12, (0, 0, u(-.2, .2))) for x in (-.45, -.24, -.02, .2, .43)]
p.done('shelf')
p = P(); [p.lathe('wax', [(.001, h), (.008, h), (r, h - .012), (r, .01), (r + .012, 0), (.0, 0)], T_((x, y, 0)), 10) for x, y, h, r in ((0, 0, .17, .022), (.06, .03, .11, .02), (-.05, .04, .08, .024), (.02, -.06, .06, .021))]; p.done('candles')
# ---- shell-blasted trees
for v in range(3):
    p = P(); H = (5.4, 3.6, 7.2)[v]; pts = [V3((0, 0, -.5))]; lean = V3((u(-.07, .07), u(-.07, .07), 0)); n = 9
    for i in range(1, n + 1): pts.append(pts[-1] + V3((lean.x + u(-.05, .05), lean.y + u(-.05, .05), 1)).normalized() * (H + .5) / n)
    r = lambda i: .26 * (1 - .55 * i / n) * (1.5 if i == 0 else 1)
    for i in range(n): p.cyl('bark', pts[i], pts[i + 1] + (pts[i + 1] - pts[i]) * .06, r(i), r(i + 1), 12, cap=False, wob=.0, rings=2)
    for k in range(9): a = k / 9 * math.tau; b = pts[-1] + V3((math.cos(a), math.sin(a), 0)) * r(n) * .7; p.cyl('plank', b - V3((0, 0, .12)), b + V3((math.cos(a) * u(.0, .08), math.sin(a) * u(0, .08), u(.12, .75))), .045, .006, 4)
    for k in range((4, 1, 6)[v]):
        i = R.randint(3, n - 1); a = u(0, math.tau); q = pts[i].copy(); d = V3((math.cos(a), math.sin(a), u(.15, .8))).normalized(); rr = r(i) * .42
        for j in range(R.randint(3, 6)): e = q + d * u(.3, .5); p.cyl('bark', q, e, rr, rr * .72, 7, cap=j > 1, wob=.25); q = e; rr *= .72; d = (d + V3((u(-.45, .45), u(-.45, .45), u(-.25, .35)))).normalized()
    [p.cyl('bark', (math.cos(a) * .1, math.sin(a) * .1, .12), (math.cos(a) * u(.6, 1), math.sin(a) * u(.6, 1), -.25), .13, .04, 7, wob=.3, rings=3) for a in [k * 1.25 + u(-.2, .2) for k in range(5)]]; p.done(f'tree{v}', smooth=60)
# ---- ruins. Walls run along x, 4 m long, z up
goth = lambda w, h0, h1: (lambda x, z: abs(x) < w * (1 if z < h1 else math.sqrt(max(0, 1 - ((z - h1) / (w * 1.7)) ** 2))) and h0 < z < h1 + w * 1.7)
p = P(); p.wall('brick', 4, 6.4, .6, goth(.62, 1.5, 3.6), 1.0, 2); [p.box('stone', sx * .7, 0, 2.55, .16, .72, 2.1, bev=.02) for sx in (-1, 1)]; p.box('stone', 0, 0, 1.44, 1.7, .78, .14, bev=.02); p.box('stone', 0, 0, .22, 4.05, .8, .44, bev=.03); [p.box('stone', sx * 2, -.42, 1.9, .55, .55, 3.8, bev=.03) for sx in (-1,)]; p.box('stone', 0, 0, 3.1, .07, .1, 3.0); p.done('church_window')
p = P(); p.wall('brick', 4, 6.6, .6, None, 4.2, 9); p.box('stone', 0, 0, .22, 4.05, .8, .44, bev=.03); p.done('church_broken')
p = P(); p.wall('brick', 4, 7.6, .7, goth(1.0, -1, 2.3), 1.4, 5); [p.box('stone', sx * 1.13, -.06, 1.15, .24, .9, 2.35, bev=.03) for sx in (-1, 1)]
for k in range(12): a = math.pi * (k + .5) / 12; p.box('stone', math.cos(a) * 1.1, -.06, 2.3 + math.sin(a) * 1.75, .3, .88, .46, (0, -math.atan2(math.sin(a) * 1.75, math.cos(a) * 1.1) + math.pi / 2 if False else -(a - math.pi / 2), 0), bev=.03)
p.done('church_door')
p = P(); TW = 4.4
for k, (m, s) in enumerate(((T_((0, -TW / 2, 0)), 1), (T_((0, TW / 2, 0)), 13), (T_((-TW / 2, 0, 0)) @ RZ(math.pi / 2), 21), (T_((TW / 2, 0, 0)) @ RZ(math.pi / 2), 34))): p.wall('brick', TW + .35, 13.5, .7, (lambda x, z: goth(.7, -1, 2.2)(x, z) or goth(.5, 7.4, 9.2)(x, z)) if k == 0 else goth(.5, 7.4, 9.2), 5.0, s, m, .3)
[p.box('stone', sx * TW / 2, sy * TW / 2, 3.2, .95, .95, 6.4, bev=.04) for sx in (-1, 1) for sy in (-1, 1)]; [p.box('stone', 0, 0, z, TW + 1.0, TW + 1.0, .001) for z in ()]; p.done('church_tower')
for v, (br, h0) in enumerate(((1.6, lambda x, z: abs(x + .9) < .45 and .95 < z < 2.15), (2.6, lambda x, z: abs(x - .4) < .52 and z < 2.1))): p = P(); p.wall('brick', 4, 3.6, .32, h0, br, 40 + v * 9); p.box('plank', -.9 if v == 0 else .4, 0, 2.2, 1.3, .36, .14, jit=.01); p.done(f'house{v}')
p = P(); [p.box('plank', -1.6 + i * .8 + u(-.1, .1), u(-.3, .3), .9 + u(-.4, .5), .12, 3.4 + u(-1, .6), .14, (u(.1, .7), u(-.2, .2), u(-.3, .3)), jit=.01, cuts=3) for i in range(5)]; [p.box('plank', u(-1.6, 1.6), u(-1, 1), .3 + u(0, .7), .18, u(.8, 2), .03, (u(-.5, .5), u(-.5, .5), u(0, 3))) for _ in range(14)]; p.done('beams')
p = P(); [p.rock(R.choice(('brick', 'stone', 'brick')), *(lambda a, d: (math.cos(a) * d, math.sin(a) * d, max(0, .55 - d * .36)))(u(0, 6.3), abs(R.gauss(0, .75))), u(.12, .42), u(.6, 1), 1) for _ in range(46)]; [p.box('brick', *(lambda a, d: (math.cos(a) * d, math.sin(a) * d, max(.04, .6 - d * .36)))(u(0, 6.3), u(.1, 1.9)), .22, .11, .07, (u(-1, 1), u(-1, 1), u(0, 6)), jit=.008) for _ in range(60)]; p.done('rubble')
p = P(); p.wall('concrete', 5, 2.5, .55, lambda x, z: 1.35 < z < 1.72 and abs(x) < 1.6, 0, 3, T_((0, -2, 0))); [p.wall('concrete', 4, 2.5, .55, None, 0, 7 + sx, T_((sx * 2.25, 0, 0)) @ RZ(math.pi / 2)) for sx in (-1, 1)]; p.wall('concrete', 5, 2.5, .55, lambda x, z: abs(x - 1.1) < .55 and z < 2.05, 0, 11, T_((0, 2, 0))); p.box('concrete', 0, 0, 2.72, 5.7, 4.9, .55, bev=.09, jit=.02); [p.rock('dirt', sx * u(2.5, 3), y, .1, u(.4, .8), .6) for sx in (-1, 1) for y in (-2, -.8, .6, 1.8)]; p.done('pillbox')
p = P(); p.box('stone', 0, 0, 1.5, .5, .5, 3.0, bev=.07, seg=2); p.box('stone', 0, 0, .15, .78, .78, .3, bev=.05); p.box('stone', 0, 0, 3.0, .8, .8, .26, bev=.06); p.done('column')
p = P(); p.box('stone', 0, 0, .1, 1.05, 2.3, .2, bev=.04); p.box('stone', 0, 0, .5, .85, 2.05, .62, bev=.03); p.box('stone', .1, .05, .9, .98, 2.2, .17, (0, .03, .07), bev=.04, seg=2); [p.box('stone', sx * .44, y, .5, .04, .32, .42, bev=.015) for sx in (-1, 1) for y in (-.66, 0, .66)]; p.done('tomb')
p = P(); p.box('plank', 0, 0, .55, .09, .045, 1.35, (u(-.1, .1), u(-.08, .08), 0), jit=.007, cuts=2); p.box('plank', 0, -.02, .9, .62, .035, .09, (0, .05, 0), jit=.007); p.done('cross')
p = P(); p.box('plank', 0, 0, .85, .09, .09, 2.0, (0, .04, 0), jit=.008, cuts=3); [p.box('plank', sx * .22, -.06, z, .8, .03, .2, (0, sx * .05, 0), jit=.012) for sx, z in ((1, 1.62), (-1, 1.36))]; p.done('sign')
# ---- machines
def maxim(p, mx=Matrix()):
    q = P(); f = lambda y: (0, y, 0); q.cyl('paint', (0, -.62, 0), (0, .06, 0), .055, n=18); [q.lathe('metal', [(.055, 0), (.061, .003), (.061, .016), (.055, .02)], T_((0, y, 0)) @ RX(math.pi / 2), 18) for y in (-.6, -.45, -.3, -.15, .05)]; q.cyl('metal', (0, -.78, 0), (0, -.6, 0), .014, n=10); q.lathe('metal', [(.02, 0), (.034, .05), (.034, .07), (.018, .07)], T_((0, -.72, 0)) @ RX(math.pi / 2), 14); q.box('paint', 0, .24, -.01, .095, .38, .15, bev=.01); q.box('metal', 0, .22, .075, .085, .3, .02); q.box('metal', .0, .45, .0, .02, .03, .13); [q.cyl('plank', (sx * .05, .47, -.055), (sx * .05, .47, .055), .013) for sx in (-1, 1)]; q.box('metal', .075, .12, .0, .06, .12, .05); [q.cyl('metal', (.12 + i * .021, .12, -.01 - i * i * .004), (.12 + i * .021, .045, -.01 - i * i * .004), .006, .004, 6) for i in range(9)]; q.box('metal', 0, .1, .12, .012, .012, .07); me = bpy.data.meshes.new('q'); q.bm.to_mesh(me); q.bm.free(); me.transform(mx); p.bm.from_mesh(me)
p = P(); maxim(p); p.done('mg_gun')
p = P(); [p.cyl('metal', (0, 0, .82), (x, y, 0), .022, .017, 8) for x, y in ((-.52, -.42), (.52, -.42), (0, .78))]; p.lathe('metal', [(.0, .78), (.07, .78), (.075, .86), (.04, .9), (.04, .95), (0, .95)], n=14); [p.box('metal', x, y, .01, .12, .1, .02) for x, y in ((-.52, -.42), (.52, -.42), (0, .78))]; p.box('paint', .32, -.05, .16, .13, .3, .25, bev=.012); p.done('mg_tripod')
p = P(); p.box('paint', 0, .1, .35, 1.0, .8, .06); [p.box('paint', sx * .8, .2, .62, .55, .035, 1.0, (.1, 0, sx * .06)) for sx in (-1, 1)]; p.box('paint', 0, .22, 1.05, 1.1, .035, .3, (.1, 0, 0)); p.cyl('metal', (0, .45, .85), (0, -1.65, 1.15), .085, .06, 16); p.cyl('paint', (0, .7, .68), (0, -.9, .93), .1, n=14); p.box('metal', 0, .55, .83, .22, .3, .24, (-.14, 0, 0), bev=.02)
for sx in (-1, 1):
    m = T_((sx * .78, .1, .62)) @ RY(math.pi / 2); p.lathe('metal', [(.58, -.04), (.62, -.04), (.62, .04), (.58, .04), (.58, -.04)], m, 28); p.lathe('plank', [(.52, -.035), (.59, -.035), (.59, .035), (.52, .035), (.52, -.035)], m, 28); p.lathe('metal', [(0, -.1), (.09, -.1), (.11, 0), (.09, .1), (0, .1)], m, 14); [p.cyl('plank', (sx * .78, .1 + math.cos(a) * .08, .62 + math.sin(a) * .08), (sx * .78, .1 + math.cos(a) * .54, .62 + math.sin(a) * .54), .028, .024, 6) for a in [k / 12 * math.tau for k in range(12)]]
p.cyl('metal', (-.8, .1, .62), (.8, .1, .62), .04); p.box('paint', 0, 1.4, .3, .22, 2.2, .14, (.12, 0, 0), bev=.02); p.box('paint', 0, 2.45, .14, .5, .1, .3, (.3, 0, 0)); p.done('field_gun')
p = P(); p.lathe('metal', [(.0, 0), (.055, 0), (.055, 1.05), (.05, 1.07), (.042, 1.07), (.042, .1)], T_((0, 0, .06)) @ RX(.42), 16); [p.cyl('metal', (0, -.28, .72), (sx * .34, -.62, 0), .018) for sx in (-1, 1)]; p.box('metal', 0, .05, .03, .36, .36, .06, bev=.015); p.done('mortar')
# Mark IV: the rhomboid, with track plates, sponsons and rivets
p = P(); out = [(-3.9, 1.15), (-3.75, .62), (-3.0, .12), (-1.6, 0), (1.4, 0), (2.9, .35), (3.85, 1.25), (4.0, 1.75), (3.75, 2.1), (2.6, 2.42), (.4, 2.5), (-2.0, 2.05), (-3.5, 1.62)]; rot = RZ(math.pi / 2)
for sx in (-1, 1):
    p.prism('paint', out, .34, T_((sx * 1.18, 0, 0)) @ rot, .02); L = [V3((x, 0, z)) for x, z in out]; per = [(L[i], L[(i + 1) % len(L)]) for i in range(len(L))]; tot = sum((b - a).length for a, b in per); n = 88; d = 0; k = 0; acc = 0
    for i in range(n):
        t = i / n * tot
        while acc + (per[k][1] - per[k][0]).length < t: acc += (per[k][1] - per[k][0]).length; k += 1
        a, b = per[k]; q = a + (b - a).normalized() * (t - acc); dr = (b - a).normalized(); nr = V3((dr.z, 0, -dr.x)); q = q + nr * .035; p.box('metal', sx * 1.18, q.x, q.z, .52, tot / n * .9, .055, (math.atan2(dr.z, dr.x), 0, 0), bev=.008)
    p.prism('paint', [(-1.0, .75), (1.25, .75), (1.25, 1.85), (-1.0, 1.85)], .62, T_((sx * 1.62, 0, 0)) @ rot, .03); p.prism('paint', [(1.25, .75), (1.9, .95), (1.9, 1.7), (1.25, 1.85)], .4, T_((sx * 1.5, 0, 0)) @ rot, .02); p.cyl('metal', (sx * 1.75, -1.5, 1.35), (sx * 1.85, -3.0, 1.38), .075, .06, 14); p.lathe('paint', [(0, -.4), (.34, -.4), (.34, .4), (0, .4)], T_((sx * 1.7, -1.4, 1.32)), 16); [p.cyl('metal', (sx * 1.355, y, z), (sx * 1.375, y, z), .018, n=5) for y in [-2.9 + i * .28 for i in range(22)] for z in (2.0 if abs(y) < 2 else 1.55, .32) if not (-1.95 < y < 1.05 and .7 < z < 1.9)]
p.box('paint', 0, .1, 1.35, 2.05, 5.4, 1.65, bev=.03); p.box('paint', 0, -2.1, 2.35, 1.3, 1.3, .62, (.0, 0, 0), bev=.04); [p.box('dark', sx * .35, -2.76, 2.42, .32, .03, .09) for sx in (-1, 1)]; p.cyl('metal', (0, .9, 2.2), (0, 3.2, 2.35), .07, n=12); [p.box('metal', sx * .98, .2, 2.72, .06, 6.6, .06) for sx in (-1, 1)]; p.box('plank', 0, 2.0, 2.86, 2.7, .3, .24, jit=.02, cuts=3); p.box('metal', 0, -2.77, 1.75, .7, .05, .5, bev=.01); [p.rock('dirt', sx * u(1, 1.4), y, .02, u(.2, .4), .5, 1) for sx in (-1, 1) for y in (-2.4, -1, .4, 1.9)]; p.done('tank')
p = P(); [p.lathe('metal', [(.0, 0), (.055, 0), (.055, .02), (.048, .03), (.048, .42), (.043, .43), (.043, .05), (0, .05)], (T_((x, y, .055 if k < 9 else 0)) @ RX(math.pi / 2) @ RZ(u(0, 6))) if k < 9 else T_((x, y, 0)), 14) for k, (x, y) in enumerate([(u(-.7, .7), u(-.5, .5)) for _ in range(14)])]; p.done('casings')
p = P(); [p.lathe('metal', [(0, 0), (.075, 0), (.075, .3), (.062, .42), (.03, .54), (.0, .57)], T_((x, y, 0)), 14) for x, y in ((-.18, 0), (0, .02), (.18, 0), (-.09, .16), (.09, .16))]; p.done('shells')

if '--preview' in A:
    gpu(6, (1500, 930)); studio(5000); x = 0; row = 0
    order = sorted(ITEMS, key=lambda n: ITEMS[n].dimensions.z); X = Z = 0; Y = 0; hmax = 0
    for n in order:
        o = ITEMS[n]; w = o.dimensions.x + .5
        if X + w > 27: X = 0; Y += hmax + 3.2; hmax = 0
        o.location = (X + w / 2, Y, 0); X += w; hmax = max(hmax, o.dimensions.y)
    bpy.ops.mesh.primitive_plane_add(size=200); l = bpy.data.lights.new('s', 'SUN'); l.energy = 3; lo = bpy.data.objects.new('s', l); lo.rotation_euler = (.8, .3, .4); bpy.context.collection.objects.link(lo); shoot(W + '/kit.png', (13.5, -21, 17), (13.5, 7, 1.5), 40)
else:
    pass
os.makedirs(OUT, exist_ok=True); bpy.ops.object.select_all(action='DESELECT'); [(o.select_set(True), setattr(o, 'location', (0, 0, 0))) for o in ITEMS.values()]
bpy.ops.export_scene.gltf(filepath=OUT + '/kit.glb', use_selection=True, export_format='GLB', export_animations=False, export_yup=True, export_vertex_color='ACTIVE', export_all_vertex_colors=True); print('KIT', round(os.path.getsize(OUT + '/kit.glb') / 1e6, 2), 'MB', len(ITEMS))
