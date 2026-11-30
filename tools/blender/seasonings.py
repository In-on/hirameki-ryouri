# -----------------------------------------------------------------------------
# 調味料・米（容器に入った物）の「写真」用モデル。
# ガラス・液体の透け感は Cycles の写真でしか出せないので、ゲーム中のモデルはコード製のまま。
# ここで作るのは食材一覧の写真だけ（photoOnly）。ラベルの日本語は Windows のフォントを使う。
# -----------------------------------------------------------------------------
import math
import os
import bpy
from mathutils import Vector
from lib import Mat, assign, cylinder, join, lathe, move, rot, scale, smooth, sphere, srgb, box, tube

FONT_CANDIDATES = [r'C:\Windows\Fonts\YuGothB.ttc', r'C:\Windows\Fonts\meiryob.ttc', r'C:\Windows\Fonts\meiryo.ttc',
                   r'C:\Windows\Fonts\msgothic.ttc', r'C:\Windows\Fonts\BIZ-UDGothicB.ttc']
_font = None


def font():
    # 食材ごとに場面を作り直すので、毎回読み込み直す（前の場面のフォントは消えている）
    for p in FONT_CANDIDATES:
        if os.path.exists(p):
            try:
                return bpy.data.fonts.load(p, check_existing=True)
            except Exception:
                continue
    return None


def glass(name, tint='#e8f0f0', rough=0.04):
    m = Mat(name)
    b = m.bsdf
    b.inputs['Base Color'].default_value = srgb(tint)
    b.inputs['Roughness'].default_value = rough
    for k in ('Transmission Weight', 'Transmission'):
        if k in b.inputs:
            b.inputs[k].default_value = 1.0
            break
    b.inputs['IOR'].default_value = 1.45
    return m.m


def liquid(name, color, rough=0.02):
    m = Mat(name)
    b = m.bsdf
    b.inputs['Base Color'].default_value = srgb(color)
    b.inputs['Roughness'].default_value = rough
    for k in ('Transmission Weight', 'Transmission'):
        if k in b.inputs:
            b.inputs[k].default_value = 0.85
            break
    b.inputs['IOR'].default_value = 1.36
    return m.m


def plain(name, color, rough=0.5, metal=0.0):
    m = Mat(name)
    m.out(color, rough, metal=metal)
    return m.m


def grainy(name, c1, c2, scale=400, rough=0.8):
    m = Mat(name)
    m.out(m.ramp(m.noise(scale, detail=2), [(0.3, c1), (0.7, c2)]), rough, height=m.noise(scale, detail=2), bump=0.5, bump_dist=0.0004)
    return m.m


def wrap_text(text, R, z, size, color, depth=0.0004):
    """円柱（半径 R）の表面に沿って文字を貼る（カメラ側 = -Y）"""
    f = font()
    cu = bpy.data.curves.new('label', 'FONT')
    cu.body = text
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.size = size
    cu.extrude = depth / 2
    if f:
        cu.font = f
    ob = bpy.data.objects.new('label', cu)
    bpy.context.scene.collection.objects.link(ob)
    bpy.ops.object.select_all(action='DESELECT')
    ob.select_set(True)
    bpy.context.view_layer.objects.active = ob
    bpy.ops.object.convert(target='MESH')
    me = ob.data
    for v in me.vertices:
        x, y, zz = v.co.x, v.co.y, v.co.z
        d = R + 0.0006 + zz
        a = x / R
        v.co = Vector((d * math.sin(a), -d * math.cos(a), z + y))
    me.update()
    assign(ob, plain('ink', color, 0.45))
    return ob


def band(R, z0, z1, mat):
    """ラベルの紙（円柱の帯）"""
    b = cylinder(R + 0.0003, R + 0.0003, z1 - z0, 48, 'band')
    move(b, 0, 0, (z0 + z1) / 2)
    smooth(b)
    return assign(b, mat)


def bottle(liquid_color, cap_color, h, label, label_bg, label_fg, tint='#e8f0f0'):
    R = 0.034
    prof = [(0.0001, 0), (R - 0.003, 0), (R, 0.004), (R, h * 0.62), (0.02, h * 0.8), (0.0135, h * 0.88), (0.0135, h * 0.95), (0.0001, h * 0.95)]
    g = lathe(prof, 48, 'glass')
    smooth(g)
    assign(g, glass('glass', tint))
    lp = [(0.0001, 0.003), (R - 0.004, 0.003), (R - 0.0025, 0.006), (R - 0.0025, h * 0.6), (0.0001, h * 0.6)]
    liq = lathe(lp, 48, 'liquid')
    smooth(liq)
    assign(liq, liquid('liq', liquid_color))
    cap = cylinder(0.0155, 0.0155, h * 0.07, 32, 'cap')
    move(cap, 0, 0, h * 0.985)
    smooth(cap, 40)
    assign(cap, plain('cap', cap_color, 0.35))
    lb = band(R, h * 0.22, h * 0.46, plain('paper', label_bg, 0.6))
    txt = wrap_text(label, R + 0.0003, h * 0.34, 0.019 if len(label) > 2 else 0.026, label_fg)
    return join([g, liq, cap, lb, txt])


def squeeze(fill, cap_color, label, fg):
    prof = [(0.0001, 0), (0.03, 0), (0.033, 0.03), (0.034, 0.12), (0.026, 0.16), (0.012, 0.18), (0.0001, 0.18)]
    b = lathe(prof, 48, 'squeeze')
    scale(b, 1, 0.78, 1)
    smooth(b)
    m = Mat('squeeze')
    m.out(fill, 0.22)
    for k in ('Transmission Weight', 'Transmission'):
        if k in m.bsdf.inputs:
            m.bsdf.inputs[k].default_value = 0.25
            break
    assign(b, m.m)
    cap = cylinder(0.016, 0.019, 0.032, 32, 'cap')
    move(cap, 0, 0, 0.192)
    smooth(cap, 40)
    assign(cap, plain('cap', cap_color, 0.35))
    txt = wrap_text(label, 0.0265, 0.085, 0.013, fg)
    return join([b, cap, txt])


def salt():
    g = cylinder(0.025, 0.025, 0.09, 48, 'shaker')
    move(g, 0, 0, 0.045)
    smooth(g, 40)
    assign(g, glass('glass'))
    s = cylinder(0.0225, 0.0225, 0.06, 48, 'salt')
    move(s, 0, 0, 0.032)
    smooth(s, 40)
    assign(s, grainy('salt', '#e9ecee', '#ffffff', 900, 0.9))
    c = cylinder(0.024, 0.026, 0.025, 48, 'cap')
    move(c, 0, 0, 0.1)
    smooth(c, 40)
    assign(c, plain('steel', '#c8cbce', 0.25, 1.0))
    return join([g, s, c])


def sugar():
    g = cylinder(0.035, 0.035, 0.1, 48, 'jar')
    move(g, 0, 0, 0.05)
    smooth(g, 40)
    assign(g, glass('glass'))
    s = cylinder(0.032, 0.032, 0.07, 48, 'sugar')
    move(s, 0, 0, 0.037)
    smooth(s, 40)
    assign(s, grainy('sugar', '#efe9dd', '#fffdf8', 700, 0.6))
    c = cylinder(0.037, 0.037, 0.018, 48, 'lid')
    move(c, 0, 0, 0.109)
    smooth(c, 40)
    w = Mat('wood')
    w.out(w.ramp(w.noise(30, sc=(1, 1, 8)), [(0.3, '#8a5a30'), (0.7, '#a8723f')]), 0.5)
    assign(c, w.m)
    return join([g, s, c])


def miso():
    t = box(0.11, 0.085, 0.06, cuts=2, bevel=0.008, name='tub')
    move(t, 0, 0, 0.03)
    smooth(t, 40)
    assign(t, plain('tub', '#f0ece2', 0.35))
    m = box(0.102, 0.077, 0.02, cuts=4, bevel=0.004, name='miso')
    move(m, 0, 0, 0.054)
    from lib import displace
    displace(m, 0.0015, 60, seed=4)
    smooth(m)
    mm = Mat('miso')
    mm.out(mm.ramp(mm.noise(60, detail=6), [(0.3, '#8a5524'), (0.7, '#a86d34')]), 0.45, height=mm.noise(200), bump=0.4, bump_dist=0.0006)
    assign(m, mm.m)
    lid = box(0.114, 0.089, 0.006, cuts=1, bevel=0.003, name='lid')
    move(lid, 0, 0, 0.066)
    smooth(lid, 40)
    assign(lid, glass('lid', '#f4f6f6', 0.08))
    return join([t, m, lid])


def blackpepper():
    prof = [(0.0001, 0), (0.024, 0), (0.026, 0.03), (0.02, 0.09), (0.024, 0.12), (0.02, 0.15), (0.01, 0.165), (0.0001, 0.167)]
    b = lathe(prof, 48, 'mill')
    smooth(b)
    w = Mat('mill')
    w.out(w.ramp(w.noise(25, sc=(1, 1, 6)), [(0.3, '#4a2c16'), (0.7, '#6b4224')]), 0.35, height=w.noise(80, sc=(1, 1, 6)), bump=0.2)
    assign(b, w.m)
    k = sphere(0.012, 24, 12, 'knob')
    move(k, 0, 0, 0.17)
    smooth(k)
    assign(k, plain('knob', '#2a2a2a', 0.35, 0.6))
    return join([b, k])


def chili():
    parts = []
    m = Mat('chili')
    m.out(m.ramp(m.noise(40), [(0.3, '#7d0d08'), (0.7, '#a81a10')]), 0.32, height=m.noise(120, sc=(1, 0.2, 1)), bump=0.4)
    st = plain('stem', '#4b5d24', 0.6)
    import random
    for i in range(7):
        z0 = 0.007
        pts = [(0, 0, z0), (0.03, 0.004 * (random.random() - 0.5), z0 + 0.002), (0.062, 0.012 * (random.random() - 0.5), z0 - 0.001)]
        t = tube(pts, [0.0075, 0.006, 0.0012], 12, 'pod')
        smooth(t)
        assign(t, m.m)
        s = cylinder(0.0025, 0.003, 0.012, 8, 'stem')
        rot(s, 'Y', math.pi / 2)
        move(s, -0.005, 0, z0)
        assign(s, st)
        p = join([t, s])
        rot(p, 'Z', (random.random() - 0.5) * 0.9)
        move(p, (random.random() - 0.5) * 0.03, (i - 3) * 0.013, 0)
        parts.append(p)
    return join(parts)


def rice():
    b = box(0.11, 0.06, 0.16, cuts=4, bevel=0.012, name='bag')
    move(b, 0, 0, 0.08)
    from lib import displace
    displace(b, 0.0015, 25, seed=8)
    smooth(b, 50)
    paper = Mat('ricebag')
    paper.out(paper.ramp(paper.noise(60), [(0.3, '#efebe1'), (0.7, '#f8f5ee')]), 0.75, height=paper.noise(300), bump=0.2)
    assign(b, paper.m)
    lab = box(0.09, 0.002, 0.06, name='label')
    move(lab, 0, -0.031, 0.085)
    assign(lab, plain('label', '#2f6b3a', 0.6))
    f = font()
    cu = bpy.data.curves.new('t', 'FONT')
    cu.body = 'お米'
    cu.align_x = 'CENTER'
    cu.align_y = 'CENTER'
    cu.size = 0.028
    cu.extrude = 0.0002
    if f:
        cu.font = f
    t = bpy.data.objects.new('t', cu)
    bpy.context.scene.collection.objects.link(t)
    bpy.ops.object.select_all(action='DESELECT')
    t.select_set(True)
    bpy.context.view_layer.objects.active = t
    bpy.ops.object.convert(target='MESH')
    rot(t, 'X', math.pi / 2)
    move(t, 0, -0.0325, 0.085)
    assign(t, plain('ink', '#f4f1ea', 0.5))
    return join([b, lab, t])


SEASONINGS = {
    'salt': {'build': salt, 'photoOnly': True},
    'sugar': {'build': sugar, 'photoOnly': True},
    'soy': {'build': lambda: bottle('#1c0904', '#c81d1d', 0.2, 'しょうゆ', '#f6efe0', '#7a1414', '#e2e8e6'), 'photoOnly': True},
    'miso': {'build': miso, 'photoOnly': True},
    'vinegar': {'build': lambda: bottle('#e6d6a0', '#e0b62a', 0.24, '酢', '#f6efe0', '#806020'), 'photoOnly': True},
    'oil': {'build': lambda: bottle('#e3b83a', '#2e7d32', 0.27, 'サラダ油', '#f6efe0', '#2e5d22'), 'photoOnly': True},
    'mayo': {'build': lambda: squeeze('#f1e2ad', '#c8102e', 'マヨネーズ', '#b01020'), 'photoOnly': True},
    'ketchup': {'build': lambda: squeeze('#a8130d', '#1b6e2e', 'ケチャップ', '#fff6e0'), 'photoOnly': True},
    'blackpepper': {'build': blackpepper, 'photoOnly': True},
    'chili': {'build': chili, 'photoOnly': True},
    'rice': {'build': rice, 'photoOnly': True},
}
