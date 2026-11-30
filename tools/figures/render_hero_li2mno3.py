import bpy
import bmesh
import math
import os
from mathutils import Vector

from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
BUILD_DIR = REPO_ROOT / "tools" / "_build" / "renders"
OUT_Q3 = str(BUILD_DIR / "home_q3_wide.png")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_render(samples=112, res_x=1200, res_y=900):
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for ctype in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
            try:
                prefs.compute_device_type = ctype
                prefs.get_devices()
                if any(d.type == ctype for d in prefs.devices):
                    for d in prefs.devices:
                        d.use = True
                    scene.cycles.device = "GPU"
                    break
            except Exception:
                pass
    except Exception:
        pass
    scene.cycles.samples = samples
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 12
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 24
    scene.cycles.transmission_bounces = 12

    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"

    try:
        scene.view_settings.view_transform = "AgX"
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        scene.view_settings.view_transform = "Filmic"
    scene.view_settings.exposure = -0.06

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.96, 0.95, 0.97, 1.0)
        bg.inputs["Strength"].default_value = 0.24


def make_material(
    name,
    color,
    metallic=0.05,
    roughness=0.35,
    coat=0.10,
    alpha=1.0,
    transmission=0.0,
    ior=1.50,
    coat_roughness=0.03,
    specular=0.5,
):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
    if "IOR" in bsdf.inputs:
        bsdf.inputs["IOR"].default_value = ior
    for s_name in ("Specular IOR Level", "Specular"):
        if s_name in bsdf.inputs:
            bsdf.inputs[s_name].default_value = specular
    for t_name in ("Transmission Weight", "Transmission"):
        if t_name in bsdf.inputs:
            bsdf.inputs[t_name].default_value = transmission
    for coat_name in ("Coat Weight", "Clearcoat"):
        if coat_name in bsdf.inputs:
            bsdf.inputs[coat_name].default_value = coat
    for cr_name in ("Coat Roughness", "Clearcoat Roughness"):
        if cr_name in bsdf.inputs:
            bsdf.inputs[cr_name].default_value = coat_roughness
    return mat


def make_sphere_mesh(name, radius=1.0, subdivisions=4):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def make_unit_cylinder_mesh(name, radius=1.0, segments=18):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(
        bm, cap_ends=False, cap_tris=False, segments=segments, radius1=radius, radius2=radius, depth=1.0
    )
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def spawn_sphere(col, mesh_by_mat, loc, mat, scale=1.0):
    if mat.name not in mesh_by_mat:
        m = mesh_by_mat["_base"].copy()
        m.materials.append(mat)
        mesh_by_mat[mat.name] = m
    obj = bpy.data.objects.new("Atom", mesh_by_mat[mat.name])
    obj.location = loc
    obj.scale = (scale, scale, scale)
    col.objects.link(obj)
    return obj


def spawn_cylinder(col, cyl_mesh, p1, p2, radius=0.04):
    v1 = Vector(p1)
    v2 = Vector(p2)
    diff = v2 - v1
    dist = diff.length
    if dist < 1e-5:
        return None
    mid = (v1 + v2) * 0.5
    rot = diff.normalized().to_track_quat("Z", "Y").to_euler()
    obj = bpy.data.objects.new("Edge", cyl_mesh)
    obj.location = mid
    obj.rotation_euler = rot
    obj.scale = (radius, radius, dist)
    col.objects.link(obj)
    return obj


def build_c2m_unit_cell():
    """Exact monoclinic Li2MnO3 (C2/m) lattice & Wyckoff sites from Chem. Mater. 2024, 36, 11065."""
    a = 4.988
    b = 8.623
    c = 5.0705
    beta = math.radians(109.541)

    avec = Vector((a, 0.0, 0.0))
    bvec = Vector((0.0, b, 0.0))
    cvec = Vector((c * math.cos(beta), 0.0, c * math.sin(beta)))

    wyckoff = [
        ("Mn", (0.0, 0.167, 0.0)),
        ("Li_2b", (0.0, 0.5, 0.0)),
        ("Li_2c", (0.0, 0.0, 0.5)),
        ("Li_4h", (0.0, 0.661, 0.5)),
        ("O_4i", (0.219, 0.0, 0.227)),
        ("O_8j", (0.254, 0.321, 0.223)),
    ]

    sym_ops = [
        lambda x, y, z: (x, y, z),
        lambda x, y, z: (-x, y, -z),
        lambda x, y, z: (-x, -y, -z),
        lambda x, y, z: (x, -y, z),
    ]
    c_shifts = [(0.0, 0.0, 0.0), (0.5, 0.5, 0.0)]

    atoms = []
    for sp, (fx, fy, fz) in wyckoff:
        unique_fracs = []
        for op in sym_ops:
            rx, ry, rz = op(fx, fy, fz)
            for sx, sy, sz in c_shifts:
                ux = (rx + sx) % 1.0
                uy = (ry + sy) % 1.0
                uz = (rz + sz) % 1.0
                is_dup = False
                for qx, qy, qz in unique_fracs:
                    dx = min(abs(ux - qx), 1.0 - abs(ux - qx))
                    dy = min(abs(uy - qy), 1.0 - abs(uy - qy))
                    dz = min(abs(uz - qz), 1.0 - abs(uz - qz))
                    if dx < 1e-3 and dy < 1e-3 and dz < 1e-3:
                        is_dup = True
                        break
                if not is_dup:
                    unique_fracs.append((ux, uy, uz))
        for f in unique_fracs:
            atoms.append((sp, f))

    return avec, bvec, cvec, atoms


def render_li2mno3():
    clear_scene()
    os.makedirs(os.path.dirname(OUT_Q3), exist_ok=True)
    setup_render(samples=112, res_x=1200, res_y=900)
    col = bpy.context.scene.collection

    # Authentic VESTA sweet-potato purple-magenta Mn & MnO6 palette from Chem. Mater. 2024 Fig. 1a (#9b148e)
    mat_mn = make_material("MnAtom", (0.28, 0.008, 0.22), metallic=0.06, roughness=0.34, coat=0.10)
    mat_o = make_material("OAtom", (0.82, 0.09, 0.11), metallic=0.04, roughness=0.36, coat=0.08)
    mat_li_4h = make_material("Li4hBlue", (0.07, 0.39, 0.82), metallic=0.04, roughness=0.36, coat=0.08)
    mat_li_2c = make_material("Li2cOrange", (0.93, 0.42, 0.06), metallic=0.04, roughness=0.36, coat=0.08)
    mat_li_2b = make_material("Li2bGreen", (0.09, 0.56, 0.21), metallic=0.04, roughness=0.36, coat=0.08)

    mat_oct = make_material(
        "MnO6Poly",
        (0.42, 0.014, 0.33),
        metallic=0.0,
        roughness=0.055,
        coat=0.78,
        coat_roughness=0.025,
        specular=0.58,
        alpha=0.46,
        transmission=0.0,
        ior=1.64,
    )
    mat_edge = make_material("OctEdge", (0.16, 0.005, 0.13), metallic=0.22, roughness=0.20, coat=0.45)

    base_sphere = make_sphere_mesh("BaseSphere", radius=1.0, subdivisions=4)
    mesh_by_mat = {"_base": base_sphere}
    edge_cyl = make_unit_cylinder_mesh("EdgeCyl", radius=1.0, segments=16)
    edge_cyl.materials.append(mat_edge)

    avec, bvec, cvec, unit_atoms = build_c2m_unit_cell()

    mn_list = []
    li_list = []
    o_pool = []

    center_pts = []
    for ia in range(-2, 5):
        for ib in range(-4, 7):
            for ic in range(-1, 4):
                for sp, (fx, fy, fz) in unit_atoms:
                    fa = ia + fx
                    fb = ib + fy
                    fc = ic + fz
                    pos = avec * fa + bvec * fb + cvec * fc
                    if sp == "O_4i" or sp == "O_8j":
                        o_pool.append(pos)
                    elif sp == "Mn":
                        if -0.45 <= fa <= 2.85 and -1.85 <= fb <= 4.35 and -0.05 <= fc <= 2.05:
                            mn_list.append(pos)
                            if -0.05 <= fa <= 2.45 and -0.65 <= fb <= 3.15:
                                center_pts.append(pos)
                    else:
                        if -0.45 <= fa <= 2.85 and -1.85 <= fb <= 4.35 and -0.05 <= fc <= 2.05:
                            li_list.append((sp, pos))
                            if -0.05 <= fa <= 2.45 and -0.65 <= fb <= 3.15:
                                center_pts.append(pos)

    o_rendered = []

    for mpos in mn_list:
        dists = sorted([((opos - mpos).length, opos) for opos in o_pool], key=lambda t: t[0])
        nbrs = [t[1] for t in dists[:6] if t[0] < 2.35]
        if len(nbrs) == 6:
            bm_oct = bmesh.new()
            bverts = [bm_oct.verts.new(v) for v in nbrs]
            bmesh.ops.convex_hull(bm_oct, input=bverts)
            bm_oct.edges.ensure_lookup_table()
            for e in bm_oct.edges:
                spawn_cylinder(col, edge_cyl, e.verts[0].co, e.verts[1].co, radius=0.040)
            for v_o in nbrs:
                spawn_cylinder(col, edge_cyl, mpos, v_o, radius=0.035)
            for f in bm_oct.faces:
                f.smooth = False

            oct_m = bpy.data.meshes.new("MnO6")
            bm_oct.to_mesh(oct_m)
            bm_oct.free()
            oct_m.materials.append(mat_oct)
            oct_obj = bpy.data.objects.new("MnO6_Obj", oct_m)
            bev = oct_obj.modifiers.new("GlassBevel", type="BEVEL")
            bev.width = 0.032
            bev.segments = 3
            bev.harden_normals = False
            col.objects.link(oct_obj)

            for v in nbrs:
                if not any((v - ov).length < 0.05 for ov in o_rendered):
                    o_rendered.append(v)

    for mpos in mn_list:
        spawn_sphere(col, mesh_by_mat, mpos, mat_mn, scale=0.41)

    for opos in o_rendered:
        spawn_sphere(col, mesh_by_mat, opos, mat_o, scale=0.33)

    for sp, lpos in li_list:
        if sp == "Li_4h":
            mat = mat_li_4h
        elif sp == "Li_2c":
            mat = mat_li_2c
        else:
            mat = mat_li_2b
        spawn_sphere(col, mesh_by_mat, lpos, mat, scale=0.50)

    cxs = [p.x for p in center_pts]
    cys = [p.y for p in center_pts]
    czs = [p.z for p in center_pts]
    center = Vector(((min(cxs) + max(cxs)) * 0.5, (min(cys) + max(cys)) * 0.5, (min(czs) + max(czs)) * 0.5))

    def area(name, offset, energy, size_x, size_y=None, color=(1.0, 1.0, 1.0)):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        if size_y is not None:
            ldata.shape = "RECTANGLE"
            ldata.size = size_x
            ldata.size_y = size_y
        else:
            ldata.size = size_x
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = center + Vector(offset)
        lobj.rotation_euler = (center - lobj.location).normalized().to_track_quat("-Z", "Y").to_euler()
        col.objects.link(lobj)

    # Off-axis key sun + narrow grazing strip rim lights:
    # Avoids camera-to-face mirror normal (-x, +y, +z) so flat octahedral faces NEVER wash out white,
    # while beveled glass edges catch crisp jewel-like specular glints across the entire slab!
    sun_data = bpy.data.lights.new("SunLight", type="SUN")
    sun_data.energy = 3.1
    sun_data.angle = math.radians(4.0)
    sun_data.color = (1.0, 0.96, 0.90)
    sun_obj = bpy.data.objects.new("SunLight", sun_data)
    sun_dir = Vector((0.65, -0.95, 1.25)).normalized()
    sun_obj.location = center + sun_dir * 30.0
    sun_obj.rotation_euler = (center - sun_obj.location).normalized().to_track_quat("-Z", "Y").to_euler()
    col.objects.link(sun_obj)

    # Even diffuse fill from front-side & bottom bounce so internal Li/Mn atoms stay vivid and colorful
    area("FrontFill", (18.0, -20.0, 8.0), energy=1150, size_x=18.0, color=(0.96, 0.98, 1.0))
    area("WarmBounce", (14.0, 14.0, -14.0), energy=750, size_x=16.0, color=(1.0, 0.95, 0.89))
    # Narrow grazing strip lights positioned laterally & overhead (away from flat-face mirror reflection!)
    area("EdgeStripRight", (6.0, 25.0, 18.0), energy=3200, size_x=4.2, size_y=18.0, color=(0.98, 0.96, 1.0))
    area("EdgeStripLeft", (4.0, -25.0, 20.0), energy=2600, size_x=4.0, size_y=16.0, color=(0.95, 0.97, 1.0))
    area("TopCrownRim", (10.0, 4.0, 27.0), energy=2400, size_x=6.0, size_y=16.0, color=(1.0, 0.98, 1.0))

    cam_dir = Vector((0.88, -0.36, 0.31)).normalized()
    cam_dist = 33.5
    cdata = bpy.data.cameras.new("Camera")
    cdata.sensor_fit = "VERTICAL"
    cdata.sensor_height = 36.0
    cdata.lens = 56.0
    cdata.dof.use_dof = True
    cdata.dof.focus_distance = cam_dist - 0.8
    cdata.dof.aperture_fstop = 3.2
    cobj = bpy.data.objects.new("Camera", cdata)
    cobj.location = center + cam_dir * cam_dist
    cobj.rotation_euler = (center - cobj.location).normalized().to_track_quat("-Z", "Y").to_euler()
    col.objects.link(cobj)
    bpy.context.scene.camera = cobj

    bpy.context.scene.render.filepath = OUT_Q3
    bpy.ops.render.render(write_still=True)
    print("LI2MNO3_WIDE_4_3_DONE")


if __name__ == "__main__":
    render_li2mno3()
