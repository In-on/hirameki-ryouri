# -----------------------------------------------------------------------------
# Blender で食材モデルを作るための共通の道具（形・質感・焼き込み・書き出し）
# Blender の中（bpy）で動く。単位は m、Z が上。長い食材は X 方向に寝かせる。
# -----------------------------------------------------------------------------
import bpy
import bmesh
import math
import os
from mathutils import Vector, Matrix, noise


# ----------------------------------------------------------------- 基本
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    try:
        sc.cycles.device = 'CPU'
    except Exception:
        pass
    sc.cycles.samples = 2
    try:
        sc.cycles.use_denoising = False
    except Exception:
        pass


def obj_from_bm(name, bm):
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    bpy.context.scene.collection.objects.link(ob)
    return ob


def set_active(ob):
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob


def transform(ob, mat):
    ob.data.transform(mat)
    ob.data.update()
    return ob


def move(ob, x=0, y=0, z=0):
    return transform(ob, Matrix.Translation((x, y, z)))


def rot(ob, axis, ang):
    return transform(ob, Matrix.Rotation(ang, 4, axis))


def scale(ob, sx, sy, sz):
    return transform(ob, Matrix.Diagonal((sx, sy, sz, 1)))


def smooth(ob, sharp_angle=None):
    for p in ob.data.polygons:
        p.use_smooth = True
    if sharp_angle is not None:
        try:
            ob.data.set_sharp_from_angle(angle=math.radians(sharp_angle))
        except Exception:
            pass
    return ob


def subsurf(ob, levels=1):
    set_active(ob)
    m = ob.modifiers.new('sub', 'SUBSURF')
    m.levels = levels
    m.render_levels = levels
    bpy.ops.object.modifier_apply(modifier=m.name)
    return ob


def decimate(ob, max_tris):
    """三角形が多すぎる時に減らす（スマホの描画負荷を抑える）。細かい凹凸は法線マップに残る"""
    n = tri_count(ob)
    if n <= max_tris:
        return ob
    set_active(ob)
    m = ob.modifiers.new('dec', 'DECIMATE')
    m.ratio = max_tris / n
    bpy.ops.object.modifier_apply(modifier=m.name)
    return ob


def join(parts):
    parts = [p for p in parts if p]
    bpy.ops.object.select_all(action='DESELECT')
    for p in parts:
        p.select_set(True)
    bpy.context.view_layer.objects.active = parts[0]
    if len(parts) > 1:
        bpy.ops.object.join()
    return parts[0]


def dup(ob):
    n = ob.copy()
    n.data = ob.data.copy()
    bpy.context.scene.collection.objects.link(n)
    return n


# ----------------------------------------------------------------- 形
def lathe(profile, segs=40, name='lathe', lobes=None):
    """profile = [(半径, 高さ z), ...] 下から上へ。半径0は極（1点）。lobes(theta, t) で半径の倍率"""
    bm = bmesh.new()
    rings = []
    n = len(profile)
    for i, (r, z) in enumerate(profile):
        t = i / max(1, n - 1)
        if r <= 1e-6:
            rings.append([bm.verts.new((0, 0, z))])
        else:
            ring = []
            for j in range(segs):
                a = 2 * math.pi * j / segs
                k = lobes(a, t) if lobes else 1.0
                ring.append(bm.verts.new((r * k * math.cos(a), r * k * math.sin(a), z)))
            rings.append(ring)
    for i in range(n - 1):
        A, B = rings[i], rings[i + 1]
        if len(A) == 1 and len(B) == 1:
            continue
        if len(A) == 1:
            for j in range(segs):
                bm.faces.new((A[0], B[j], B[(j + 1) % segs]))
        elif len(B) == 1:
            for j in range(segs):
                bm.faces.new((A[j], A[(j + 1) % segs], B[0]))
        else:
            for j in range(segs):
                bm.faces.new((A[j], A[(j + 1) % segs], B[(j + 1) % segs], B[j]))
    # 端が開いていたらふさぐ
    for ring in (rings[0], rings[-1]):
        if len(ring) > 2:
            bm.faces.new(ring)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return obj_from_bm(name, bm)


def sphere(r, segs=40, rings=20, name='sphere'):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=r)
    return obj_from_bm(name, bm)


def cylinder(r1, r2, depth, segs=24, name='cyl'):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segs, radius1=r1, radius2=r2, depth=depth)
    return obj_from_bm(name, bm)


def box(sx, sy, sz, cuts=0, bevel=0.0, name='box'):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts[:])
    if bevel > 0:
        bmesh.ops.bevel(bm, geom=bm.edges[:] + bm.verts[:], offset=bevel, segments=3, profile=0.5, affect='EDGES')
    if cuts:
        bmesh.ops.subdivide_edges(bm, edges=bm.edges[:], cuts=cuts, use_grid_fill=True)
    return obj_from_bm(name, bm)


def tube(points, radii, radial=10, name='tube', cap=True):
    """点列に沿った管。radii は各点の半径"""
    pts = [Vector(p) for p in points]
    n = len(pts)
    bm = bmesh.new()
    rings = []
    prev = None
    for i, p in enumerate(pts):
        t = (pts[min(i + 1, n - 1)] - pts[max(i - 1, 0)]).normalized()
        if prev is None:
            ref = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
            nrm = (ref - t * ref.dot(t)).normalized()
        else:
            nrm = (prev - t * prev.dot(t)).normalized()
        prev = nrm
        b = t.cross(nrm)
        ring = []
        for j in range(radial):
            a = 2 * math.pi * j / radial
            ring.append(bm.verts.new(p + (nrm * math.cos(a) + b * math.sin(a)) * radii[i]))
        rings.append(ring)
    for i in range(n - 1):
        for j in range(radial):
            bm.faces.new((rings[i][j], rings[i][(j + 1) % radial], rings[i + 1][(j + 1) % radial], rings[i + 1][j]))
    if cap:
        for ring, p in ((rings[0], pts[0]), (rings[-1], pts[-1])):
            c = bm.verts.new(p)
            for j in range(radial):
                bm.faces.new((ring[j], ring[(j + 1) % radial], c))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    return obj_from_bm(name, bm)


def fbm(p, octaves=3):
    v, a, f = 0.0, 1.0, 1.0
    for _ in range(octaves):
        v += noise.noise(p * f) * a
        a *= 0.5
        f *= 2.0
    return v


def displace(ob, amp, freq, seed=0, octaves=3, axis_scale=(1, 1, 1)):
    """法線方向に凸凹させる（有機的な形に）"""
    me = ob.data
    off = Vector((seed * 13.1, seed * 7.7, seed * 3.3))
    norms = [v.normal.copy() for v in me.vertices]
    for v, nn in zip(me.vertices, norms):
        p = Vector((v.co.x * axis_scale[0], v.co.y * axis_scale[1], v.co.z * axis_scale[2])) * freq + off
        v.co += nn * fbm(p, octaves) * amp
    me.update()
    return ob


def deform(ob, fn):
    """頂点ごとに fn(co) → 新しい co"""
    for v in ob.data.vertices:
        v.co = fn(v.co.copy())
    ob.data.update()
    return ob


def bottom_center(ob):
    """底面の中心を原点にする（ゲーム側の約束）"""
    me = ob.data
    xs = [v.co.x for v in me.vertices]
    ys = [v.co.y for v in me.vertices]
    zs = [v.co.z for v in me.vertices]
    move(ob, -(min(xs) + max(xs)) / 2, -(min(ys) + max(ys)) / 2, -min(zs))
    return ob


def tri_count(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


# ----------------------------------------------------------------- 質感（ノード）
def srgb(h):
    """'#rrggbb' → リニア RGBA"""
    h = h.lstrip('#')
    out = []
    for i in (0, 2, 4):
        c = int(h[i:i + 2], 16) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


class Mat:
    """手続き的な質感を組み立てる小さな道具。color / rough / height を最後に out() でつなぐ"""

    def __init__(self, name):
        self.m = bpy.data.materials.new(name)
        try:
            self.m.use_nodes = True
        except Exception:
            pass
        self.nt = self.m.node_tree
        self.N = self.nt.nodes
        self.L = self.nt.links
        self.bsdf = next(n for n in self.N if n.type == 'BSDF_PRINCIPLED')
        self.tc = self.N.new('ShaderNodeTexCoord')
        self.geo = self.N.new('ShaderNodeNewGeometry')

    # --- 入力
    def coord(self, sc=(1, 1, 1), loc=(0, 0, 0)):
        mp = self.N.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = sc
        mp.inputs['Location'].default_value = loc
        self.L.new(self.tc.outputs['Object'], mp.inputs['Vector'])
        return mp.outputs['Vector']

    def axis(self, a, sc=1.0, loc=(0, 0, 0)):
        """物体座標の x/y/z 成分（m）"""
        sep = self.N.new('ShaderNodeSeparateXYZ')
        self.L.new(self.coord((sc, sc, sc), loc), sep.inputs[0])
        return sep.outputs['XYZ'.index(a.upper())]

    def normal(self, a):
        sep = self.N.new('ShaderNodeSeparateXYZ')
        self.L.new(self.geo.outputs['Normal'], sep.inputs[0])
        return sep.outputs['XYZ'.index(a.upper())]

    def noise(self, scale, detail=6, rough=0.55, sc=(1, 1, 1), distortion=0.0, loc=(0, 0, 0)):
        n = self.N.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough
        n.inputs['Distortion'].default_value = distortion
        self.L.new(self.coord(sc, loc), n.inputs['Vector'])
        return n.outputs['Fac']

    def voronoi(self, scale, sc=(1, 1, 1), feature='F1', rand=1.0):
        v = self.N.new('ShaderNodeTexVoronoi')
        v.feature = feature
        v.inputs['Scale'].default_value = scale
        try:
            v.inputs['Randomness'].default_value = rand
        except Exception:
            pass
        self.L.new(self.coord(sc), v.inputs['Vector'])
        return v.outputs['Distance']

    # --- 計算
    def math(self, op, a, b=0.0, clamp=False):
        n = self.N.new('ShaderNodeMath')
        n.operation = op
        n.use_clamp = clamp
        for i, x in enumerate((a, b)):
            if isinstance(x, (int, float)):
                n.inputs[i].default_value = x
            else:
                self.L.new(x, n.inputs[i])
        return n.outputs[0]

    def band(self, fac, lo, hi, soft=0.05):
        """fac が lo〜hi の範囲で 1（境界はなめらか）"""
        a = self.smooth(fac, lo - soft, lo + soft)
        b = self.smooth(fac, hi - soft, hi + soft)
        return self.math('SUBTRACT', a, b, clamp=True)

    def smooth(self, fac, lo, hi):
        """lo→0, hi→1 のなめらかな段差"""
        n = self.N.new('ShaderNodeMapRange')
        n.interpolation_type = 'SMOOTHSTEP'
        self.L.new(fac, n.inputs['Value'])
        n.inputs['From Min'].default_value = lo
        n.inputs['From Max'].default_value = hi
        return n.outputs['Result']

    def ramp(self, fac, stops):
        """stops = [(位置, '#色'), ...]"""
        r = self.N.new('ShaderNodeValToRGB')
        el = r.color_ramp.elements
        while len(el) < len(stops):
            el.new(0.5)
        for e, (pos, col) in zip(el, stops):
            e.position = pos
            e.color = srgb(col)
        self.L.new(fac, r.inputs['Fac'])
        return r.outputs['Color']

    def mix(self, a, b, fac):
        n = self.N.new('ShaderNodeMix')
        n.data_type = 'RGBA'
        ins = [s for s in n.inputs if s.type == 'RGBA']
        f = n.inputs[0]
        for sock, x in ((ins[0], a), (ins[1], b)):
            if isinstance(x, str):
                sock.default_value = srgb(x)
            else:
                self.L.new(x, sock)
        if isinstance(fac, (int, float)):
            f.default_value = fac
        else:
            self.L.new(fac, f)
        return next(s for s in n.outputs if s.type == 'RGBA')

    # --- 出力
    def out(self, color, rough=0.5, height=None, bump=0.2, bump_dist=0.002, metal=0.0):
        b = self.bsdf
        if isinstance(color, str):
            b.inputs['Base Color'].default_value = srgb(color)
        else:
            self.L.new(color, b.inputs['Base Color'])
        if isinstance(rough, (int, float)):
            b.inputs['Roughness'].default_value = rough
        else:
            self.L.new(rough, b.inputs['Roughness'])
        b.inputs['Metallic'].default_value = metal
        if height is not None:
            bp = self.N.new('ShaderNodeBump')
            bp.inputs['Strength'].default_value = bump
            bp.inputs['Distance'].default_value = bump_dist
            self.L.new(height, bp.inputs['Height'])
            self.L.new(bp.outputs['Normal'], b.inputs['Normal'])
        return self.m


def assign(ob, mat):
    ob.data.materials.clear()
    ob.data.materials.append(mat)
    return ob


# ----------------------------------------------------------------- 焼き込み・書き出し
def unwrap(ob, margin=0.02):
    set_active(ob)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')


def bake_and_replace(ob, ident, tmp_dir, size=512):
    """手続き的な質感を画像（色・粗さ・法線）に焼き込み、それだけを使う質感に置き換える"""
    set_active(ob)
    imgs = {}
    for kind, cs, res, btype in (
        ('color', 'sRGB', size, 'DIFFUSE'),
        ('rough', 'Non-Color', max(128, size // 2), 'ROUGHNESS'),
        ('normal', 'Non-Color', size, 'NORMAL'),
    ):
        img = bpy.data.images.new(f'{ident}_{kind}', res, res, alpha=False)
        img.colorspace_settings.name = cs
        for m in ob.data.materials:
            nt = m.node_tree
            node = nt.nodes.get('BAKE_TARGET')
            if node is None:
                node = nt.nodes.new('ShaderNodeTexImage')
                node.name = 'BAKE_TARGET'
            node.image = img
            for n in nt.nodes:
                n.select = False
            node.select = True
            nt.nodes.active = node
        if btype == 'DIFFUSE':
            bpy.ops.object.bake(type='DIFFUSE', pass_filter={'COLOR'}, margin=8)
        elif btype == 'NORMAL':
            bpy.ops.object.bake(type='NORMAL', normal_space='TANGENT', margin=8)
        else:
            bpy.ops.object.bake(type=btype, margin=8)
        path = os.path.join(tmp_dir, f'{ident}_{kind}.png')
        img.filepath_raw = path
        img.file_format = 'PNG'
        img.save()
        imgs[kind] = img

    fm = bpy.data.materials.new(ident)
    try:
        fm.use_nodes = True
    except Exception:
        pass
    N, L = fm.node_tree.nodes, fm.node_tree.links
    bsdf = next(n for n in N if n.type == 'BSDF_PRINCIPLED')
    tc = N.new('ShaderNodeTexImage'); tc.image = imgs['color']
    tr = N.new('ShaderNodeTexImage'); tr.image = imgs['rough']
    tn = N.new('ShaderNodeTexImage'); tn.image = imgs['normal']
    nm = N.new('ShaderNodeNormalMap')
    L.new(tc.outputs['Color'], bsdf.inputs['Base Color'])
    L.new(tr.outputs['Color'], bsdf.inputs['Roughness'])
    L.new(tn.outputs['Color'], nm.inputs['Color'])
    L.new(nm.outputs['Normal'], bsdf.inputs['Normal'])
    bsdf.inputs['Metallic'].default_value = 0.0
    ob.data.materials.clear()
    ob.data.materials.append(fm)
    for p in ob.data.polygons:
        p.material_index = 0


def render_photo(ob, path, size=512, samples=96, sss=0.05, turn=0.0):
    """
    食材一覧に使う「写真」を Cycles で描く（光の反射・半透明感・ぼけを計算）。
    手続き的な質感（焼き込む前の細かい模様）のまま描くので、ゲーム中のモデルより精細。
    背景は透明。下に柔らかい影だけ残す。
    """
    sc = bpy.context.scene
    me = ob.data
    # 細長い物（ネギ・イカなど）は画面の横方向にそろえて大きく写す（写真の後で元に戻す）
    xs0 = [v.co.x for v in me.vertices]
    ys0 = [v.co.y for v in me.vertices]
    long_turn = turn
    if (max(xs0) - min(xs0)) > 2.2 * (max(ys0) - min(ys0)):
        long_turn = math.atan2(0.55, 0.85)
    if long_turn:
        ob.rotation_euler.z += long_turn
        bpy.context.view_layer.update()
    xs = [ob.matrix_world @ v.co for v in me.vertices]
    mn = Vector((min(p.x for p in xs), min(p.y for p in xs), min(p.z for p in xs)))
    mx = Vector((max(p.x for p in xs), max(p.y for p in xs), max(p.z for p in xs)))
    center = (mn + mx) / 2
    ext = mx - mn
    # 細長い物は対角線ではなく長辺で合わせる（小さく写りすぎないように）
    radius = max((ext.length / 2) if (not long_turn or turn) else max(ext.x, ext.y) * 0.42, 0.02)

    # 半透明感（肉・野菜は光が少し中に入る）。写真のためだけに一時的に付ける
    saved = []
    for m in me.materials:
        b = next((n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED'), None)
        if b is None:
            continue
        for name in ('Subsurface Weight', 'Subsurface'):
            if name in b.inputs:
                saved.append((b.inputs[name], b.inputs[name].default_value))
                b.inputs[name].default_value = sss
                break
        if 'Subsurface Radius' in b.inputs:
            b.inputs['Subsurface Radius'].default_value = (0.004, 0.002, 0.0012)

    # 影を受ける床（影だけ写る）
    bpy.ops.mesh.primitive_plane_add(size=radius * 12, location=(center.x, center.y, mn.z))
    floor = bpy.context.active_object
    try:
        floor.is_shadow_catcher = True
    except Exception:
        pass

    # カメラ：斜め上から（料理写真の定番の角度）、中望遠
    cam_data = bpy.data.cameras.new('cam')
    cam_data.lens = 85
    cam = bpy.data.objects.new('cam', cam_data)
    sc.collection.objects.link(cam)
    d = radius / math.tan(math.atan(18 / 85)) * 1.2
    dirv = Vector((0.55, -0.85, 0.62)).normalized()
    cam.location = center + dirv * d
    cam.rotation_euler = (center - cam.location).to_track_quat('-Z', 'Y').to_euler()
    cam_data.dof.use_dof = True
    cam_data.dof.focus_distance = d
    cam_data.dof.aperture_fstop = 5.6
    sc.camera = cam

    # 照明：暖かい主光（大きな面光源で柔らかく）、弱い補助光、後ろからの輪郭光
    def area(name, loc, power, size, color):
        L = bpy.data.lights.new(name, 'AREA')
        L.energy = power
        L.size = size
        L.color = color
        o = bpy.data.objects.new(name, L)
        sc.collection.objects.link(o)
        o.location = loc
        o.rotation_euler = (center - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
        return o
    k = (d / 0.6) ** 2
    area('key', center + Vector((0.9, -0.5, 0.9)) * d, 3.2 * k, d * 0.9, (1.0, 0.9, 0.78))
    area('fill', center + Vector((-1.0, -0.6, 0.4)) * d, 0.6 * k, d * 1.2, (0.85, 0.9, 1.0))
    area('rim', center + Vector((-0.3, 1.0, 0.8)) * d, 3.0 * k, d * 0.6, (1.0, 0.95, 0.9))

    # 周りの環境（反射に写る暖かい部屋の色）
    world = bpy.data.worlds.new('w')
    sc.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    bg = next(n for n in world.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.32, 0.26, 0.21, 1)
    bg.inputs['Strength'].default_value = 0.25

    r = sc.render
    r.resolution_x = r.resolution_y = size
    r.resolution_percentage = 100
    r.film_transparent = True
    sc.cycles.samples = samples
    try:
        sc.cycles.use_denoising = True
    except Exception:
        pass
    try:
        sc.view_settings.view_transform = 'AgX'
        sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception:
        pass
    r.image_settings.file_format = 'WEBP'
    r.image_settings.color_mode = 'RGBA'
    r.image_settings.quality = 88
    r.filepath = path
    bpy.ops.render.render(write_still=True)

    # 後片付け（焼き込み・書き出しに影響しないように）
    for sock, v in saved:
        sock.default_value = v
    for o in list(sc.collection.objects):
        if o is not ob:
            bpy.data.objects.remove(o, do_unlink=True)
    sc.cycles.samples = 2
    try:
        sc.cycles.use_denoising = False
    except Exception:
        pass
    r.film_transparent = False
    if long_turn:
        ob.rotation_euler.z -= long_turn
        bpy.context.view_layer.update()


def export_glb(ob, path):
    set_active(ob)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_apply=True,
              export_yup=True, export_materials='EXPORT', export_texcoords=True, export_normals=True,
              export_animations=False, export_cameras=False, export_lights=False)
    for extra in ({'export_image_format': 'JPEG', 'export_image_quality': 82},
                  {'export_image_format': 'JPEG', 'export_jpeg_quality': 82},
                  {'export_image_format': 'JPEG'}, {}):
        try:
            bpy.ops.export_scene.gltf(**kw, **extra)
            return
        except TypeError:
            continue
