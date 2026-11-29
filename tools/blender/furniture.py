# Meubles « Poche douce » : la structure en bois des meubles (les articles, les cartes et le verre
# restent faits par le jeu). Exporté en GLB.
#
#   blender -b --factory-startup --python tools/blender/furniture.py -- public/models/furniture.glb [aperçu.png]
#
# Blender : Z en haut, l'avant vers −Y ; export glTF en Y en haut (−Y Blender → +Z jeu).
# Origine de chaque meuble = au sol, au centre de son emprise, construit le long de X (comme le jeu).
# Les matières portent un nom de rôle que le jeu remplace par les siennes (bois veiné, or, marbre) :
#   bois_clair, bois_fonce, or, marbre, marbre_veine ; les autres gardent leur couleur.
# Chaque face a des coordonnées de texture « en boîte » (1 unité = 1 case) pour le veinage.
import bpy
import bmesh
import math
import sys
from mathutils import Matrix, Vector

argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
OUT = argv[0] if argv else 'furniture.glb'
PREVIEW = argv[1] if len(argv) > 1 else None

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene


def lin(h):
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


WL = mat('bois_clair', 0xecccb4, 0.62)
WD = mat('bois_fonce', 0xc99a80, 0.6)
GOLD = mat('or', 0xe6b54a, 0.28, 0.9)
MARBLE = mat('marbre', 0xf4efe9, 0.25)
MARBLE_V = mat('marbre_veine', 0xf4efe9, 0.25)
PINK = mat('rose', 0xe8a2b8, 0.5)
LAMP = mat('lampe', 0xfff3c4, 0.4)


def T(x=0, y=0, z=0):
    return Matrix.Translation((x, y, z))


def S(x, y=None, z=None):
    return Matrix.Diagonal((x, x if y is None else y, x if z is None else z, 1))


def R(axis, deg):
    return Matrix.Rotation(math.radians(deg), 4, axis)


def uv_box(bm, scale=1.0):
    """Coordonnées de texture « en boîte » : chaque face prend les deux axes qu'elle montre."""
    uv = bm.loops.layers.uv.verify()
    bm.normal_update()
    for f in bm.faces:
        n = f.normal
        ax = max(range(3), key=lambda i: abs(n[i]))
        a, b = [(1, 2), (0, 2), (0, 1)][ax]
        for loop in f.loops:
            co = loop.vert.co
            # Le veinage suit la longueur : sur les faces du dessus, X devient la direction du fil
            loop[uv].uv = (co[a] * scale, co[b] * scale) if ax != 2 else (co[0] * scale, co[1] * scale)


def obj(name, bm, material, parent=None, bevel=0.0, segs=3, smooth=False):
    uv_box(bm)
    me = bpy.data.meshes.new(name)
    bm.normal_update()
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    o = bpy.data.objects.new(name, me)
    scene.collection.objects.link(o)
    me.materials.append(material)
    if parent:
        o.parent = parent
    if bevel:
        b = o.modifiers.new('arrondi', 'BEVEL')
        b.width = bevel
        b.segments = segs
        b.limit_method = 'ANGLE'
        b.harden_normals = False
        o.modifiers.new('lisse', 'WEIGHTED_NORMAL').keep_sharp = False
        me.shade_smooth() if hasattr(me, 'shade_smooth') else None
        for p in me.polygons:
            p.use_smooth = True
    return o


def box(bm, sx, sy, sz, x=0, y=0, z=0):
    g = bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.transform(bm, matrix=T(x, y, z) @ S(sx, sy, sz), verts=g['verts'])
    return g['verts']


def part(name, material, parent, bevel, *boxes, segs=3):
    bm = bmesh.new()
    for b in boxes:
        box(bm, *b)
    return obj(name, bm, material, parent, bevel, segs)


def empty(name):
    e = bpy.data.objects.new(name, None)
    scene.collection.objects.link(e)
    return e


def arch_panel(bm, width_y, height, thick_x, x, rise=0.08, seg=12):
    """Montant à sommet cintré : profil dans le plan YZ, épaissi le long de X."""
    pts = [(-width_y / 2, 0), (width_y / 2, 0)]
    for i in range(seg + 1):
        t = i / seg
        y = width_y / 2 - t * width_y
        z = height - rise + rise * math.sin(math.pi * t)
        pts.append((y, z))
    verts = [bm.verts.new((x - thick_x / 2, y, z)) for (y, z) in pts]
    f = bm.faces.new(verts)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    moved = [e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)]
    bmesh.ops.translate(bm, vec=(thick_x, 0, 0), verts=moved)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)


# ---------- Gondole (rayon), 2 cases ----------
L, D = 1.9, 0.84
ray = empty('rayon_frame')
# Socle en retrait (plinthe sombre) + soubassement
part('ray_plinth', WD, ray, 0.012, (L - 0.08, D - 0.1, 0.08, 0, 0, 0.04))
part('ray_base', WD, ray, 0.02, (L, D, 0.1, 0, 0, 0.13))
# Dos à lames verticales (bois clair) entre les montants
bm = bmesh.new()
box(bm, L - 0.1, 0.05, 0.92, 0, 0, 0.62)
for i in range(7):
    x = -L / 2 + 0.1 + i * (L - 0.2) / 6
    box(bm, 0.025, 0.07, 0.88, x, 0, 0.62)
obj('ray_back', bm, WL, ray, 0.006)
# Montants cintrés aux deux bouts
bm = bmesh.new()
for x in (-L / 2 + 0.035, L / 2 - 0.035):
    arch_panel(bm, D, 1.18, 0.07, x)
obj('ray_ends', bm, WD, ray, 0.015)
# Chapeau + fronton arrondi à liseré doré
part('ray_top', WD, ray, 0.015, (L + 0.02, D + 0.04, 0.05, 0, 0, 1.15))
bm = bmesh.new()
arch_panel(bm, 0.05, 0.2, 0.9, 0, rise=0.06)
bmesh.ops.transform(bm, matrix=T(0, 0, 1.17), verts=bm.verts)
obj('ray_pediment', bm, WL, ray, 0.008)
part('ray_pediment_gold', GOLD, ray, 0.004, (0.92, 0.065, 0.015, 0, 0, 1.185))
# Étagères (2 niveaux × 2 faces) avec rail de prix doré au bord
shelves = []
for z in (0.42, 0.78):
    for side in (-1, 1):
        shelves.append((L - 0.14, D / 2 - 0.06, 0.035, 0, side * D / 4, z))
part('ray_shelves', WL, ray, 0.006, *shelves)
rails = []
for z in (0.42, 0.78):
    for side in (-1, 1):
        rails.append((L - 0.16, 0.012, 0.04, 0, side * (D / 2 - 0.035), z + 0.01))
part('ray_rails', GOLD, ray, 0.003, *rails)

# ---------- Vitrine (2 cases) : le meuble bas ; le jeu ajoute le verre, les cartes, la lampe ----------
cab = empty('cabinet_frame')
part('cab_plinth', WD, cab, 0.012, (L - 0.08, D - 0.08, 0.08, 0, 0, 0.04))
part('cab_body', WD, cab, 0.02, (L, D, 0.54, 0, 0, 0.35))
panels = []
for side in (-1, 1):
    for x in (-L / 4, L / 4):
        panels.append((L / 2 - 0.14, 0.03, 0.34, x, side * (D / 2 + 0.005), 0.35))
part('cab_panels', WL, cab, 0.012, *panels)
moulds = []
for side in (-1, 1):
    for x in (-L / 4, L / 4):
        moulds.append((L / 2 - 0.2, 0.012, 0.012, x, side * (D / 2 + 0.022), 0.47))
        moulds.append((L / 2 - 0.2, 0.012, 0.012, x, side * (D / 2 + 0.022), 0.23))
part('cab_moulds', GOLD, cab, 0.003, *moulds)
part('cab_top', WD, cab, 0.012, (L + 0.04, D + 0.04, 0.04, 0, 0, 0.64))
# Cadre du verre : montants dorés aux coins, cadre de bois en haut
posts = [(0.03, 0.03, 0.38, x, y, 0.83) for x in (-L / 2 + 0.015, L / 2 - 0.015) for y in (-D / 2 + 0.015, D / 2 - 0.015)]
part('cab_posts', GOLD, cab, 0.004, *posts)
rim = [(L + 0.04, 0.06, 0.05, 0, y, 1.02) for y in (-D / 2, D / 2)] + [(0.06, D + 0.04, 0.05, x, 0, 1.02) for x in (-L / 2, L / 2)]
part('cab_rim', WD, cab, 0.008, *rim)

# ---------- Présentoir (1 case) : socle, colonne cannelée en marbre, bagues et plateau dorés ----------
st = empty('stand_frame')
part('st_base', WD, st, 0.02, (0.62, 0.62, 0.1, 0, 0, 0.05))
part('st_step', WD, st, 0.015, (0.5, 0.5, 0.05, 0, 0, 0.125))
bm = bmesh.new()
g = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=48, radius1=0.19, radius2=0.165, depth=0.6)
for v in g['verts']:
    a = math.atan2(v.co.y, v.co.x)
    r = math.hypot(v.co.x, v.co.y)
    if r > 0.01:
        k = 1 - 0.06 * max(0.0, math.cos(a * 12)) ** 2  # 12 cannelures
        v.co.x *= k
        v.co.y *= k
bmesh.ops.transform(bm, matrix=T(0, 0, 0.45), verts=g['verts'])
obj('st_column', bm, MARBLE, st, 0.0, smooth=True)
bm = bmesh.new()
for z, r in ((0.16, 0.205), (0.75, 0.18)):
    gg = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=32, radius1=r, radius2=r, depth=0.035)
    bmesh.ops.transform(bm, matrix=T(0, 0, z), verts=gg['verts'])
gg = bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=40, radius1=0.22, radius2=0.29, depth=0.07)
bmesh.ops.transform(bm, matrix=T(0, 0, 0.8), verts=gg['verts'])
obj('st_gold', bm, GOLD, st, 0.006, smooth=True)

# ---------- Étagère murale (1 case) : repère du mur (le jeu la tourne) ; le mur est à −Z jeu = +Y Blender ----------
sh = empty('shelf_frame')
# Banc bas à deux portes
part('sh_bench', WD, sh, 0.02, (0.9, 0.6, 0.4, 0, 0.12, 0.21))
part('sh_doors', WL, sh, 0.01, (0.4, 0.02, 0.3, -0.215, -0.185, 0.21), (0.4, 0.02, 0.3, 0.215, -0.185, 0.21))
bm = bmesh.new()
for x in (-0.05, 0.05):
    g = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.018)
    bmesh.ops.transform(bm, matrix=T(x, -0.2, 0.25), verts=g['verts'])
obj('sh_knobs', bm, GOLD, sh, 0.0, smooth=True)
part('sh_bench_top', WL, sh, 0.01, (0.94, 0.62, 0.035, 0, 0.12, 0.43))
# Planche murale à lèvre dorée, équerres en volute
part('sh_board', WD, sh, 0.012, (0.92, 0.26, 0.05, 0, 0.33, 1.22))
part('sh_lip', GOLD, sh, 0.004, (0.92, 0.018, 0.035, 0, 0.2, 1.255))
bm = bmesh.new()
for x in (-0.36, 0.36):
    # Équerre : quart de disque sous la planche
    c = bm.verts.new((x - 0.02, 0.46, 1.195))
    ring = [bm.verts.new((x - 0.02, 0.46 - 0.2 * math.sin(math.pi / 2 * i / 8), 1.195 - 0.2 * math.cos(math.pi / 2 * i / 8))) for i in range(9)]
    for a, b in zip(ring, ring[1:]):
        bm.faces.new((c, a, b))
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
r = bmesh.ops.extrude_face_region(bm, geom=list(bm.faces))
bmesh.ops.translate(bm, vec=(0.04, 0, 0), verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
obj('sh_brackets', bm, WD, sh, 0.006)

# ---------- Comptoir (2 cases) : meuble à panneaux roses, plateau de marbre veiné, lèvre dorée ----------
co = empty('counter_frame')
W = 1.94
part('co_plinth', WD, co, 0.012, (W - 0.06, 0.8, 0.08, 0, 0, 0.04))
part('co_body', WD, co, 0.02, (W, 0.86, 0.66, 0, 0, 0.41))
part('co_panels', PINK, co, 0.014, *[(0.74, 0.03, 0.46, x, -0.44, 0.39) for x in (-0.5, 0.5)])
part('co_frames', WL, co, 0.006, *[(0.8, 0.02, 0.52, x, -0.432, 0.39) for x in (-0.5, 0.5)])
bm = bmesh.new()
for x in (-0.5, 0.5):
    g = bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=0.035)
    bmesh.ops.transform(bm, matrix=T(x, -0.47, 0.39) @ S(1, 0.6, 1), verts=g['verts'])
obj('co_rosettes', bm, GOLD, co, 0.0, smooth=True)
part('co_top', MARBLE_V, co, 0.02, (W + 0.12, 0.98, 0.07, 0, 0, 0.775))
part('co_lip', GOLD, co, 0.005, (W + 0.12, 0.02, 0.025, 0, -0.495, 0.75))

bpy.ops.export_scene.gltf(filepath=OUT, export_format='GLB', export_apply=True, export_yup=True, export_materials='EXPORT', export_animations=False, export_texcoords=True, export_normals=True)
print('EXPORT', OUT)

if PREVIEW:
    for i, (n, x) in enumerate([('rayon_frame', -3.2), ('cabinet_frame', -0.9), ('stand_frame', 0.9), ('shelf_frame', 2.2), ('counter_frame', 4.0)]):
        o = bpy.data.objects[n]
        o.location = (x, 0, 0)
        o.rotation_euler = (0, 0, math.radians(-25))
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    scene.collection.objects.link(cam)
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 9.5
    cam.location = (0.4, -9, 5.5)
    cam.rotation_euler = (math.radians(60), 0, 0)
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
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in engines else 'BLENDER_EEVEE_NEXT'
    scene.render.resolution_x = 1600
    scene.render.resolution_y = 560
    scene.render.filepath = PREVIEW
    bpy.ops.render.render(write_still=True)
    print('PREVIEW', PREVIEW)
