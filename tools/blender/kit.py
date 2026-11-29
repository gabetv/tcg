# Kit 3D « Poche douce » : pièces de personnages et objets de la boutique, exportés en GLB.
#
#   blender -b --python tools/blender/kit.py -- public/models/kit.glb [aperçu.png]
#
# Conventions : Blender a Z en haut et l'avant vers −Y (l'export glTF le change en Y en haut,
# avant vers +Z, comme dans le jeu). Unités = cases du jeu. Chaque pièce de personnage a son
# origine au point où le jeu la pose (centre de la tête, centre de la chaussure…), pour que le
# jeu remplace sa forme simple sans rien changer à l'animation.
import bpy
import bmesh
import math
import sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'kit.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(h):
    """Couleur sRGB (0xRRGGBB) → linéaire."""
    out = []
    for k in (16, 8, 0):
        c = ((h >> k) & 255) / 255
        out.append(c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)
    return (*out, 1.0)


MATS = {}


def mat(name, color, rough=0.6, metal=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    try:
        m.use_nodes = True
    except Exception:
        pass
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = lin(color)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    MATS[name] = m
    return m


def new_obj(name, bm, material=None, parent=None, smooth=True, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    if material:
        me.materials.append(material)
    if parent:
        o.parent = parent
    o.location = loc
    return o


def empty(name, loc=(0, 0, 0)):
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    e.location = loc
    return e


def sphere(bm, r=1.0, seg=24, rings=14, m=None):
    g = bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    if m is not None:
        bmesh.ops.transform(bm, matrix=m, verts=g['verts'])
    return g['verts']


def cone(bm, r1, r2, h, seg=16, m=None, caps=True):
    g = bmesh.ops.create_cone(bm, cap_ends=caps, cap_tris=False, segments=seg, radius1=r1, radius2=r2, depth=h)
    if m is not None:
        bmesh.ops.transform(bm, matrix=m, verts=g['verts'])
    return g['verts']


def T(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def S(x, y=None, z=None):
    return Matrix.Diagonal((x, x if y is None else y, x if z is None else z, 1))


def R(axis, deg):
    return Matrix.Rotation(math.radians(deg), 4, axis)


def solidify(o, t):
    mod = o.modifiers.new('ep', 'SOLIDIFY')
    mod.thickness = t
    mod.offset = -1
    return o


def subsurf(o, lvl=2):
    o.modifiers.new('lisse', 'SUBSURF').levels = lvl
    return o


def cut(bm, keep):
    """Supprime les sommets que `keep(co)` refuse."""
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v.co)], context='VERTS')


skin = mat('peau', 0xffe0c9, 0.6)
neutral = mat('tenue', 0xe8708c, 0.7)
hairm = mat('cheveux', 0x7a4b2e, 0.75)
gold = mat('or', 0xf6c24a, 0.3, 0.6)
white = mat('blanc', 0xfaf6f0, 0.5)
dark = mat('chaussure', 0x3a2d3f, 0.5)
gem = mat('gemme', 0xff6fa0, 0.2, 0.1)

# ---------- Personnage ----------
# Torse : un haricot (plus large en bas, aplati devant-derrière), à la place de la capsule 0,15 × 0,44
bm = bmesh.new()
sphere(bm, 1.0, 32, 20)
for v in bm.verts:
    z = v.co.z
    zz = math.copysign(abs(z) ** 0.55, z)
    w = 0.152 * (1 + 0.11 * (-z))
    v.co = Vector((v.co.x * w, v.co.y * w * 0.86, zz * 0.215))
new_obj('torso', bm, neutral)

HEAD_R = 0.18


def hair_cap(bm, front_z, back_z, r=0.197):
    sphere(bm, r, 32, 18)
    # Ouverture du visage (devant = −Y) et bas de la nuque
    cut(bm, lambda c: (c.z > front_z) if c.y < -0.03 else (c.z > back_z))


def fringe(bm, z, n=7, spread=0.13):
    """Mèches de frange : des gouttes posées sur le bord du front."""
    for i in range(n):
        x = -spread + 2 * spread * i / (n - 1)
        y = -math.sqrt(max(0.0, 0.196 ** 2 - x ** 2 - z ** 2))
        m = T(x, y + 0.006, z - 0.012) @ R('Z', math.degrees(math.atan2(x, -y))) @ R('X', 12) @ S(0.032, 0.022, 0.05)
        sphere(bm, 1, 12, 8, m)


def hair(name, extra=None, front_z=0.05, back_z=-0.12, bob=0.0, bangs=True):
    bm = bmesh.new()
    hair_cap(bm, front_z, back_z)
    if bangs:
        fringe(bm, front_z + 0.005)
    if bob:
        for v in bm.verts:
            if v.co.z < 0.02:
                v.co.x *= 1 + bob * (0.02 - v.co.z) / 0.15
                v.co.y *= 1 + bob * 0.5 * (0.02 - v.co.z) / 0.15
    if extra:
        extra(bm)
    o = new_obj(name, bm, hairm)
    solidify(o, 0.018)
    return o


hair('hair_bob', front_z=0.04, back_z=-0.15, bob=0.35)
hair('hair_bun', lambda bm: sphere(bm, 0.085, 20, 12, T(0, 0.12, 0.15)), front_z=0.07, back_z=-0.08)


def spikes(bm):
    for i, (a, t) in enumerate([(0, 20), (72, 28), (144, 24), (216, 30), (288, 22), (36, 5)]):
        m = R('Z', a) @ R('X', t) @ T(0, 0, 0.2) @ T(0, 0, 0.04)
        cone(bm, 0.055, 0.0, 0.11, 10, m)


hair('hair_spiky', spikes, front_z=0.08, back_z=-0.1, bangs=False)


def pony(bm):
    sphere(bm, 1, 20, 12, T(0, 0.21, -0.03) @ R('X', 25) @ S(0.065, 0.065, 0.15))
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=14, radius1=0.05, radius2=0.05, depth=0.03)


def pony_band(bm):
    pony(bm)


hair('hair_pony', pony_band, front_z=0.06, back_z=-0.06)


def curls(bm):
    for i in range(16):
        a = i * 137.5
        t = 20 + (i % 4) * 18
        m = R('Z', a) @ R('X', t) @ T(0, 0, 0.19)
        sphere(bm, 0.062, 12, 8, m)


hair('hair_curly', curls, front_z=0.09, back_z=-0.05, bangs=False)

# Casquette (personnel, toi) : calotte, visière courbée, bouton ; origine = centre de la tête
bm = bmesh.new()
sphere(bm, 0.205, 32, 16, S(1, 1, 0.82))
cut(bm, lambda c: c.z > 0.03)
cap = new_obj('cap', bm, neutral)
solidify(cap, 0.02)
cap.location = (0, 0, 0)
bm = bmesh.new()
# Demi-disque devant (−Y), en éventail autour du centre ; il s'arrondit et descend un peu vers l'avant
center = bm.verts.new((0, 0, 0))
rim = [bm.verts.new((0.17 * math.cos(a), -0.15 * math.sin(a), 0)) for a in [math.pi * i / 16 for i in range(17)]]
for a, b in zip(rim, rim[1:]):
    bm.faces.new((center, b, a))
for v in bm.verts:
    v.co.y -= 0.1
    v.co.z = 0.035 - 0.6 * (v.co.x ** 2) - 0.25 * max(0, -v.co.y - 0.1) ** 1.2
brim = new_obj('cap_brim', bm, neutral, parent=cap)
solidify(brim, 0.016)
bm = bmesh.new()
sphere(bm, 0.022, 12, 8, T(0, 0, 0.205 * 0.82 + 0.03))
new_obj('cap_button', bm, neutral, parent=cap)

# Basket : dessus arrondi (sombre) + semelle claire ; avant = −Y ; taille de l'ancienne sphère aplatie
shoe = empty('shoe')
bm = bmesh.new()
sphere(bm, 1, 24, 14)
for v in bm.verts:
    x, y, z = v.co
    front = max(0, -y)
    v.co = Vector((x * 0.06, y * 0.09 - 0.012, z * 0.04 + 0.01 - 0.01 * front))
new_obj('shoe_upper', bm, dark, parent=shoe)
bm = bmesh.new()
sphere(bm, 1, 24, 10)
cut(bm, lambda c: c.z < 0.2)
for v in bm.verts:
    v.co = Vector((v.co.x * 0.066, v.co.y * 0.098 - 0.012, v.co.z * 0.04 - 0.022))
new_obj('shoe_sole', bm, white, parent=shoe)

# Couronne du collectionneur : bandeau, 5 pointes, perles, gemme devant
crown = empty('crown')
bm = bmesh.new()
cone(bm, 0.15, 0.135, 0.07, 32, caps=False)
o = new_obj('crown_band', bm, gold, parent=crown)
solidify(o, 0.015)
bm = bmesh.new()
for i in range(5):
    a = math.radians(i * 72)
    cone(bm, 0.035, 0.0, 0.09, 8, T(math.sin(a) * 0.14, -math.cos(a) * 0.14, 0.075) @ S(1, 0.5, 1))
    sphere(bm, 0.018, 10, 6, T(math.sin(a) * 0.142, -math.cos(a) * 0.142, 0.125))
new_obj('crown_points', bm, gold, parent=crown)
bm = bmesh.new()
sphere(bm, 0.028, 14, 8, T(0, -0.15, 0.0) @ S(1, 0.6, 1))
new_obj('crown_gem', bm, gem, parent=crown)

# ---------- Boutique ----------
# Caisse enregistreuse rose : socle, corps incliné, écran, clavier, tiroir, rouleau de ticket ; origine = au sol, centre
pink = mat('caisse', 0xe39ab0, 0.45)
plum = mat('ecran', 0x6b4f86, 0.3)
screen_glow = mat('ecran_vitre', 0xbfe8d8, 0.15)
cream = mat('touche', 0xfff6e8, 0.5)
register = empty('register')


def rounded_box(name, size, loc, material, parent, lvl=2, bevel=0.25):
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    o = new_obj(name, bm, material, parent=parent, smooth=True, loc=loc)
    o.scale = size
    b = o.modifiers.new('arrondi', 'BEVEL')
    b.width = bevel
    b.segments = 3
    b.limit_method = 'NONE'
    return o


rounded_box('reg_base', (0.5, 0.4, 0.1), (0, 0, 0.05), pink, register, bevel=0.12)
body = rounded_box('reg_body', (0.46, 0.3, 0.16), (0, 0.02, 0.16), pink, register, bevel=0.14)
rounded_box('reg_drawer', (0.42, 0.02, 0.05), (0, -0.2, 0.05), mat('tiroir', 0xd98aa2, 0.5), register, bevel=0.3)
head = rounded_box('reg_head', (0.32, 0.08, 0.17), (0, 0.13, 0.34), pink, register, bevel=0.12)
head.rotation_euler = (math.radians(-16), 0, 0)
scr = rounded_box('reg_screen', (0.26, 0.01, 0.11), (0, 0.085, 0.35), plum, register, bevel=0.2)
scr.rotation_euler = (math.radians(-16), 0, 0)
glass = rounded_box('reg_glass', (0.22, 0.008, 0.075), (0, 0.078, 0.355), screen_glow, register, bevel=0.2)
glass.rotation_euler = (math.radians(-16), 0, 0)
bm = bmesh.new()
for i in range(9):
    x = -0.1 + (i % 3) * 0.1
    y = -0.1 + (i // 3) * 0.055
    cone(bm, 0.022, 0.02, 0.022, 12, T(x, y, 0.25))
new_obj('reg_keys', bm, cream, parent=register)
bm = bmesh.new()
cone(bm, 0.024, 0.022, 0.024, 12, T(0.17, -0.07, 0.25))
cone(bm, 0.024, 0.022, 0.024, 12, T(0.17, -0.02, 0.25))
new_obj('reg_keys_gold', bm, gold, parent=register)
bm = bmesh.new()
cone(bm, 0.04, 0.04, 0.1, 20, T(-0.17, 0.12, 0.27) @ R('Y', 90))
new_obj('reg_roll', bm, white, parent=register)

# Plantes : pot en terre cuite à rebord, terreau, feuillage ; origine = au sol, centre de la case
terra = mat('terre_cuite', 0xd98c6a, 0.8)
terra_dark = mat('terre_cuite_rebord', 0xc97856, 0.8)
soil = mat('terreau', 0x5e4032, 0.95)
leaf = mat('feuille', 0x5fb36a, 0.55)
leaf_dark = mat('feuille_sombre', 0x3f9457, 0.55)
stem = mat('tige', 0x4e8f4f, 0.7)
flower = mat('fleur', 0xff8fb0, 0.5)
flower_w = mat('fleur_blanche', 0xfff3f6, 0.5)


def pot(parent, r=0.2, h=0.32):
    bm = bmesh.new()
    cone(bm, r * 0.75, r, h, 28, T(0, 0, h / 2))
    new_obj(f'{parent.name}_pot', bm, terra, parent=parent)
    bm = bmesh.new()
    g = bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=28, radius1=r + 0.025, radius2=r + 0.025, depth=0.07)
    bmesh.ops.transform(bm, matrix=T(0, 0, h - 0.02), verts=g['verts'])
    o = new_obj(f'{parent.name}_rim', bm, terra_dark, parent=parent)
    solidify(o, 0.03)
    bm = bmesh.new()
    cone(bm, r - 0.005, r - 0.005, 0.02, 28, T(0, 0, h - 0.03))
    new_obj(f'{parent.name}_soil', bm, soil, parent=parent)
    return h


def leaf_mesh(bm, length, width, m):
    """Feuille : une ellipse aplatie, creusée au milieu, qui retombe vers la pointe."""
    vs = sphere(bm, 1, 20, 10)
    for v in vs:
        x, y, z = v.co
        t = (y + 1) / 2  # 0 = attache, 1 = pointe
        w = width * max(0.0, math.sin(math.pi * min(1.0, max(0.0, t) * 1.05))) ** 0.7
        X = x * w
        Y = t * length
        Z = z * 0.008 + 0.9 * (X ** 2) / max(width, 1e-3) * 0.5 - 0.35 * (Y ** 2) / length
        v.co = Vector((X, Y, Z))
    bmesh.ops.transform(bm, matrix=m, verts=vs)


# Plante A : grandes feuilles qui s'ouvrent en bouquet
plant_a = empty('plant_a')
h = pot(plant_a)
bm_l, bm_d, bm_s = bmesh.new(), bmesh.new(), bmesh.new()
for i in range(9):
    a = i * 137.5
    elev = 18 + (i % 3) * 16
    length = 0.3 + (i % 2) * 0.07
    lift = 0.03 + (i % 3) * 0.05
    base = T(0, 0, h + lift) @ R('Z', a) @ R('X', elev)
    leaf_mesh(bm_l if i % 2 else bm_d, length, 0.17, base)
    cone(bm_s, 0.009, 0.007, lift, 6, T(0, 0, h + lift / 2))
new_obj('plant_a_leaves', bm_l, leaf, parent=plant_a)
new_obj('plant_a_leaves2', bm_d, leaf_dark, parent=plant_a)
new_obj('plant_a_stems', bm_s, stem, parent=plant_a)

# Plante B : buisson rond fleuri
plant_b = empty('plant_b')
h = pot(plant_b, 0.19, 0.28)
bm_l, bm_d, bm_f, bm_w = bmesh.new(), bmesh.new(), bmesh.new(), bmesh.new()
for i in range(11):
    a = math.radians(i * 137.5)
    rr = 0.08 + (i % 3) * 0.04
    z = h + 0.14 + (i % 4) * 0.07
    sphere(bm_l if i % 2 else bm_d, 0.1 + (i % 3) * 0.025, 16, 10, T(math.cos(a) * rr, math.sin(a) * rr, z))
for i in range(12):
    a = math.radians(i * 97)
    t = math.radians(25 + (i % 4) * 15)
    p = Vector((math.cos(a) * math.sin(t), math.sin(a) * math.sin(t), math.cos(t))) * 0.2
    sphere(bm_f if i % 3 else bm_w, 0.03, 10, 6, T(p.x, p.y, h + 0.3 + p.z * 0.6))
new_obj('plant_b_leaves', bm_l, leaf, parent=plant_b)
new_obj('plant_b_leaves2', bm_d, leaf_dark, parent=plant_b)
new_obj('plant_b_flowers', bm_f, flower, parent=plant_b)
new_obj('plant_b_flowers2', bm_w, flower_w, parent=plant_b)

# ---------- Export ----------
bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True, use_selection=False, export_materials='EXPORT', export_extras=False, export_animations=False)
print('EXPORT', OUT)

# ---------- Aperçu (planche) ----------
if PREVIEW:
    # Les pièces côte à côte, de trois quarts, en lumière douce
    shown = ['torso', 'hair_bob', 'hair_bun', 'hair_spiky', 'hair_pony', 'hair_curly', 'cap', 'shoe', 'crown', 'register', 'plant_a', 'plant_b']
    for i, n in enumerate(shown):
        o = bpy.data.objects[n]
        o.location = ((i % 6) * 0.75 - 1.9, 0, (1 - i // 6) * 1.0 + 0.1)
        if n.startswith('hair') or n in ('cap', 'shoe', 'crown', 'torso'):
            o.rotation_euler = (0, 0, math.radians(130 if n in ('hair_bun', 'hair_pony') else 35))
    for n in ['hair_bob', 'hair_bun', 'hair_spiky', 'hair_pony', 'hair_curly']:
        bm = bmesh.new()
        sphere(bm, HEAD_R, 24, 14)
        new_obj(n + '_head', bm, skin, parent=bpy.data.objects[n])
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 5.0
    cam.location = (0, -8, 4.4)
    cam.rotation_euler = (math.radians(62), 0, 0)
    scene.camera = cam
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.0
    sun.rotation_euler = (math.radians(50), 0, math.radians(-35))
    scene.collection.objects.link(sun)
    world = bpy.data.worlds.new('w')
    scene.world = world
    try:
        world.use_nodes = True
    except Exception:
        pass
    world.node_tree.nodes['Background'].inputs['Color'].default_value = lin(0xf6eef4)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.9
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1500
    scene.render.resolution_y = 640
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print('PREVIEW', PREVIEW)
