# -----------------------------------------------------------------------------
# 食材ごとの形と質感（Blender）。build() は「質感を割り当てた1つの物体」を返す。
# 寸法はゲーム内の実寸（m）。Z が上、長い物は X 方向。底面は z=0 付近（最後に自動でそろえる）。
# -----------------------------------------------------------------------------
import math
import random
from mathutils import Vector, noise
from lib import (Mat, assign, box, cylinder, deform, displace, join, lathe, move, rot, scale, smooth, sphere,
                 subsurf, tube, dup)

TAU = math.pi * 2


def nz(x, y=0.0, z=0.0):
    return noise.noise(Vector((x, y, z)))


def small_mat(name, c1, c2, rough=0.6, nscale=40, bump=0.2):
    m = Mat(name)
    m.out(m.ramp(m.noise(nscale), [(0.3, c1), (0.7, c2)]), rough, height=m.noise(nscale * 3), bump=bump, bump_dist=0.0008)
    return m.m


# =============================================================================
# 野菜
# =============================================================================
def onion():
    prof = [(0, 0.0), (0.010, 0.0015), (0.026, 0.008), (0.040, 0.02), (0.048, 0.036), (0.050, 0.05), (0.046, 0.066),
            (0.036, 0.08), (0.022, 0.091), (0.010, 0.099), (0.005, 0.106), (0.0035, 0.113), (0, 0.116)]
    ob = lathe(prof, 40, 'onion', lobes=lambda a, t: 1 + 0.025 * math.sin(a * 3 + 1) * math.sin(t * math.pi))
    subsurf(ob, 1)
    displace(ob, 0.0012, 60, seed=1)
    smooth(ob)
    m = Mat('onion_skin')
    streak = m.noise(55, detail=4, sc=(1, 1, 0.05))          # 縦すじ（上下方向に伸びた模様）
    base = m.ramp(m.noise(14, detail=6), [(0.25, '#a3622a'), (0.55, '#c9893f'), (0.85, '#e2b06a')])
    col = m.mix(base, '#5e3313', m.smooth(streak, 0.55, 0.75))
    peel = m.smooth(m.noise(3.5, detail=3, loc=(3, 1, 0)), 0.63, 0.66)  # 皮がむけて中の白い層が見える所
    col = m.mix(col, m.ramp(m.noise(40), [(0.3, '#d8c391'), (0.7, '#eee1bd')]), peel)
    col = m.mix(col, '#4e2d12', m.smooth(m.axis('z'), 0.098, 0.112))  # 乾いた首
    col = m.mix(col, '#6b4a2a', m.math('SUBTRACT', 1, m.smooth(m.axis('z'), 0.002, 0.008)))  # 根元
    rough = m.math('ADD', 0.3, m.math('MULTIPLY', streak, 0.22))  # 薄い皮のツヤ
    m.out(col, rough, height=m.math('ADD', streak, m.math('MULTIPLY', peel, -0.6)), bump=0.3, bump_dist=0.0006)
    assign(ob, m.m)
    root = small_mat('onion_root', '#c7b38c', '#e4d8bb', 0.85, 90)
    parts = [ob]
    for i in range(18):
        a = random.random() * TAU
        ln = 0.005 + random.random() * 0.008
        pts = []
        for k in range(5):
            s = k / 4
            r = 0.002 + ln * s
            pts.append((math.cos(a + s * 0.4) * r, math.sin(a + s * 0.4) * r, 0.0025 - 0.0022 * s + 0.0012 * math.sin(s * math.pi)))
        t = tube(pts, [0.0005, 0.00045, 0.0004, 0.00035, 0.0003], 5, 'root')
        assign(t, root)
        parts.append(t)
    return join(parts)


def tomato():
    r = 0.041
    ob = sphere(r, 56, 28, 'tomato')

    def f(c):
        rho = math.hypot(c.x, c.y)
        a = math.atan2(c.y, c.x)
        k = 1 + 0.03 * math.cos(5 * a) * (1 - abs(c.z) / r)
        z = c.z * 0.8
        if c.z > 0:
            z -= 0.007 * math.exp(-(rho / 0.011) ** 2)
        return Vector((c.x * k, c.y * k, z))
    deform(ob, f)
    displace(ob, 0.0003, 50, seed=4)
    smooth(ob)
    m = Mat('tomato')
    col = m.ramp(m.noise(5, detail=4), [(0.3, '#a80f08'), (0.7, '#cf2412')])
    col = m.mix(col, '#d8521c', m.math('MULTIPLY', m.smooth(m.axis('z'), 0.015, 0.03), 0.55))  # 肩は少し橙
    dots = m.math('SUBTRACT', 1, m.smooth(m.voronoi(500), 0.03, 0.09))
    col = m.mix(col, '#e98a6a', m.math('MULTIPLY', dots, 0.6))
    rough = m.math('ADD', 0.14, m.math('MULTIPLY', m.noise(20), 0.12))
    m.out(col, rough, height=m.noise(90, detail=3), bump=0.06, bump_dist=0.0005)
    assign(ob, m.m)
    green = small_mat('calyx', '#355e1c', '#5a8a2e', 0.6, 60, 0.4)
    parts = [ob]
    top = r * 0.8 - 0.007
    for i in range(5):
        s = sphere(0.5, 14, 7, 'sepal')
        scale(s, 0.017, 0.0048, 0.0016)
        move(s, 0.0105, 0, 0)
        deform(s, lambda c: Vector((c.x, c.y, c.z + 2.5 * (c.x - 0.004) ** 2 * (1 if c.x > 0.004 else 0) - 8 * c.x ** 2 * 0.0)))
        rot(s, 'Z', i * TAU / 5 + 0.3)
        move(s, 0, 0, top + 0.0015)
        smooth(s)
        assign(s, green)
        parts.append(s)
    st = cylinder(0.0022, 0.0018, 0.012, 10, 'stem')
    move(st, 0, 0, top + 0.007)
    rot(st, 'X', 0.15)
    smooth(st)
    assign(st, green)
    parts.append(st)
    return join(parts)


def carrot():
    prof = [(0, 0), (0.0025, 0.002), (0.006, 0.01), (0.010, 0.03), (0.014, 0.06), (0.017, 0.09), (0.019, 0.12),
            (0.021, 0.15), (0.0215, 0.163), (0.019, 0.171), (0.012, 0.175), (0.006, 0.1765), (0, 0.177)]
    ob = lathe(prof, 28, 'carrot')
    subsurf(ob, 1)

    def groove(c):
        g = nz(0, 0, c.z * 260)
        k = 1 - 0.045 * max(0.0, (g - 0.35) / 0.65)
        bend = 0.004 * math.sin(c.z / 0.177 * math.pi)
        return Vector((c.x * k + bend, c.y * k, c.z))
    deform(ob, groove)
    displace(ob, 0.0005, 90, seed=5)
    rot(ob, 'Y', math.pi / 2)
    smooth(ob)
    m = Mat('carrot')
    col = m.ramp(m.noise(10), [(0.3, '#cf560b'), (0.7, '#ec7a20')])
    n = m.noise(160, detail=2, sc=(1, 0.05, 0.05))
    col = m.mix(col, '#f6a560', m.smooth(n, 0.62, 0.7))
    col = m.mix(col, '#9c4108', m.math('SUBTRACT', 1, m.smooth(n, 0.28, 0.36)))
    col = m.mix(col, '#7c6a1e', m.smooth(m.axis('x'), 0.168, 0.178))
    m.out(col, m.math('ADD', 0.45, m.math('MULTIPLY', n, 0.2)), height=n, bump=0.35, bump_dist=0.0008)
    assign(ob, m.m)
    green = small_mat('carrot_stem', '#41681f', '#5d8a2c', 0.6, 60)
    parts = [ob]
    for i in range(6):
        a = i * TAU / 6
        st = tube([(0.172, 0, 0), (0.18, math.cos(a) * 0.003, math.sin(a) * 0.003), (0.188, math.cos(a) * 0.006, math.sin(a) * 0.006)],
                  [0.0016, 0.0014, 0.0012], 6, 'stem')
        assign(st, green)
        parts.append(st)
    return join(parts)


# =============================================================================
# 肉
# =============================================================================
def chicken():
    ob = steak_shape('chicken', 0.08, 0.06, 0.026, 3, 0.16)
    displace(ob, 0.003, 12, seed=9, octaves=2)   # 身のひだ・盛り上がり
    smooth(ob)
    m = Mat('chicken')
    up = m.normal('z')
    flesh = m.ramp(m.noise(16, distortion=1.0), [(0.3, '#d68a80'), (0.6, '#e5a398'), (0.85, '#f0bdb2')])
    fib = m.noise(150, detail=3, sc=(1, 0.12, 1))
    flesh = m.mix(flesh, '#f3c9bd', m.math('MULTIPLY', m.smooth(fib, 0.6, 0.72), 0.6))
    fat = m.smooth(m.noise(6, detail=4, loc=(2, 1, 0)), 0.62, 0.7)   # 白っぽい脂のかたまり
    flesh = m.mix(flesh, '#f2e6cf', m.math('MULTIPLY', fat, 0.85))
    # 縁と裏側は皮（黄色みのある白）
    skin_mask = m.smooth(m.math('ADD', up, m.math('MULTIPLY', m.noise(8), 0.5)), 0.55, 0.25)
    skin = m.ramp(m.noise(20), [(0.3, '#e7cfa6'), (0.7, '#f1dfbd')])
    col = m.mix(flesh, skin, skin_mask)
    m.out(col, m.math('ADD', 0.24, m.math('MULTIPLY', skin_mask, 0.12)), height=m.math('ADD', fib, m.math('MULTIPLY', fat, 0.4)), bump=0.18, bump_dist=0.0006)
    assign(ob, m.m)
    return ob


def potato():
    ob = sphere(0.045, 44, 22, 'potato')
    scale(ob, 1.35, 1.0, 0.78)
    displace(ob, 0.005, 22, seed=6, octaves=2)
    displace(ob, 0.0012, 70, seed=7)
    # 芽（くぼみ）
    me = ob.data
    eyes = [me.vertices[random.randrange(len(me.vertices))].co.copy() for _ in range(7)]
    for v in me.vertices:
        for e in eyes:
            d = (v.co - e).length
            if d < 0.006:
                v.co -= v.normal * 0.0018 * (1 - d / 0.006) ** 2
    me.update()
    smooth(ob)
    m = Mat('potato')
    col = m.ramp(m.noise(9, detail=6), [(0.3, '#8a6334'), (0.55, '#a8814f'), (0.8, '#c09a64')])
    spots = m.math('SUBTRACT', 1, m.smooth(m.voronoi(260, rand=1), 0.05, 0.14))
    col = m.mix(col, '#5a3e1f', m.math('MULTIPLY', spots, 0.7))
    dirt = m.smooth(m.noise(5, loc=(1, 2, 0)), 0.58, 0.72)
    col = m.mix(col, '#6e5233', m.math('MULTIPLY', dirt, 0.6))
    skin = m.noise(320, detail=3)
    m.out(col, m.math('ADD', 0.72, m.math('MULTIPLY', skin, 0.2)), height=m.math('ADD', skin, m.math('MULTIPLY', spots, -0.5)), bump=0.35, bump_dist=0.0006)
    return assign(ob, m.m)


def cabbage():
    import bmesh
    from lib import obj_from_bm
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=48, v_segments=24, radius=0.1)
    # 外側の葉の凸凹（葉脈のふくらみ）
    for v in bm.verts:
        n = v.co.normalized()
        bump = 0.004 * nz(v.co.x * 25, v.co.y * 25, v.co.z * 25) + 0.0025 * abs(math.sin(math.atan2(v.co.y, v.co.z) * 9))
        v.co += n * bump
    # 1/4 にする（x<0, y<0 を切り落とし、切り口をふさぐ）
    for no in ((-1, 0, 0), (0, -1, 0)):
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        res = bmesh.ops.bisect_plane(bm, geom=geom, plane_co=(0, 0, 0), plane_no=no, clear_outer=True)
        edges = [e for e in res['geom_cut'] if isinstance(e, bmesh.types.BMEdge)]
        bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    ob = obj_from_bm('cabbage', bm)
    smooth(ob, sharp_angle=50)
    leaf = Mat('cabbage_leaf')
    col = leaf.ramp(leaf.noise(6), [(0.3, '#7ea64a'), (0.7, '#9fc266')])
    # 葉脈：芯（いまは -Y 方向の軸）から放射状に伸びる白い筋。太い主脈と細い支脈
    main = leaf.noise(30, detail=1, sc=(1, 0.03, 1))
    sub = leaf.noise(80, detail=1, sc=(1, 0.08, 1))
    veins = leaf.math('MAXIMUM', leaf.band(main, 0.494, 0.506, 0.006), leaf.math('MULTIPLY', leaf.band(sub, 0.497, 0.503, 0.004), 0.6))
    col = leaf.mix(col, '#d6e6ae', leaf.math('MULTIPLY', veins, 0.85))
    col = leaf.mix(col, '#c4d98e', leaf.math('MULTIPLY', leaf.smooth(leaf.noise(4, loc=(2, 0, 1)), 0.55, 0.75), 0.5))
    leaf.out(col, 0.4, height=leaf.math('ADD', veins, leaf.math('MULTIPLY', leaf.noise(40), 0.3)), bump=0.35, bump_dist=0.0015)
    cut = Mat('cabbage_cut')
    r = cut.math('LENGTH' if False else 'SQRT', cut.math('ADD', cut.math('POWER', cut.axis('x'), 2), cut.math('ADD', cut.math('POWER', cut.axis('y'), 2), cut.math('POWER', cut.axis('z'), 2))))
    wob = cut.math('MULTIPLY', cut.noise(30), 0.004)
    rings = cut.math('SINE', cut.math('MULTIPLY', cut.math('ADD', r, wob), 900))
    col2 = cut.mix('#eef2cf', '#b9cf84', cut.smooth(rings, 0.55, 0.95))
    col2 = cut.mix(col2, '#f6f3dc', cut.math('SUBTRACT', 1, cut.smooth(r, 0.015, 0.03)))  # 芯
    col2 = cut.mix(col2, '#9fbf62', cut.smooth(r, 0.085, 0.099))  # 外側の葉の断面は緑
    cut.out(col2, 0.5, height=rings, bump=0.15, bump_dist=0.001)
    ob.data.materials.append(leaf.m)
    ob.data.materials.append(cut.m)
    for p in ob.data.polygons:
        n = p.normal
        p.material_index = 1 if (n.x < -0.95 or n.y < -0.95) else 0
    rot(ob, 'X', math.pi / 2)  # y=0 の切り口を下にする
    return ob


def greenpepper():
    parts = []
    m = Mat('greenpepper')
    col = m.ramp(m.noise(8), [(0.3, '#1b5212'), (0.7, '#2f7a20')])
    col = m.mix(col, '#4f9a30', m.math('MULTIPLY', m.smooth(m.noise(3), 0.55, 0.75), 0.6))
    m.out(col, m.math('ADD', 0.12, m.math('MULTIPLY', m.noise(15), 0.1)), height=m.noise(60, detail=2), bump=0.08, bump_dist=0.0006)
    stem = small_mat('pepper_stem', '#56692c', '#7c8a44', 0.6, 80)
    for i in range(2):
        prof = [(0, 0), (0.012, 0.002), (0.024, 0.01), (0.031, 0.03), (0.031, 0.05), (0.028, 0.066), (0.02, 0.076), (0.012, 0.079), (0.006, 0.077), (0, 0.076)]
        b = lathe(prof, 36, 'pepper', lobes=lambda a, t: 1 + 0.11 * math.cos(a * 4) * math.sin(min(1, t * 1.3) * math.pi * 0.9))
        subsurf(b, 1)
        displace(b, 0.0007, 30, seed=10 + i)
        rot(b, 'Y', -math.pi / 2)
        st = cylinder(0.0042, 0.0032, 0.016, 10, 'stem')
        rot(st, 'Y', math.pi / 2)
        move(st, -0.083, 0, 0)
        smooth(b)
        smooth(st)
        assign(b, m.m)
        assign(st, stem)
        pp = join([b, st])
        rot(pp, 'Z', 0.5 * i)
        move(pp, 0.04, i * 0.068 - 0.034, 0.032)
        parts.append(pp)
    return join(parts)


def mushroom():
    cap = Mat('shiitake_cap')
    up = cap.normal('z')
    top = cap.ramp(cap.noise(12), [(0.3, '#4a2a14'), (0.7, '#6e4226')])
    # 細かい白っぽい鱗片（縁ほど多い）。網目にならないよう、細く・まばらに
    fibers = cap.noise(260, detail=4, sc=(1, 1, 0.2), distortion=0.8)
    flecks = cap.math('MULTIPLY', cap.smooth(fibers, 0.58, 0.68), cap.smooth(cap.noise(9, loc=(5, 0, 0)), 0.35, 0.6))
    top = cap.mix(top, '#b8996f', cap.math('MULTIPLY', flecks, 0.9))
    # 縁は明るく、中心は濃い
    top = cap.mix(top, '#3a2010', cap.math('MULTIPLY', cap.smooth(up, 0.85, 0.98), 0.5))   # 中心は濃い
    top = cap.mix(top, '#9a7350', cap.math('MULTIPLY', cap.smooth(up, 0.6, 0.25), 0.55))   # 縁は明るい
    cracks = cap.math('SUBTRACT', 1, cap.smooth(cap.voronoi(220, feature='DISTANCE_TO_EDGE'), 0.0, 0.015))
    cracks = cap.math('MULTIPLY', cracks, cap.smooth(cap.noise(6, loc=(1, 3, 0)), 0.55, 0.7))
    top = cap.mix(top, '#bfa27e', cap.math('MULTIPLY', cracks, 0.6))
    gill = cap.ramp(cap.noise(200, sc=(1, 1, 0.1)), [(0.3, '#d8c7a6'), (0.7, '#efe3c9')])
    col = cap.mix(gill, top, cap.smooth(up, -0.1, 0.25))
    cap.out(col, 0.62, height=cap.math('ADD', fibers, cracks), bump=0.25, bump_dist=0.0006)
    stem = small_mat('shiitake_stem', '#d9c7a6', '#efe2c6', 0.75, 120)
    parts = []
    for i in range(4):
        prof = [(0, 0.0205), (0.007, 0.0207), (0.016, 0.0205), (0.024, 0.0195), (0.0285, 0.022), (0.029, 0.027),
                (0.026, 0.033), (0.018, 0.038), (0.008, 0.0405), (0, 0.041)]
        c = lathe(prof, 32, 'cap', lobes=lambda a, t, i=i: 1 + 0.05 * math.sin(a * 2 + i) * t)
        displace(c, 0.0016, 30, seed=20 + i)
        displace(c, 0.0005, 120, seed=24 + i)
        s = cylinder(0.0075, 0.0085, 0.022, 14, 'stem')
        move(s, 0, 0, 0.011)
        smooth(c)
        smooth(s)
        assign(c, cap.m)
        assign(s, stem)
        mm = join([c, s])
        rot(mm, 'Z', i * 1.3)
        move(mm, (i % 2) * 0.062 - 0.031, (i // 2) * 0.062 - 0.031, 0)
        parts.append(mm)
    return join(parts)


def garlic():
    prof = [(0, 0), (0.012, 0.001), (0.026, 0.008), (0.032, 0.02), (0.031, 0.034), (0.024, 0.047), (0.013, 0.057), (0.005, 0.064), (0.002, 0.07), (0, 0.072)]
    ob = lathe(prof, 40, 'garlic', lobes=lambda a, t: 1 + 0.09 * abs(math.cos(a * 4)) * math.sin(t * math.pi))
    subsurf(ob, 1)
    displace(ob, 0.0006, 50, seed=30)
    smooth(ob)
    m = Mat('garlic')
    streak = m.noise(70, detail=3, sc=(1, 1, 0.05))
    col = m.ramp(m.noise(10), [(0.3, '#d6ccbb'), (0.7, '#e6dfd2')])
    col = m.mix(col, '#a77c92', m.math('MULTIPLY', m.smooth(streak, 0.62, 0.78), 0.7))
    col = m.mix(col, '#8c6a45', m.math('SUBTRACT', 1, m.smooth(m.axis('z'), 0.002, 0.007)))
    m.out(col, 0.55, height=streak, bump=0.25, bump_dist=0.0005)
    assign(ob, m.m)
    root = small_mat('garlic_root', '#b9a37c', '#d8c8a6', 0.85, 90)
    parts = [ob]
    for i in range(14):
        a = random.random() * TAU
        ln = 0.003 + random.random() * 0.004
        pts = [(math.cos(a) * (0.002 + ln * k / 3), math.sin(a) * (0.002 + ln * k / 3), 0.0015 - 0.0012 * k / 3) for k in range(4)]
        t = tube(pts, [0.0004] * 4, 4, 'root')
        assign(t, root)
        parts.append(t)
    return join(parts)


def negi():
    n = 40
    pts, radii = [], []
    for i in range(n + 1):
        s = i / n
        x = -0.21 + 0.46 * s
        pts.append((x, 0.0015 * math.sin(s * 5), 0))
        radii.append(0.0118 - 0.003 * max(0.0, s - 0.55) / 0.45)
    ob = tube(pts, radii, 18, 'negi')
    displace(ob, 0.0002, 120, seed=40, axis_scale=(0.1, 1, 1))
    smooth(ob)
    move(ob, 0, 0, 0.012)
    m = Mat('negi')
    x = m.axis('x')
    lines = m.noise(160, detail=2, sc=(0.03, 1, 1))
    white = m.ramp(lines, [(0.3, '#d2d0bc'), (0.7, '#e4e2d2')])
    green = m.ramp(lines, [(0.3, '#2f6b22'), (0.7, '#4d8a34')])
    col = m.mix(white, '#c9d6a0', m.smooth(x, -0.02, 0.04))
    col = m.mix(col, green, m.smooth(x, 0.03, 0.1))
    col = m.mix(col, '#8a7a5a', m.math('SUBTRACT', 1, m.smooth(x, -0.209, -0.205)))  # 根元の切り口
    m.out(col, 0.38, height=lines, bump=0.12, bump_dist=0.0005)
    assign(ob, m.m)
    root = small_mat('negi_root', '#d6c9a6', '#ebe2c8', 0.8, 90)
    parts = [ob]
    for i in range(16):
        a = random.random() * TAU
        ln = 0.008 + random.random() * 0.01
        pts = [(-0.21 - ln * k / 3, math.cos(a) * 0.006 * (1 + k * 0.6), 0.012 + math.sin(a) * 0.006 * (1 + k * 0.6) - 0.002 * k) for k in range(4)]
        t = tube(pts, [0.0005, 0.00045, 0.0004, 0.0003], 4, 'root')
        assign(t, root)
        parts.append(t)
    return join(parts)


# =============================================================================
# その他
# =============================================================================
def egg():
    prof = [(0, 0), (0.011, 0.0012), (0.018, 0.006), (0.0215, 0.016), (0.022, 0.026), (0.0205, 0.036), (0.016, 0.046),
            (0.009, 0.053), (0, 0.0555)]
    ob = lathe(prof, 36, 'egg')
    subsurf(ob, 1)
    rot(ob, 'Y', math.pi / 2)
    smooth(ob)
    m = Mat('egg')
    col = m.ramp(m.noise(6), [(0.3, '#c99a6c'), (0.7, '#dbb28a')])
    spk = m.math('SUBTRACT', 1, m.smooth(m.voronoi(420), 0.03, 0.1))
    col = m.mix(col, '#a8784e', m.math('MULTIPLY', spk, 0.5))
    pores = m.noise(500, detail=2)
    m.out(col, m.math('ADD', 0.45, m.math('MULTIPLY', pores, 0.15)), height=pores, bump=0.12, bump_dist=0.0003)
    return assign(ob, m.m)


def cheese():
    import bmesh
    from lib import obj_from_bm
    bm = bmesh.new()
    pts = [(0.0, 0.0)] + [(0.127 * math.cos(a), 0.127 * math.sin(a)) for a in [(-0.32 + 0.64 * k / 10) for k in range(11)]]
    verts = [bm.verts.new((x, y, 0)) for x, y in pts]
    f = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    top = [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0, 0.055), verts=top)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.0015, segments=2, affect='EDGES')
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    ob = obj_from_bm('cheese', bm)
    move(ob, -0.06, 0, 0)
    smooth(ob, sharp_angle=35)
    paste = Mat('cheese')
    col = paste.ramp(paste.noise(12), [(0.3, '#e9b93e'), (0.7, '#f3cb57')])
    holes = paste.math('SUBTRACT', 1, paste.smooth(paste.voronoi(45, rand=0.9), 0.06, 0.1))
    col = paste.mix(col, '#c89526', paste.math('MULTIPLY', holes, 0.8))
    radial = paste.math('SQRT', paste.math('ADD', paste.math('POWER', paste.axis('x', loc=(0.06, 0, 0)), 2), paste.math('POWER', paste.axis('y'), 2)))
    col = paste.mix(col, '#d39a24', paste.smooth(radial, 0.12, 0.126))  # 外側の皮
    paste.out(col, 0.5, height=paste.math('MULTIPLY', holes, -1), bump=0.6, bump_dist=0.002)
    return assign(ob, paste.m)


def butter():
    ob = box(0.12, 0.065, 0.04, cuts=4, bevel=0.003, name='butter')
    move(ob, 0, 0, 0.02)
    displace(ob, 0.0003, 60, seed=50)
    smooth(ob, sharp_angle=40)
    m = Mat('butter')
    col = m.ramp(m.noise(10), [(0.3, '#dcc077'), (0.7, '#e8d18f')])
    marks = m.noise(90, detail=2, sc=(1, 0.08, 1))
    m.out(col, m.math('ADD', 0.3, m.math('MULTIPLY', marks, 0.2)), height=marks, bump=0.15, bump_dist=0.001)
    return assign(ob, m.m)


def bread():
    ob = box(0.2, 0.11, 0.09, cuts=6, bevel=0.012, name='bread')
    move(ob, 0, 0, 0.045)

    def dome(c):
        if c.z > 0.07:
            k = (1 - (c.y / 0.06) ** 2)
            c.z += 0.028 * max(0.0, k) * (c.z - 0.07) / 0.02
            c.y *= 1.06
        return c
    deform(ob, dome)
    displace(ob, 0.0015, 25, seed=60)
    smooth(ob, sharp_angle=45)
    m = Mat('bread')
    zz = m.axis('z')
    crust = m.ramp(m.noise(8), [(0.3, '#9c5a22'), (0.7, '#b8722e')])
    crust = m.mix(crust, '#d29a55', m.math('MULTIPLY', m.math('SUBTRACT', 1, m.smooth(zz, 0.03, 0.09)), 0.8))  # 側面は明るい
    crumb = m.ramp(m.voronoi(260, rand=1), [(0.2, '#d9c7a2'), (0.5, '#f1e6cc')])
    face = m.smooth(m.normal('x'), 0.8, 0.95)
    col = m.mix(crust, crumb, face)
    pores = m.voronoi(260)
    h = m.mix(m.noise(40), pores, face)
    m.out(col, 0.7, height=h, bump=0.3, bump_dist=0.001)
    return assign(ob, m.m)


def pasta():
    parts = []
    m = Mat('pasta')
    m.out(m.ramp(m.noise(30), [(0.3, '#ddb766'), (0.7, '#ecd08a')]), 0.4)
    for i in range(55):
        a = random.random() * TAU
        rr = math.sqrt(random.random()) * 0.0085
        c = cylinder(0.0009, 0.0009, 0.25, 5, 'p')
        rot(c, 'Y', math.pi / 2 + (random.random() - 0.5) * 0.03)
        move(c, (random.random() - 0.5) * 0.01, math.cos(a) * rr, 0.0095 + math.sin(a) * rr)
        assign(c, m.m)
        parts.append(c)
    band = Mat('pasta_band')
    band.out('#1f4f9e', 0.5)
    import bmesh
    from lib import obj_from_bm
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, segments=20, radius1=0.0102, radius2=0.0102, depth=0.03)
    t = obj_from_bm('band', bm)
    rot(t, 'Y', math.pi / 2)
    move(t, 0, 0, 0.0095)
    assign(t, band.m)
    parts.append(t)
    return join(parts)


# =============================================================================
# 肉
# =============================================================================
def slab(name, sx, sy, sz, seed, edge=0.12):
    ob = box(sx, sy, sz, cuts=6, bevel=min(sz * 0.35, 0.006), name=name)

    def f(c):
        k = 1 + edge * nz(c.x * 14, c.y * 14, seed)
        return Vector((c.x * k, c.y * (1 + edge * nz(c.x * 11, c.y * 11, seed + 5)), c.z))
    deform(ob, f)
    displace(ob, sz * 0.06, 40, seed=seed)
    move(ob, 0, 0, sz / 2)
    return smooth(ob, sharp_angle=60)


def marbled(name, c1, c2, fat, amount=0.6, rough=0.4):
    m = Mat(name)
    col = m.ramp(m.noise(14), [(0.3, c1), (0.7, c2)])
    marb = m.noise(28, detail=8, distortion=2.5)
    col = m.mix(col, fat, m.math('MULTIPLY', m.band(marb, 0.52, 0.56, 0.02), amount))
    col = m.mix(col, fat, m.math('MULTIPLY', m.band(m.noise(60, detail=6, distortion=3), 0.5, 0.52, 0.015), amount * 0.8))
    m.out(col, m.math('ADD', rough, m.math('MULTIPLY', m.noise(30), 0.12)), height=m.noise(120, detail=3), bump=0.15, bump_dist=0.0006)
    return m.m


def fat_mat(name, c='#f1e2cf'):
    m = Mat(name)
    m.out(m.ramp(m.noise(20), [(0.3, c), (0.7, '#efe3d2')]), 0.45, height=m.noise(70), bump=0.2, bump_dist=0.0006)
    return m.m


def steak_shape(name, rx, ry, th, seed, lobes=0.08):
    """ステーキ・切り身の形：輪郭は不規則な楕円、上下は平らで縁は丸い"""
    ob = sphere(1, 72, 36, name)

    def f(c):
        a = math.atan2(c.y, c.x)
        k = 1 + lobes * nz(math.cos(a) * 1.6, math.sin(a) * 1.6, seed) + 0.04 * math.sin(a * 3 + seed)
        z = max(-th / 2, min(th / 2, c.z * th * 0.9))
        return Vector((c.x * rx * k, c.y * ry * k, z))
    deform(ob, f)
    displace(ob, th * 0.05, 30, seed=seed)
    displace(ob, th * 0.015, 120, seed=seed + 1)
    move(ob, 0, 0, th / 2)
    return smooth(ob)


def meat_mat(name, reds, fat, marb=0.7, fat_side=-0.045, rough=0.33, cap='#efe0c6'):
    """赤身＋霜降り＋片側の脂身（物体座標の y がマイナスの縁）をひとつの質感で"""
    m = Mat(name)
    col = m.ramp(m.noise(10, detail=6), [(0.3, reds[0]), (0.7, reds[1])])
    marb1 = m.noise(34, detail=8, distortion=2.2)
    marb2 = m.noise(80, detail=6, distortion=3)
    col = m.mix(col, fat, m.math('MULTIPLY', m.band(marb1, 0.5, 0.53, 0.012), marb))
    col = m.mix(col, fat, m.math('MULTIPLY', m.band(marb2, 0.5, 0.515, 0.008), marb * 0.7))
    # 脂身：y がこれより小さい縁（境目は不規則）
    edge = m.math('ADD', m.axis('y'), m.math('MULTIPLY', m.noise(18), 0.012))
    capm = m.math('SUBTRACT', 1, m.smooth(edge, fat_side - 0.004, fat_side + 0.004))
    col = m.mix(col, m.ramp(m.noise(30), [(0.3, cap), (0.7, '#f6ecd8')]), capm)
    r = m.math('ADD', rough, m.math('MULTIPLY', m.noise(25), 0.12))
    m.out(col, r, height=m.math('ADD', m.noise(140, detail=3), m.math('MULTIPLY', capm, 0.3)), bump=0.12, bump_dist=0.0006)
    return m.m


def beef():
    ob = steak_shape('beef', 0.085, 0.058, 0.03, 70)
    return assign(ob, meat_mat('beef', ('#8a1619', '#ab2328'), '#f2e2d2', 0.8, -0.042))


def pork():
    parts = []
    mat = meat_mat('pork', ('#d27c72', '#e39a8e'), '#f5ebe0', 0.25, -0.03, 0.32, '#f4ece0')
    for i in range(2):
        a = steak_shape('pork', 0.075, 0.042, 0.012, 80 + i, 0.05)
        assign(a, mat)
        rot(a, 'Z', i * 0.25)
        move(a, i * 0.016, i * 0.012, i * 0.0118)
        parts.append(a)
    return join(parts)

def bacon():
    parts = []
    m = Mat('bacon')
    y = m.axis('y')
    wav = m.math('SINE', m.math('MULTIPLY', m.math('ADD', y, m.math('MULTIPLY', m.noise(18), 0.004)), 2 * math.pi * 6 / 0.032))
    col = m.mix('#b2463b', '#f1d8c5', m.smooth(wav, 0.1, 0.5))
    col = m.mix(col, '#8f2f26', m.math('MULTIPLY', m.smooth(m.noise(25), 0.6, 0.75), 0.6))
    m.out(col, 0.42, height=wav, bump=0.1, bump_dist=0.0005)
    for i in range(4):
        b = box(0.2, 0.032, 0.003, cuts=0, name='bacon')
        import bmesh  # 波打たせるため細かく分割
        from lib import obj_from_bm
        bm = bmesh.new()
        bm.from_mesh(b.data)
        bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if abs(e.verts[0].co.x - e.verts[1].co.x) > 0.01], cuts=24)
        bm.to_mesh(b.data)
        bm.free()
        deform(b, lambda c, i=i: Vector((c.x, c.y, c.z + math.sin(c.x * 60 + i) * 0.003 + 0.0015 * nz(c.x * 30, i))))
        smooth(b)
        move(b, 0, (i - 1.5) * 0.028, 0.004 + i * 0.0035)
        rot(b, 'Z', (i - 1.5) * 0.05)
        assign(b, m.m)
        parts.append(b)
    return join(parts)


def sausage():
    parts = []
    m = Mat('sausage')
    col = m.ramp(m.noise(9), [(0.3, '#8f3f22'), (0.7, '#b4603a')])
    wr = m.noise(150, detail=3, sc=(0.3, 1, 1))
    col = m.mix(col, '#c98258', m.math('MULTIPLY', m.smooth(wr, 0.6, 0.7), 0.5))
    m.out(col, m.math('ADD', 0.22, m.math('MULTIPLY', wr, 0.15)), height=wr, bump=0.15, bump_dist=0.0005)
    for i in range(4):
        n = 24
        pts, radii = [], []
        for k in range(n + 1):
            s = k / n
            pts.append((-0.05 + 0.1 * s, 0.006 * math.sin(s * math.pi), 0))
            e = min(s, 1 - s)
            radii.append(0.0122 * (math.sqrt(max(0.0, 1 - (1 - min(1, e / 0.12)) ** 2)) * 0.9 + 0.1))
        t = tube(pts, radii, 16, 'sausage')
        smooth(t)
        rot(t, 'Z', (i - 1.5) * 0.08)
        move(t, (i % 2) * 0.006, (i - 1.5) * 0.026, 0.012)
        assign(t, m.m)
        parts.append(t)
    return join(parts)


# =============================================================================
# 魚介
# =============================================================================
def salmon():
    import bmesh
    from lib import obj_from_bm
    bm = bmesh.new()
    outline = [(-0.065, 0), (0.065, 0), (0.058, 0.018), (0.045, 0.031), (0.02, 0.038), (-0.01, 0.038), (-0.04, 0.034), (-0.06, 0.026)]
    verts = [bm.verts.new((x, 0, z)) for x, z in outline]
    f = bm.faces.new(verts)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    vv = [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(0, 0.072, 0), verts=vv)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bmesh.ops.bevel(bm, geom=bm.edges[:], offset=0.003, segments=2, affect='EDGES')
    bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
    ob = obj_from_bm('salmon', bm)
    subsurf(ob, 1)
    move(ob, 0, -0.036, 0)
    displace(ob, 0.0008, 30, seed=90)
    smooth(ob, sharp_angle=50)
    m = Mat('salmon')
    t = m.math('ADD', m.math('MULTIPLY', m.axis('x'), 0.8), m.math('MULTIPLY', m.axis('z'), 0.6))
    lines = m.math('SINE', m.math('MULTIPLY', m.math('ADD', t, m.math('MULTIPLY', m.noise(20), 0.006)), 2 * math.pi / 0.011))
    col = m.ramp(m.noise(10), [(0.3, '#e9693c'), (0.7, '#f58450')])
    col = m.mix(col, '#fde3d3', m.smooth(lines, 0.82, 0.97))
    skin = m.smooth(m.math('MULTIPLY', m.normal('z'), -1), 0.5, 0.8)
    col = m.mix(col, m.ramp(m.noise(80), [(0.3, '#7f878e'), (0.7, '#b9c0c6')]), skin)
    m.out(col, m.math('ADD', 0.3, m.math('MULTIPLY', skin, -0.1)), height=lines, bump=0.08, bump_dist=0.0005)
    return assign(ob, m.m)


def tuna():
    ob = box(0.16, 0.06, 0.035, cuts=5, bevel=0.004, name='tuna')
    move(ob, 0, 0, 0.0175)
    displace(ob, 0.0006, 30, seed=95)
    smooth(ob, sharp_angle=50)
    m = Mat('tuna')
    col = m.ramp(m.noise(12), [(0.3, '#7e0f1d'), (0.7, '#a51b2b')])
    lines = m.math('SINE', m.math('MULTIPLY', m.math('ADD', m.axis('x'), m.math('MULTIPLY', m.noise(15), 0.01)), 2 * math.pi / 0.018))
    col = m.mix(col, '#c44a55', m.math('MULTIPLY', m.smooth(lines, 0.9, 0.99), 0.6))
    m.out(col, m.math('ADD', 0.22, m.math('MULTIPLY', m.noise(25), 0.1)), height=lines, bump=0.05, bump_dist=0.0005)
    return assign(ob, m.m)


def shrimp():
    m = Mat('shrimp')
    col = m.ramp(m.noise(15), [(0.3, '#b98e80'), (0.7, '#d7ad9c')])
    col = m.mix(col, '#e9d3c6', m.math('MULTIPLY', m.smooth(m.noise(40), 0.6, 0.7), 0.5))
    m.out(col, 0.28, height=m.noise(80), bump=0.1, bump_dist=0.0005)
    tail = small_mat('shrimp_tail', '#9c3b2a', '#c8644a', 0.35, 60)
    parts = []
    for i in range(5):
        n = 26
        pts, radii = [], []
        for k in range(n + 1):
            s = k / n
            a = math.pi * 0.15 + s * math.pi * 1.2
            pts.append((math.cos(a) * 0.026, math.sin(a) * 0.026, 0))
            seg = 0.0012 * math.sin(s * 6 * math.pi) ** 2
            radii.append(0.0105 * (1 - 0.6 * s) + seg + 0.001)
        b = tube(pts, radii, 12, 'shrimp')
        smooth(b)
        assign(b, m.m)
        e = pts[-1]
        fans = []
        for side in (-1, 1):
            f = sphere(0.5, 10, 5, 'tail')
            scale(f, 0.011, 0.007, 0.0012)
            rot(f, 'Z', math.atan2(e[1], e[0]) + math.pi / 2 + side * 0.35)
            move(f, e[0] * 1.15, e[1] * 1.15, 0)
            smooth(f)
            assign(f, tail)
            fans.append(f)
        s = join([b] + fans)
        rot(s, 'Z', i * 1.1)
        move(s, (i % 3) * 0.05 - 0.05, (i // 3) * 0.05 - 0.02, 0.0105)
        parts.append(s)
    return join(parts)


def squid():
    m = Mat('squid')
    col = m.ramp(m.noise(10), [(0.3, '#dbcbc0'), (0.7, '#e8ddd4')])
    dots = m.math('SUBTRACT', 1, m.smooth(m.voronoi(160, rand=1), 0.05, 0.18))
    top = m.smooth(m.normal('z'), -0.2, 0.6)
    col = m.mix(col, '#7a3a4e', m.math('MULTIPLY', dots, m.math('MULTIPLY', top, 0.85)))
    m.out(col, 0.45, height=dots, bump=0.05, bump_dist=0.0005)
    prof = [(0, 0), (0.016, 0.004), (0.025, 0.02), (0.029, 0.06), (0.026, 0.11), (0.016, 0.15), (0.006, 0.175), (0, 0.18)]
    body = lathe(prof, 24, 'mantle')
    subsurf(body, 1)
    rot(body, 'Y', math.pi / 2)
    scale(body, 1, 1, 0.85)
    move(body, -0.02, 0, 0.026)
    smooth(body)
    assign(body, m.m)
    fin = sphere(0.5, 16, 8, 'fin')
    scale(fin, 0.045, 0.075, 0.003)
    move(fin, 0.13, 0, 0.026)
    smooth(fin)
    assign(fin, m.m)
    parts = [body, fin]
    for i in range(10):
        zz = (i - 4.5) * 0.006
        ln = 0.16 if i in (3, 6) else 0.1
        pts = [(-0.02 - ln * k / 8, zz * (1 + k * 0.25) + 0.004 * math.sin(k + i), 0.02 - 0.012 * min(1, k / 3) + 0.002 * math.sin(k * 1.3 + i)) for k in range(9)]
        rads = [0.0045 * (1 - k / 9 * 0.8) for k in range(9)]
        t = tube(pts, rads, 7, 'arm')
        smooth(t)
        assign(t, m.m)
        parts.append(t)
    return join(parts)


def octopus():
    m = Mat('octopus')
    col = m.ramp(m.noise(12), [(0.3, '#8a2430'), (0.7, '#b13a46')])
    col = m.mix(col, '#c95a62', m.math('MULTIPLY', m.smooth(m.noise(40), 0.6, 0.7), 0.5))
    under = m.smooth(m.math('MULTIPLY', m.normal('z'), -1), -0.1, 0.4)
    col = m.mix(col, '#ecd5cb', under)
    m.out(col, 0.35, height=m.noise(90), bump=0.15, bump_dist=0.0006)
    suck = small_mat('sucker', '#ead2c6', '#f6e6dd', 0.4, 80)
    n = 60
    pts, radii = [], []
    for k in range(n + 1):
        s = k / n
        a = s * math.pi * 2.6
        r = 0.075 * (1 - s * 0.8)
        pts.append((math.cos(a) * r, math.sin(a) * r, 0))
        radii.append(0.02 * (1 - s * 0.82))
    leg = tube(pts, radii, 14, 'leg')
    scale(leg, 1, 1, 0.8)
    smooth(leg)
    assign(leg, m.m)
    parts = [leg]
    for k in range(2, n - 2, 2):
        p = Vector(pts[k])
        rr = radii[k]
        for side in (-0.5, 0.5):
            t = (Vector(pts[k + 1]) - Vector(pts[k - 1])).normalized()
            nrm = t.cross(Vector((0, 0, 1))).normalized()
            q = p + nrm * side * rr * 0.6 + Vector((0, 0, -rr * 0.55))
            s = sphere(rr * 0.28, 10, 6, 'sucker')
            scale(s, 1, 1, 0.6)
            move(s, q.x, q.y, q.z)
            smooth(s)
            assign(s, suck)
            parts.append(s)
    return join(parts)


MODELS = {
    # 野菜
    'onion': {'build': onion},
    'carrot': {'build': carrot},
    'potato': {'build': potato},
    'tomato': {'build': tomato},
    'cabbage': {'build': cabbage, 'photoTurn': 2.6},  # 写真では断面をカメラに向ける
    'greenpepper': {'build': greenpepper},
    'mushroom': {'build': mushroom},
    'garlic': {'build': garlic},
    'negi': {'build': negi},
    # 肉
    'beef': {'build': beef},
    'pork': {'build': pork},
    'chicken': {'build': chicken},
    'bacon': {'build': bacon},
    'sausage': {'build': sausage},
    # 魚介
    'salmon': {'build': salmon},
    'tuna': {'build': tuna},
    'shrimp': {'build': shrimp},
    'squid': {'build': squid},
    'octopus': {'build': octopus},
    # その他
    'egg': {'build': egg},
    'cheese': {'build': cheese},
    'butter': {'build': butter},
    'bread': {'build': bread},
    'pasta': {'build': pasta},
}
