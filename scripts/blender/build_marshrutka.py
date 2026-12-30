# Bishkek marshrutka: an old white high-roof minibus, built from code for web-assets/fleet (src/fleet.js).
# blender -b --factory-startup -P scripts/blender/build_marshrutka.py -- OUT_DIR [--preview]
# Own work. Street photos were only looked at for the proportions; no badge and no texture is copied from them.
#
# Everything is in game axes: x left, y up, z forward, metres. The body is one implicit surface (side view, front view and
# plan view cut into each other with soft edges), a grid is shot onto it, and windows, doors and arches are cut out with booleans.
# Vertex data as in build_fleet.py: paint R = occlusion; trim RGB = colour, UV = (roughness, metal);
# glass UV.x = kind (0 window, .25 head lamp, .5 brake, .75 indicator), UV.y = how bright the lamp burns there.
import bpy, bmesh, json, math, os, sys
import numpy as np
from mathutils import Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else ['.']
OUT = ARGS[0]
NAME = 'marshrutka'
HUB_X, HUB_F, HUB_R, WR = 0.83, 1.80, -1.75, 0.338
LEN, WID, HGT = 5.60, 1.93, 2.62

# ---------------------------------------------------------------- the shape
SIDE = [(-2.70, 0.40), (-2.735, 0.9), (-2.72, 1.5), (-2.68, 2.1), (-2.62, 2.42), (-2.50, 2.525), (-2.2, 2.56), (-1.0, 2.575), (0.2, 2.565), (0.52, 2.535), (0.76, 2.46),
        (0.95, 2.345), (1.12, 2.19), (1.27, 2.045), (1.62, 1.715), (1.985, 1.375), (2.05, 1.330), (2.30, 1.235), (2.50, 1.135), (2.615, 1.055), (2.665, 0.99), (2.70, 0.86), (2.72, 0.70),
        (2.70, 0.40), (2.60, 0.34), (-2.60, 0.34)]
FRONT = [(0.0, 0.30), (0.88, 0.30), (0.925, 0.36), (0.952, 0.55), (0.965, 0.80), (0.968, 1.015), (0.956, 1.035), (0.950, 1.28), (0.925, 1.60), (0.885, 2.06), (0.880, 2.085), (0.866, 2.10),
         (0.845, 2.25), (0.80, 2.42), (0.72, 2.52), (0.58, 2.575), (0.35, 2.605), (0.0, 2.62)]
PLAN = [(0.0, -2.74), (0.86, -2.735), (0.93, -2.70), (0.968, -2.60), (0.972, 1.2), (0.966, 1.7), (0.945, 2.10), (0.905, 2.34), (0.83, 2.52), (0.70, 2.645), (0.45, 2.72), (0.0, 2.74)]


def sd_poly(px, py, poly, half=False):
    """signed distance to a closed polygon; half: the outline is mirrored in x"""
    P = np.array(poly, float)
    if half:
        P = np.vstack([P, (P * [-1, 1])[::-1][1:-1]])
    A, B = P, np.roll(P, -1, 0)
    d = np.full(px.shape, 1e9); inside = np.zeros(px.shape, bool)
    for (ax, ay), (bx, by) in zip(A, B):
        ex, ey = bx - ax, by - ay
        wx, wy = px - ax, py - ay
        t = np.clip((wx * ex + wy * ey) / (ex * ex + ey * ey), 0, 1)
        d = np.minimum(d, (wx - ex * t) ** 2 + (wy - ey * t) ** 2)
        c = ((ay > py) != (by > py))
        with np.errstate(divide='ignore', invalid='ignore'):
            inside ^= c & (px < ax + (py - ay) * ex / (ey if ey else 1e-12))
    return np.where(inside, -1, 1) * np.sqrt(d)


def smax(a, b, k):
    h = np.clip(0.5 + 0.5 * (a - b) / k, 0, 1)
    return b + (a - b) * h + k * h * (1 - h)


def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def body(p):
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    bow = 0.155 * sm(-0.2, 1.4, z)                                  # nose, bonnet, windscreen and the roof above it bend back at the sides
    s = sd_poly(z + bow * x * x + 0.012 * sm(-2.3, -2.7, z) * x * x, y + 0.045 * x * x * sm(1.45, 2.3, y) - 0.02 * sm(1.9, 2.1, z) * sm(0.55, 0.8, x), SIDE)
    f = sd_poly(p[:, 0], y, FRONT, True)
    q = sd_poly(p[:, 0], z, PLAN, True)
    return smax(smax(s, f, 0.055), q, 0.06)


def grad(p, e=0.004):
    g = np.stack([body(p + np.eye(3)[i] * e) - body(p - np.eye(3)[i] * e) for i in range(3)], 1)
    return g / np.maximum(np.linalg.norm(g, axis=1, keepdims=True), 1e-9)


def shoot(o, d, off):
    lo, hi = np.zeros(len(o)), np.full(len(o), 3.2)
    for _ in range(26):
        m = (lo + hi) / 2
        ins = body(o + d * m[:, None]) < off
        lo = np.where(ins, m, lo); hi = np.where(ins, hi, m)
    return o + d * ((lo + hi) / 2)[:, None]


def spine(z):
    return 1.15 - 0.33 * sm(1.2, 2.15, z)


def shell(off, nz, na, cap):
    """closed grid on body() = off: rings along z, half spheres of rays at both ends"""
    th = np.linspace(0, 2 * np.pi, 1441)[:-1]                        # angles spread by length and by bend of the middle section
    o = np.tile([0, 1.15, -1.0], (1440, 1)); d = np.stack([np.sin(th), -np.cos(th), 0 * th], 1)
    P = shoot(o, d, off); step = np.linalg.norm(np.roll(P, -1, 0) - P, axis=1)
    T = np.roll(P, -1, 0) - P; a = np.arctan2(T[:, 1], T[:, 0]); bend = np.abs(np.angle(np.exp(1j * (np.roll(a, -1) - a))))
    half = 720; w = np.cumsum((step / step.sum() + 1.1 * np.minimum(bend, 0.12) / np.minimum(bend, 0.12).sum())[:half]); w = np.r_[0, w / w[-1]]
    k = np.interp(np.linspace(0, 1, na // 2 + 1), w, np.linspace(0, np.pi, half + 1))
    ang = np.r_[k, 2 * np.pi - k[1:-1][::-1]]
    zs = np.r_[np.linspace(-2.35, 0.3, max(4, int(nz * 0.38)), endpoint=False), np.linspace(0.3, 2.22, max(6, nz - int(nz * 0.38)))]
    rows = [(z, 0.0) for z in zs]
    e = np.linspace(0, np.pi / 2, cap + 1)[1:-1]
    rows = [(zs[0], -t) for t in e[::-1]] + rows + [(zs[-1], t) for t in e]
    O, D = [], []
    for z, t in rows:
        for a in ang:
            O.append((0, spine(z), z)); D.append((math.sin(a) * math.cos(t), -math.cos(a) * math.cos(t), math.sin(t)))
    O += [(0, spine(zs[0]), zs[0]), (0, spine(zs[-1]), zs[-1])]; D += [(0, 0, -1), (0, 0, 1)]
    V = shoot(np.array(O, float), np.array(D, float), off)
    n, F, m = len(ang), [], len(rows)
    for r in range(m - 1):
        for i in range(n):
            j = (i + 1) % n; F.append((r * n + i, r * n + j, (r + 1) * n + j, (r + 1) * n + i))
    for i in range(n):
        j = (i + 1) % n; F.append((m * n, j, i)); F.append((m * n + 1, (m - 1) * n + i, (m - 1) * n + j))
    return V, F


# ---------------------------------------------------------------- Blender helpers (game axes -> Blender: x, -z, y)
PAINT, TRIM, GLASS = 0, 1, 2
B = lambda p: (p[0], -p[2], p[1])
COL = bpy.context.scene.collection
# name: colour, roughness, metal
MAT = {'black': ((0.012, 0.012, 0.013), 0.55, 0), 'gloss': ((0.008, 0.008, 0.009), 0.12, 0), 'gap': ((0.006, 0.006, 0.006), 0.95, 0), 'bumper': ((0.105, 0.108, 0.112), 0.62, 0), 'plastic': ((0.030, 0.031, 0.033), 0.6, 0),
       'chrome': ((0.62, 0.63, 0.64), 0.16, 1), 'mirror': ((0.75, 0.78, 0.80), 0.03, 1), 'inside': ((0.23, 0.225, 0.21), 0.92, 0), 'floor': ((0.05, 0.05, 0.05), 0.95, 0), 'seat': ((0.045, 0.055, 0.085), 0.92, 0), 'seat2': ((0.10, 0.028, 0.03), 0.92, 0),
       'tyre': ((0.014, 0.014, 0.015), 0.9, 0), 'steel': ((0.20, 0.205, 0.21), 0.42, 0.6), 'dark': ((0.02, 0.02, 0.02), 0.85, 0), 'hatch': ((0.55, 0.56, 0.56), 0.5, 0), 'reflector': ((0.42, 0.43, 0.45), 0.25, 0.9),
       'skin': ((0.33, 0.215, 0.155), 0.6, 0), 'hair': ((0.012, 0.010, 0.009), 0.8, 0), 'c1': ((0.05, 0.06, 0.09), 0.9, 0), 'c2': ((0.20, 0.05, 0.05), 0.9, 0), 'c3': ((0.24, 0.23, 0.21), 0.9, 0), 'c4': ((0.05, 0.11, 0.08), 0.9, 0), 'scarf': ((0.42, 0.30, 0.34), 0.9, 0),
       'orange': ((0.75, 0.20, 0.02), 0.3, 0)}
KEYS = ['paint'] + list(MAT)
SLOT = {k: i for i, k in enumerate(KEYS)}


def mats(o):
    for k in KEYS:
        o.data.materials.append(bpy.data.materials.get(k) or bpy.data.materials.new(k))


def mk(name, V, F, slot='paint'):
    me = bpy.data.meshes.new(name); me.from_pydata([B(v) for v in V], [], [tuple(f) for f in F]); o = bpy.data.objects.new(name, me); COL.objects.link(o); mats(o)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    for f in bm.faces: f.material_index = SLOT[slot]
    bm.to_mesh(me); bm.free()
    return o


def boolean(o, cut, op='DIFFERENCE'):
    m = o.modifiers.new('b', 'BOOLEAN'); m.operation = op; m.solver = 'EXACT'; m.object = cut
    if hasattr(m, 'material_mode'): m.material_mode = 'INDEX'
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); old = o.data; o.data = me; bpy.data.meshes.remove(old)
    return o


def drop(*os_):
    for o in os_: bpy.data.objects.remove(o, do_unlink=True)


def rounded(poly, r, n=4):
    """polygon with its corners rounded; r one number or one per corner"""
    P = [Vector(p) for p in poly]; out = []
    for i, p in enumerate(P):
        a, b = (P[i - 1] - p), (P[(i + 1) % len(P)] - p); R = r[i] if isinstance(r, (list, tuple)) else r
        c = a.normalized().dot(b.normalized()); half = math.acos(max(-1, min(1, c))) / 2
        t = min(R / math.tan(half), a.length * 0.48, b.length * 0.48)
        if R <= 0 or t < 1e-4: out.append(p); continue
        s, e = p + a.normalized() * t, p + b.normalized() * t
        for k in range(n + 1):
            u = k / n; out.append(s * (1 - u) ** 2 + p * 2 * u * (1 - u) + e * u * u)
    return [(v.x, v.y) for v in out]


def grow(poly, d):
    """outline moved outwards by d"""
    P = np.array(poly); A = 0.5 * np.sum(P[:, 0] * np.roll(P[:, 1], -1) - np.roll(P[:, 0], -1) * P[:, 1]); s = 1 if A > 0 else -1; n = len(P); out = []
    for i in range(n):
        a, b = P[i] - P[i - 1], P[(i + 1) % n] - P[i]
        na = np.array([a[1], -a[0]]) / (np.linalg.norm(a) + 1e-12) * s; nb = np.array([b[1], -b[0]]) / (np.linalg.norm(b) + 1e-12) * s
        m = na + nb; m /= np.linalg.norm(m) + 1e-12; out.append(tuple(P[i] + m * d / max(0.4, m.dot(na))))
    return out


def prism(poly, axis, a, b, slot='gap', hole=None):
    """extrusion. axis 'x': poly is (z, y); 'z': poly is (x, y); 'y': poly is (x, z). hole: an inner outline of as many points"""
    at = {'x': lambda p, t: (t, p[1], p[0]), 'z': lambda p, t: (p[0], p[1], t), 'y': lambda p, t: (p[0], t, p[1])}[axis]; n = len(poly)
    V = [at(p, a) for p in poly] + [at(p, b) for p in poly]
    if not hole:
        F = [list(range(n))[::-1], list(range(n, 2 * n))] + [(i, (i + 1) % n, n + (i + 1) % n, n + i) for i in range(n)]
        return mk('prism', V, F, slot)
    V += [at(p, a) for p in hole] + [at(p, b) for p in hole]; F = []
    for i in range(n):
        j = (i + 1) % n; F += [(i, j, n + j, n + i), (2 * n + j, 2 * n + i, 3 * n + i, 3 * n + j), (j, i, 2 * n + i, 2 * n + j), (n + i, n + j, 3 * n + j, 3 * n + i)]
    return mk('ring', V, F, slot)


def join(objs):
    objs = [o for o in objs if o]
    bm = bmesh.new()
    for o in objs:
        me = o.data; bm.from_mesh(me)
    o = objs[0]; bm.to_mesh(o.data); bm.free(); drop(*objs[1:])
    return o


def box(c, s, slot, bevel=0.0, seg=1, rot=(0, 0, 0)):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts: v.co = Vector((v.co.x * s[0], v.co.y * s[2], v.co.z * s[1]))
    if bevel: bmesh.ops.bevel(bm, geom=bm.edges[:], offset=bevel, segments=seg, affect='EDGES', profile=0.6)
    from mathutils import Euler, Matrix
    R = Euler((rot[0], -rot[2], rot[1])).to_matrix()
    for v in bm.verts: v.co = R @ v.co + Vector(B(c))
    for f in bm.faces: f.material_index = SLOT[slot]; f.smooth = bevel > 0
    me = bpy.data.meshes.new('box'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('box', me); COL.objects.link(o); mats(o)
    return o


def ball(c, s, slot, u=10, v=7):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=u, v_segments=v, radius=1)
    for w in bm.verts: w.co = Vector((w.co.x * s[0], w.co.y * s[2], w.co.z * s[1])) + Vector(B(c))
    for f in bm.faces: f.material_index = SLOT[slot]; f.smooth = True
    me = bpy.data.meshes.new('ball'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('ball', me); COL.objects.link(o); mats(o)
    return o


def rod(a, b, r, slot, n=6):
    a, b = Vector(B(a)), Vector(B(b)); bm = bmesh.new(); bmesh.ops.create_cone(bm, segments=n, radius1=r, radius2=r, depth=(b - a).length, cap_ends=True)
    R = (b - a).to_track_quat('Z', 'Y').to_matrix()
    for v in bm.verts: v.co = R @ v.co + (a + b) / 2
    for f in bm.faces: f.material_index = SLOT[slot]; f.smooth = len(f.verts) == 4
    me = bpy.data.meshes.new('rod'); bm.to_mesh(me); bm.free(); o = bpy.data.objects.new('rod', me); COL.objects.link(o); mats(o)
    return o


def lathe(prof, n, slots, c=(0, 0, 0), side=1):
    """prof: [(x, radius)] turned about the x axis; slots: one per band"""
    V, F, S = [], [], []
    for x, r in prof:
        for i in range(n):
            a = 2 * math.pi * i / n; V.append((c[0] + side * x, c[1] + r * math.cos(a), c[2] + r * math.sin(a)))
    for k in range(len(prof) - 1):
        for i in range(n):
            j = (i + 1) % n; f = (k * n + i, k * n + j, (k + 1) * n + j, (k + 1) * n + i); F.append(f); S.append(slots[k])
    me = bpy.data.meshes.new('lathe'); me.from_pydata([B(v) for v in V], [], F); o = bpy.data.objects.new('lathe', me); COL.objects.link(o); mats(o)
    for p, s in zip(me.polygons, S): p.material_index = SLOT[s]; p.use_smooth = True
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return o


# ---------------------------------------------------------------- outlines
R4 = lambda z0, z1, y0, y1: [(z0, y0), (z1, y0), (z1, y1), (z0, y1)]
WINS = [R4(-0.27, 0.72, 1.35, 1.985), R4(-1.38, -0.39, 1.35, 1.985), R4(-2.49, -1.50, 1.35, 1.985)]
DOORW = [(0.93, 1.33), (1.80, 1.33), (1.76, 1.40), (1.205, 1.955), (1.13, 1.985), (0.93, 1.985)]
DOOR = [(0.86, 0.43), (1.42, 0.43), (1.42, 0.62), (1.92, 1.00), (1.92, 1.25), (1.18, 2.02), (1.10, 2.06), (0.86, 2.07)]
SLIDE = [(-0.33, 0.43), (0.80, 0.43), (0.80, 2.07), (-0.33, 2.07)]
SCREEN = [(-0.80, 1.375), (0.80, 1.375), (0.735, 2.02), (-0.735, 2.02)]
REARW = [(0.06, 1.37), (0.74, 1.37), (0.70, 1.97), (0.06, 1.97)]
LAMP = [(0.475, 0.795), (0.90, 0.80), (0.955, 0.90), (0.955, 1.03), (0.80, 1.055), (0.50, 0.985)]
TAIL = [(0.80, 0.80), (1.0, 0.80), (1.0, 1.30), (0.83, 1.30)]
GRILLE = [(-0.445, 0.775), (0.445, 0.775), (0.475, 0.975), (-0.475, 0.975)]
HOLE = [(0.50, 0.455), (0.78, 0.47), (0.82, 0.585), (0.50, 0.565)]
NEG = lambda poly: [(-x, y) for x, y in poly][::-1]


def build(lv):
    """lv 0, 1, 2 -> {'paint','trim','glass'}: lists of meshes"""
    q = [dict(nz=150, na=150, cap=26, rn=4), dict(nz=90, na=92, cap=16, rn=2), dict(nz=52, na=56, cap=10, rn=1)][lv]   # dense: the edges need it, decimated afterwards
    rn = q['rn']
    S = mk('S', *shell(0.0, q['nz'], q['na'], q['cap']))
    inner = mk('In', *shell(-0.055, [22, 14, 10][lv], [28, 20, 14][lv], [4, 3, 2][lv]), 'inside')
    boolean(inner, C := prism([(-2.60, 0.62), (1.93, 0.62), (1.93, 1.20), (1.60, 1.75), (1.60, 3.0), (-2.60, 3.0)], 'x', -2, 2, 'floor'), 'INTERSECT'); drop(C)
    boolean(S, inner); drop(inner)
    ro = lambda p, r: rounded(p, r, rn)
    # windows: right through the wall of 5 cm
    for sx in (1, -1):
        a, b = sorted((sx * 0.70, sx * 1.2))
        cuts = [prism(ro(w, 0.075), 'x', a, b, 'gap') for w in WINS] + [prism(ro(DOORW, [0.05, 0.03, 0.03, 0.05, 0.06, 0.06]), 'x', a, b, 'gap')]
        cuts.append(prism([(HUB_F + 0.44 * math.cos(t), WR + 0.02 + 0.44 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, [30, 18, 12][lv], False)], 'x', *sorted((sx * 0.60, sx * 1.2)), 'dark'))
        cuts.append(prism([(HUB_R + 0.415 * math.cos(t), WR + 0.02 + 0.415 * math.sin(t)) for t in np.linspace(0, 2 * math.pi, [30, 18, 12][lv], False)], 'x', *sorted((sx * 0.60, sx * 1.2)), 'dark'))
        c = join(cuts); boolean(S, c); drop(c)
    c = join([prism(ro(SCREEN, [0.09, 0.09, 0.11, 0.11]), 'z', 1.05, 2.6, 'gloss'), prism(ro(REARW, 0.07), 'z', -3, -2.55, 'gap'), prism(ro(NEG(REARW), 0.07), 'z', -3, -2.55, 'gap')]); boolean(S, c); drop(c)
    # lamps and grille are pockets
    if lv < 2:
        c = join([prism(ro(LAMP, 0.03), 'z', 2.33, 3, 'reflector'), prism(ro(NEG(LAMP), 0.03), 'z', 2.33, 3, 'reflector'), prism(ro(GRILLE, 0.03), 'z', 2.56, 3, 'black')]); boolean(S, c); drop(c)
        c = join([prism(TAIL, 'z', -3, -2.60, 'reflector'), prism(NEG(TAIL), 'z', -3, -2.60, 'reflector')]); boolean(S, c); drop(c)
        # gaps round the doors: 8 mm
        g = 0.004 if lv == 0 else 0.006
        ring = lambda p, r, ax, a, b: prism(grow(rounded(p, r, 2), g), ax, a, b, 'gap', grow(rounded(p, r, 2), -g))
        door = []
        for a, b in ((0.80, 1.2), (-1.2, -0.80)):                    # no gap up the A pillar: the surface turns away from the cut there and the edge frays
            d = ring(DOOR, 0.05, 'x', a, b); c = prism([(1.16, 1.27), (2.2, 1.27), (2.2, 2.3), (1.16, 2.3)], 'x', -2, 2, 'gap'); boolean(d, c); drop(c); door.append(d)
        c = join([*door, ring(SLIDE, 0.05, 'x', -1.2, -0.80), prism(R4(-2.42, -0.36, 1.050, 1.074), 'x', -1.2, -0.925, 'gap')]); boolean(S, c); drop(c)
        c = join([ring([(0.0 + g, 0.50), (0.80, 0.50), (0.775, 2.10), (0.0 + g, 2.10)], 0.04, 'z', -3, -2.60), ring(NEG([(0.0 + g, 0.50), (0.80, 0.50), (0.775, 2.10), (0.0 + g, 2.10)]), 0.04, 'z', -3, -2.60)]); boolean(S, c); drop(c)
        # the bonnet
        c = ring([(-0.76, 2.03), (0.76, 2.03), (0.70, 2.38), (0.46, 2.575), (-0.46, 2.575), (-0.70, 2.38)], 0.05, 'y', 1.00, 1.7); boolean(S, c); drop(c)
    # ---- glass: pieces of the same surface, a little deeper than the paint
    glass = []
    def pane(cut, off, kind, tag='win', dens=None):
        o = mk('g', *shell(off, *(dens or [(60, 72, 12), (36, 48, 9), (22, 30, 6)][lv])), 'paint'); boolean(o, cut, 'INTERSECT'); drop(cut)
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != 0], context='FACES'); bm.to_mesh(o.data); bm.free()
        o['kind'] = kind; o['tag'] = tag
        return o
    side = []
    for sx in (1, -1):
        a, b = sorted((sx * 0.70, sx * 1.2)); side += [prism(ro(w, 0.075), 'x', a, b) for w in WINS] + [prism(ro(DOORW, [0.05, 0.03, 0.03, 0.05, 0.06, 0.06]), 'x', a, b)]
    glass.append(pane(join(side), -0.012, 0.0))
    glass.append(pane(join([prism(ro(SCREEN, [0.09, 0.09, 0.11, 0.11]), 'z', 1.05, 2.6), prism(ro(REARW, 0.07), 'z', -3, -2.55), prism(ro(NEG(REARW), 0.07), 'z', -3, -2.55)]), -0.010, 0.0))
    up = 0.002 if lv < 2 else 0.006
    glass.append(pane(join([prism(ro(LAMP, 0.03), 'z', 2.33, 3), prism(ro(NEG(LAMP), 0.03), 'z', 2.33, 3)]), up, 0.25, 'head', [(90, 110, 26), (56, 66, 16), (30, 40, 10)][lv]))
    glass.append(pane(join([prism(TAIL, 'z', -3, -2.60), prism(NEG(TAIL), 'z', -3, -2.60)]), up, 0.5, 'tail', [(60, 110, 26), (40, 66, 16), (26, 40, 10)][lv]))
    # ---- everything bolted on
    T = []
    fat = mk('fat', *shell(0.030, *[(90, 110, 26), (56, 66, 16), (36, 40, 10)][lv]), 'bumper')
    fb = join([prism([(1.0, 0.315), (1.0, 0.735), (-1.0, 0.735), (-1.0, 0.315)], 'z', 2.235, 3, 'bumper')]); boolean(fb, fat, 'INTERSECT')
    rb = prism([(1.0, 0.40), (1.0, 0.60), (-1.0, 0.60), (-1.0, 0.40)], 'z', -3, -2.50, 'bumper'); boolean(rb, fat, 'INTERSECT'); drop(fat)
    if lv < 2:                                                      # air holes: black patches on the bumper
        c = join([prism(ro(P_, 0.02), 'z', 2.30, 3, 'gap') for P_ in ([(-0.40, 0.650), (0.40, 0.650), (0.40, 0.70), (-0.40, 0.70)], HOLE, NEG(HOLE))])
        o = mk('g', *shell(0.0325, *[(60, 60, 14), (40, 44, 10)][lv]), 'black'); boolean(o, c, 'INTERSECT'); drop(c)
        bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != SLOT['black']], context='FACES'); bm.to_mesh(o.data); bm.free(); T.append(o)
    # wheel housings
    for s in (1, -1):
        for z, R in ((HUB_F, 0.445), (HUB_R, 0.42)):
            n = [14, 9, 6][lv]; A = np.linspace(-0.25, math.pi + 0.25, n + 1); V = [(s * x, WR + 0.02 + R * math.sin(a), z + R * math.cos(a)) for x in (0.93, 0.56) for a in A]
            T.append(mk('arch', V + [(s * 0.56, WR, z)], [(i, i + 1, n + 2 + i, n + 1 + i) for i in range(n)] + [(n + 1 + i, n + 2 + i, 2 * n + 2) for i in range(n)], 'dark'))
    T += [fb, rb]
    P = []                                                          # extra painted pieces
    if lv < 2:
        for i in range(4 if lv == 0 else 3):                         # bars of the grille
            y = 0.805 + i * (0.048 if lv == 0 else 0.066); w = 0.445 + (y - 0.775) * 0.15
            V = []; F = []; n = 6 if lv == 0 else 4
            for k in range(n + 1):
                x = -w + 2 * w * k / n; z = 2.685 - 0.155 * x * x - (y - 0.8) * 0.16 - 0.11 * abs(x / w) ** 6 * 0.2
                V += [(x, y - 0.012, z - 0.02), (x, y - 0.004, z), (x, y + 0.012, z - 0.012)]
            for k in range(n):
                for m in range(2): F.append((k * 3 + m, k * 3 + 3 + m, k * 3 + 4 + m, k * 3 + 1 + m))
            T.append(mk('bar', V, F, 'plastic' if lv else 'reflector'))
        T.append(lathe([(0.0, 0.0), (0.012, 0.060), (0.020, 0.068), (0.016, 0.082), (0.0, 0.086)], 20 if lv == 0 else 10, ['plastic', 'chrome', 'chrome', 'chrome'], (0, 0, 0)))
        e = T[-1]
        for v in e.data.vertices: x, y, z = v.co.x, v.co.z, -v.co.y; v.co = B((z, 0.885 + y, 2.678 + x))      # a plain ring: no maker's mark
        # frame of the grille
        fr = prism(grow(rounded(GRILLE, 0.03, 2), 0.004), 'z', 2.5, 3, 'chrome', grow(rounded(GRILLE, 0.03, 2), -0.012)); f2 = mk('fat', *shell(0.008, *[(90, 110, 26), (40, 56, 14)][lv]), 'chrome'); boolean(fr, f2, 'INTERSECT'); drop(f2); T.append(fr)
    # black band printed round the windscreen
    if lv < 2:
        r0 = rounded(SCREEN, [0.09, 0.09, 0.11, 0.11], rn); f2 = mk('fat', *shell(-0.013, 30, 40, 5), 'gloss'); fr = prism(r0, 'z', 1.05, 2.6, 'gap', grow(r0, -0.045)); boolean(f2, fr, 'INTERSECT'); drop(fr)
        bm = bmesh.new(); bm.from_mesh(f2.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index != SLOT['gloss']], context='FACES'); bm.to_mesh(f2.data); bm.free(); T.append(f2)
        # head lamps: bowls and a bulb, tail lamp walls are the pocket
        for s in (1, -1):
            T.append(lathe([(0.0, 0.0), (0.004, 0.03), (0.055, 0.082), (0.06, 0.088)], 16 if lv == 0 else 8, ['mirror', 'chrome', 'chrome']))
            for v in T[-1].data.vertices: x, y, z = v.co.x, v.co.z, -v.co.y; v.co = B((s * 0.70 + z, 0.915 + y, 2.47 + x))
    # air intake under the windscreen, wipers
    T.append(box((0, 1.318, 2.075), (0.62, 0.012, 0.075), 'black', rot=(0.36, 0, 0)))
    if lv < 2:
        for x0, x1 in ((0.62, -0.05), (0.02, -0.60)):
            pts = []
            for x, y in ((x0, 1.385), (x1, 1.425)):
                z = 1.985 - 0.155 * x * x - (y - 1.375) * 1.07; pts.append((x, y + 0.022, z + 0.022))
            T.append(rod(pts[0], pts[1], 0.009, 'black', 4))
    # mirrors
    for s in (1, -1):
        T.append(box((s * 1.115, 1.52, 1.66), (0.20, 0.33, 0.115), 'plastic', 0.0 if lv == 2 else 0.035, [3, 1, 1][lv], (0, s * 0.10, 0)))
        if lv < 2:
            T.append(box((s * 1.115 + s * 0.006, 1.525, 1.598), (0.155, 0.275, 0.008), 'mirror', rot=(0, s * 0.10, 0)))
            for y in (1.40, 1.62): T.append(rod((s * 0.93, y, 1.70), (s * 1.05, y, 1.68), 0.014, 'plastic', 6))
        # sail behind the A pillar, door handles, markers
        if lv < 2:
            T.append(box((s * 0.972, 1.10, 1.00), (0.03, 0.035, 0.13), 'black', 0.008))
            for z, y in ((0.55, 0.66), (-0.85, 0.66), (-2.35, 0.66), (2.16, 1.10)): T.append(box((s * (0.968 if z < 2 else 0.945), y, z), (0.018, 0.035, 0.075), 'orange'))
    if lv < 2: T.append(box((-0.972, 1.10, 0.70), (0.03, 0.035, 0.13), 'black', 0.008))
    T.append(box((0.10, 1.03, -2.745), (0.20, 0.04, 0.03), 'black'))
    # roof hatches, one of them ajar, and an aerial
    for z, tilt in ((-0.35, -0.07), (-1.75, 0.0)):
        T.append(box((0, 2.63 + (0.035 if tilt else 0.0), z), (0.66, 0.035, 0.62), 'hatch', 0 if lv == 2 else 0.012, 1, (tilt, 0, 0)))
        if lv < 2: T.append(box((0, 2.60, z), (0.60, 0.06, 0.56), 'black'))
    if lv == 0: T.append(rod((0.0, 2.50, 0.62), (0.0, 2.72, 0.50), 0.006, 'black', 4))
    # ---- inside
    T.append(box((0, 1.13, 1.72), (1.70, 0.36, 0.42), 'black', 0 if lv == 2 else 0.05, 1, (0.25, 0, 0)))
    rows = [(-0.05, (-0.62, 0.12, 0.62)), (-0.85, (-0.18, 0.28, 0.70)), (-1.60, (-0.18, 0.28, 0.70)), (-2.25, (-0.66, -0.22, 0.22, 0.66))]
    who = [('c1', 'hair'), ('c2', 'scarf'), ('c3', 'hair'), ('c4', 'hair'), ('c1', 'scarf'), ('c3', 'hair'), ('c2', 'hair'), ('c4', 'scarf')]
    k = 0; ppl = []
    seats = [(1.02, 0.37), (1.02, -0.45)] + [(z, x) for z, xs in rows for x in xs]
    for i, (z, x) in enumerate(seats):
        c = 'seat' if i < 2 or i % 5 else 'seat2'
        if lv < 2:
            T.append(box((x, 1.00, z), (0.42, 0.12, 0.42), c)); T.append(box((x, 1.32, z - 0.21), (0.42, 0.56, 0.10), c, 0.03 if lv == 0 else 0, 1, (-0.12, 0, 0))); T.append(box((x, 1.68, z - 0.26), (0.24, 0.16, 0.07), c, 0.02 if lv == 0 else 0))
        else: T.append(box((x, 1.36, z - 0.2), (0.42, 0.72, 0.10), c))
        if i == 0 or i % 3 == 2: continue                           # the driver comes from fleet.js, some seats are empty
        a, h = who[k % len(who)]; k += 1; seg = [(9, 7), (6, 4), (5, 3)][lv]
        body_ = [ball((x, 1.36, z - 0.02), (0.205, 0.29, 0.125), a, *seg), ball((x, 1.765, z + 0.02), (0.082, 0.112, 0.094), 'skin', *seg), ball((x, 1.80, z - 0.004), (0.095, 0.108, 0.104), h, *seg)]
        for o in body_: o['seat'] = k
        ppl += body_
    if lv == 0:
        w = lathe([(-0.012, 0.185), (0.0, 0.20), (0.012, 0.185), (0.0, 0.17), (-0.012, 0.185)], 16, ['black'] * 4)
        for v in w.data.vertices: x, y, z = v.co.x, v.co.z, -v.co.y; a = 1.05; v.co = B((0.37 + z, 1.36 + y * math.cos(a) - x * math.sin(a), 1.42 - y * math.sin(a) * -1 * -1 - x * math.cos(a)))
        T.append(w)
    return S, glass, T, P, ppl


# ---------------------------------------------------------------- vertex data
def tri(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bmesh.ops.triangulate(bm, faces=bm.faces); bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges); bm.to_mesh(o.data); bm.free()


def corner_normals(o, on_body, sharp=38):
    """on the body the exact normal of the surface, elsewhere smooth up to an angle"""
    me = o.data
    bm = bmesh.new(); bm.from_mesh(me)
    for e in bm.edges: e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0) < math.radians(sharp) and e.link_faces[0].material_index == e.link_faces[1].material_index
    for f in bm.faces: f.smooth = True
    bm.to_mesh(me); bm.free()
    if on_body is None: return
    N = np.empty(len(me.loops) * 3, 'f'); me.corner_normals.foreach_get('vector', N); N = N.reshape(-1, 3)
    vi = np.empty(len(me.loops), 'i'); me.loops.foreach_get('vertex_index', vi); co = np.empty(len(me.vertices) * 3, 'f'); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
    P = np.stack([co[:, 0], co[:, 2], -co[:, 1]], 1).astype(float); g = grad(P, 0.018); near = np.abs(body(P) - on_body) < 0.014; G = np.stack([g[:, 0], -g[:, 2], g[:, 1]], 1)
    fn = np.repeat(np.array([p.normal for p in me.polygons]), [p.loop_total for p in me.polygons], 0); L = G[vi]
    use = near[vi] & (np.sum(fn * L, 1) > 0.62); N[use] = L[use]
    me.normals_split_custom_set([tuple(n) for n in N])


def attrs(o, fn):
    """fn(poly slot, xyz of the corner) -> (rgba), (u, v)"""
    me = o.data
    for a in list(me.color_attributes): me.color_attributes.remove(a)
    while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
    c = me.color_attributes.new('Color', 'FLOAT_COLOR', 'CORNER'); u = me.uv_layers.new(name='UVMap')
    for p in me.polygons:
        for li in p.loop_indices:
            v = me.vertices[me.loops[li].vertex_index].co; col, uv = fn(KEYS[p.material_index], (v.x, v.z, -v.y)); c.data[li].color = col; u.data[li].uv = uv


def split(o, keep):
    n = o.copy(); n.data = o.data.copy(); COL.objects.link(n)
    for ob, k in ((o, True), (n, False)):
        bm = bmesh.new(); bm.from_mesh(ob.data); bmesh.ops.delete(bm, geom=[f for f in bm.faces if (KEYS[f.material_index] in keep) != k], context='FACES'); bm.to_mesh(ob.data); bm.free()
    return o, n


def trim_attr(slot, p):
    c, r, m = MAT[slot]; return (*c, 1.0), (r, m)


def lamp_attr(o):
    kind, tag = o['kind'], o['tag']
    def fn(slot, p):
        x, y, z = abs(p[0]), p[1], p[2]
        if tag == 'win': return (0.016, 0.020, 0.022, 0.6), (0.0, 0.0)
        if tag == 'head': return (0.80, 0.83, 0.85, 0.16), (kind, max(0.0, 1 - math.hypot(x - 0.70, y - 0.915) / 0.15))
        return (0.45, 0.012, 0.012, 0.92), (kind, 1.0)
    return fn


def lamps(o):
    """cut the lamp covers into their parts: indicator outside at the front, indicator and reversing light at the back"""
    me = o.data; bm = bmesh.new(); bm.from_mesh(me)
    planes = [((0.85, 0, 0), (1, 0, 0)), ((-0.85, 0, 0), (1, 0, 0))] if o['tag'] == 'head' else [((0, 0, 1.13), (0, 0, 1)), ((0, 0, 0.97), (0, 0, 1))]
    for co, no in planes: bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], plane_co=co, plane_no=no)
    bm.to_mesh(me); bm.free()
    base = lamp_attr(o); me = o.data; attrs(o, base); c, u = me.color_attributes[0], me.uv_layers[0]
    for p in me.polygons:
        x, y = abs(p.center.x), p.center.z; turn = x > 0.85 if o['tag'] == 'head' else y > 1.13; rev = o['tag'] == 'tail' and 0.97 < y <= 1.13
        for li in p.loop_indices:
            if turn: c.data[li].color = (0.78, 0.56, 0.36, 0.30) if o['tag'] == 'head' else (0.70, 0.20, 0.02, 0.92); u.data[li].uv = (0.75, 1.0)
            elif rev: c.data[li].color = (0.70, 0.70, 0.70, 0.85); u.data[li].uv = (0.0, 0.0)


def paint_attr(slot, p):
    return (0.5 - 0.22 * float(sm(0.62, 0.32, np.array(p[1]))), 0.5, 0.5, 1.0), (0.3, 0.2)


def decimate(o, tris):
    n = len(o.data.polygons)
    if n <= tris: return
    m = o.modifiers.new('d', 'DECIMATE'); m.ratio = tris / n; m.use_collapse_triangulate = True
    dg = bpy.context.evaluated_depsgraph_get(); me = bpy.data.meshes.new_from_object(o.evaluated_get(dg)); o.modifiers.clear(); o.data = me


def wheel(lv):
    n = [28, 16, 9][lv]
    tyre = [(0.060, 0.205), (0.098, 0.225), (0.108, 0.270), (0.098, 0.318), (0.075, WR), (-0.075, WR), (-0.098, 0.318), (-0.105, 0.27), (-0.095, 0.21)] if lv < 2 else [(0.09, 0.205), (0.10, 0.32), (0.08, WR), (-0.10, WR)]
    o = [lathe(tyre, n, ['tyre'] * (len(tyre) - 1))]
    disc = [(0.075, 0.212), (0.085, 0.205), (0.080, 0.193), (0.030, 0.180), (0.022, 0.160), (0.050, 0.110), (0.055, 0.075), (0.075, 0.066), (0.082, 0.045), (0.082, 0.0)] if lv == 0 else [(0.08, 0.212), (0.078, 0.193), (0.026, 0.175), (0.052, 0.10), (0.080, 0.06), (0.082, 0.0)] if lv == 1 else [(0.09, 0.21), (0.04, 0.16), (0.07, 0.0)]
    o.append(lathe(disc, n, ['steel'] * (len(disc) - 1)))
    if lv == 0:
        for i in range(9):                                           # holes in the steel disc, nuts
            a = 2 * math.pi * i / 9; o.append(box((0.041, 0.137 * math.cos(a), 0.137 * math.sin(a)), (0.012, 0.030, 0.042), 'gap', rot=(a, 0, 0)))
        for i in range(6):
            a = 2 * math.pi * i / 6; o.append(rod((0.05, 0.088 * math.cos(a), 0.088 * math.sin(a)), (0.070, 0.088 * math.cos(a), 0.088 * math.sin(a)), 0.009, 'steel', 5))
    return join(o)


BUDGET = [dict(paint=11000, trim=11000, glass=2200, wheel=1500), dict(paint=4600, trim=4200, glass=900, wheel=520), dict(paint=1700, trim=1500, glass=420, wheel=130)]


def main():
    for o in list(bpy.data.objects): bpy.data.objects.remove(o, do_unlink=True)
    tris, final = {}, []
    for lv in ([int(a[6:]) for a in ARGS if a.startswith('--lod=')] or range(3)):
        S, glass, T, P, ppl = build(lv); L = f'L{lv}'
        tri(S); S, walls = split(S, {'paint'})
        decimate(S, BUDGET[lv]['paint']); corner_normals(S, 0.0); attrs(S, paint_attr); S.name = f'{L}_paint'
        tr = [walls] + T; [tri(o) for o in tr]; tr = join(tr); decimate(tr, BUDGET[lv]['trim'] - 200); corner_normals(tr, None); attrs(tr, trim_attr)
        # passengers: the alpha of the vertex colour carries the seat, fleet.js empties some of them
        if ppl:
            for o in ppl:
                tri(o); corner_normals(o, None, 80); s = o['seat']; attrs(o, lambda slot, p, s=s: ((*MAT[slot][0], 0.05 * s), (MAT[slot][1], 0.0)))
            tr = join_attr([tr] + ppl)
        tr.name = f'{L}_trim'
        for g, most in zip(glass, [[700, 700, 500, 300], [300, 260, 200, 120], [130, 110, 80, 50]][lv]):
            tri(g); decimate(g, most); corner_normals(g, {'win': -0.012, 'head': 0.002, 'tail': 0.002}[g['tag']] if g['tag'] == 'win' else (0.002 if lv < 2 else 0.006))
            if g['tag'] == 'win': attrs(g, lamp_attr(g))
            else: lamps(g)
        gl = join_attr(glass); gl.name = f'{L}_glass'
        w = wheel(lv); tri(w); corner_normals(w, None, 30); attrs(w, trim_attr); w.name = f'{L}_wheel'
        for k, o in (('paint', S), ('trim', tr), ('glass', gl), ('wheel', w)): tris[f'{L}_{k}'] = len(o.data.polygons); final.append(o)
        print(L, {k: v for k, v in tris.items() if k.startswith(L)}, flush=True)
    for o in final:
        o.data.materials.clear(); m = bpy.data.materials.get('x_' + o.name[3:]) or bpy.data.materials.new('x_' + o.name[3:]); o.data.materials.append(m); o.data.name = o.name
        for p in o.data.polygons: p.material_index = 0
        if o.name.endswith('_trim'): o.data.validate()
    bpy.ops.object.select_all(action='DESELECT')
    for o in final: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, NAME + '.glb'), export_format='GLB', use_selection=True, export_yup=True, export_materials='NONE', export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=True,
                              export_draco_mesh_compression_enable=True, export_draco_position_quantization=14, export_draco_normal_quantization=10, export_draco_texcoord_quantization=10, export_draco_color_quantization=10)
    if any(a.startswith('--lod=') for a in ARGS): return bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, NAME + '.blend'))
    info = {'kind': 'marsh', 'length': LEN, 'width': WID, 'height': HGT, 'hubs': [[s * HUB_X, WR, z, WR] for z in (HUB_F, HUB_R) for s in (1, -1)], 'r': WR, 'plate': [2.775, 0.52, -2.785, 0.72], 'seat': [0.37, 1.72, 1.02], 'sign': True, 'tris': tris}
    json.dump({NAME: info}, open(os.path.join(OUT, NAME + '.json'), 'w'), indent=1)
    if '--preview' in ARGS: bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, NAME + '.blend'))


def join_attr(objs):
    """join that keeps colours, uvs and corner normals"""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join()
    return objs[0]


main()
