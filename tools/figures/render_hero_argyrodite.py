import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Euler

from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
BUILD_DIR = REPO_ROOT / "tools" / "_build" / "renders"
OUT_ARG = str(BUILD_DIR / "home_argyrodite_wide.png")


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_render(samples=128, res_x=1200, res_y=900):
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
    scene.cycles.max_bounces = 10
    scene.cycles.diffuse_bounces = 4
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 16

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
    scene.view_settings.exposure = 0.04

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.90, 0.93, 0.98, 1.0)
        bg.inputs["Strength"].default_value = 0.30


def make_material(name, color, metallic=0.04, roughness=0.30, coat=0.14, coat_roughness=0.03, specular=0.52):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    for s_name in ("Specular IOR Level", "Specular"):
        if s_name in bsdf.inputs:
            bsdf.inputs[s_name].default_value = specular
    for coat_name in ("Coat Weight", "Clearcoat"):
        if coat_name in bsdf.inputs:
            bsdf.inputs[coat_name].default_value = coat
    for cr_name in ("Coat Roughness", "Clearcoat Roughness"):
        if cr_name in bsdf.inputs:
            bsdf.inputs[cr_name].default_value = coat_roughness
    return mat


def make_sphere_mesh(name, subdivisions=3):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def make_cyl_mesh(name, segments=10):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=False, cap_tris=False, segments=segments, radius1=1.0, radius2=1.0, depth=1.0)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def spawn_sphere(col, mesh_by_mat, loc, mat, scale):
    if mat.name not in mesh_by_mat:
        m = mesh_by_mat["_base"].copy()
        m.materials.append(mat)
        mesh_by_mat[mat.name] = m
    obj = bpy.data.objects.new("Atom", mesh_by_mat[mat.name])
    obj.location = loc
    obj.scale = (scale, scale, scale)
    col.objects.link(obj)


def spawn_cyl(col, cyl_mesh, p1, p2, radius):
    v1, v2 = Vector(p1), Vector(p2)
    diff = v2 - v1
    if diff.length < 1e-4:
        return
    obj = bpy.data.objects.new("Bond", cyl_mesh)
    obj.location = (v1 + v2) * 0.5
    obj.rotation_euler = diff.normalized().to_track_quat("Z", "Y").to_euler()
    obj.scale = (radius, radius, diff.length)
    col.objects.link(obj)


def spawn_ps_cluster(col, mesh_by_mat, cyl_bond, mat_p, mat_s, center, rot_euler, kind="dimer", scale=0.52, rng=None):
    """
    Spawns authentic melted PxSy clusters (PS4 tetrahedra, P2S6/P2S7 corner-sharing dimers, and P3S9 rings/cages)
    matching the exact dispersed reactive melt morphology in the uploaded Chem. Eng. J. 2026 snapshot!
    """
    t_dirs = [
        Vector((1, 1, 1)).normalized(),
        Vector((1, -1, -1)).normalized(),
        Vector((-1, 1, -1)).normalized(),
        Vector((-1, -1, 1)).normalized(),
    ]
    rmat = rot_euler.to_matrix()

    if kind == "monomer":
        spawn_sphere(col, mesh_by_mat, center, mat_p, scale=0.25)
        for d in t_dirs:
            sp = center + (rmat @ d) * (1.28 * scale)
            spawn_sphere(col, mesh_by_mat, sp, mat_s, scale=0.27)
            spawn_cyl(col, cyl_bond, center, sp, radius=0.044)
    elif kind == "dimer":
        # P2S7^4- corner-sharing double tetrahedron
        ax = rmat @ Vector((1, 0, 0))
        s_bridge = center
        p1 = center - ax * (1.12 * scale)
        p2 = center + ax * (1.12 * scale)
        spawn_sphere(col, mesh_by_mat, s_bridge, mat_s, scale=0.27)
        spawn_sphere(col, mesh_by_mat, p1, mat_p, scale=0.25)
        spawn_sphere(col, mesh_by_mat, p2, mat_p, scale=0.25)
        spawn_cyl(col, cyl_bond, p1, s_bridge, radius=0.042)
        spawn_cyl(col, cyl_bond, p2, s_bridge, radius=0.042)
        for sign, pp in ((-1, p1), (1, p2)):
            for k_ang in (0, 1, 2):
                ang = k_ang * 2.094 + (0.5 if sign > 0 else 0.0)
                perp = rmat @ Vector((0.42 * sign, 0.90 * math.cos(ang), 0.90 * math.sin(ang))).normalized()
                sp = pp + perp * (1.24 * scale)
                spawn_sphere(col, mesh_by_mat, sp, mat_s, scale=0.27)
                spawn_cyl(col, cyl_bond, pp, sp, radius=0.042)
    else:
        # P4S10 cage / open ring oligomer
        p_pts = [center + (rmat @ d) * (1.22 * scale) for d in t_dirs]
        for pp in p_pts:
            spawn_sphere(col, mesh_by_mat, pp, mat_p, scale=0.25)
        for d, pp in zip(t_dirs, p_pts):
            sp_term = pp + (rmat @ d) * (0.96 * scale)
            spawn_sphere(col, mesh_by_mat, sp_term, mat_s, scale=0.27)
            spawn_cyl(col, cyl_bond, pp, sp_term, radius=0.042)
        for i in range(4):
            for j in range(i + 1, 4):
                if rng is not None and rng.random() < 0.25:
                    continue
                mid_dir = (t_dirs[i] + t_dirs[j]).normalized()
                sp_br = center + (rmat @ mid_dir) * (1.62 * scale)
                spawn_sphere(col, mesh_by_mat, sp_br, mat_s, scale=0.26)
                spawn_cyl(col, cyl_bond, p_pts[i], sp_br, radius=0.040)
                spawn_cyl(col, cyl_bond, p_pts[j], sp_br, radius=0.040)


def render_synthesis_like_uploaded():
    """
    Matches the exact morphology & composition of the newly uploaded snapshot (media_1795796611370_b35c1af6.png),
    WITHOUT the wireframe unit-cell box and ZOOMED IN in native 4:3 widescreen so clusters fill all borders!
    """
    clear_scene()
    os.makedirs(os.path.dirname(OUT_ARG), exist_ok=True)
    setup_render(samples=128, res_x=1200, res_y=900)
    col = bpy.context.scene.collection
    rng = random.Random(202705)

    mat_li = make_material("LiCreamWhite", (0.96, 0.97, 0.96), metallic=0.03, roughness=0.26, coat=0.18, specular=0.55)
    mat_s_cryst = make_material("SulfurCrystYellow", (0.90, 0.74, 0.04), metallic=0.04, roughness=0.30, coat=0.12)
    mat_s_melt = make_material("SulfurMeltGold", (0.86, 0.68, 0.03), metallic=0.05, roughness=0.30, coat=0.16)
    mat_p = make_material("PhosVividOrange", (0.97, 0.30, 0.02), metallic=0.05, roughness=0.28, coat=0.18)
    mat_bond = make_material("PSBond", (0.76, 0.50, 0.04), metallic=0.12, roughness=0.30, coat=0.15)

    base_sphere = make_sphere_mesh("BaseSphere", subdivisions=3)
    mesh_by_mat = {"_base": base_sphere}
    cyl_bond = make_cyl_mesh("CylBond", segments=10)
    cyl_bond.materials.append(mat_bond)

    # 1. Bottom-Left: Thermally Jostled Diamond/Octahedral Li2S Nanocrystal
    oct_center = Vector((-4.25, 0.0, -1.55))
    a_step = 0.59
    n_max = 8
    oct_rot = Euler((math.radians(5), math.radians(-4), math.radians(39)), "XYZ").to_matrix()
    contact_normal = Vector((0.76, -0.10, 0.64)).normalized()

    for ix in range(-n_max, n_max + 1):
        for iy in range(-n_max, n_max + 1):
            for iz in range(-n_max, n_max + 1):
                l1 = abs(ix) + abs(iy) + abs(iz)
                if l1 > n_max:
                    continue
                local_p = Vector((ix, iy, iz)) * a_step
                wp = oct_center + (oct_rot @ local_p)
                is_li = ((ix + iy + iz) % 2 == 0)

                # Slight natural MD thermal vibration (slightly stronger on outermost surface layer like the photo!)
                amp = 0.11 if l1 == n_max else 0.035
                jit = Vector((rng.uniform(-amp, amp), rng.uniform(-amp, amp), rng.uniform(-amp, amp)))

                rel = wp - oct_center
                if l1 >= n_max - 1 and rel.dot(contact_normal) > 1.95 and rng.random() < 0.22:
                    spawn_sphere(col, mesh_by_mat, wp + jit, mat_p if rng.random() < 0.4 else mat_s_melt, scale=0.26)
                else:
                    if is_li:
                        spawn_sphere(col, mesh_by_mat, wp + jit, mat_li, scale=0.31)
                    else:
                        spawn_sphere(col, mesh_by_mat, wp + jit, mat_s_cryst, scale=0.23)

    # 2. Dispersed & Interconnected Melted PxSy Network + Wetting Clusters + Outer Satellite Clusters
    #    Directly matching the spatial distribution of media_1795796611370_b35c1af6.png and filling the edges!
    placed = []

    def try_place_cluster(pos, kind="dimer", scale=0.50, min_sep=1.25):
        if (pos - oct_center).length < 3.45:
            return False
        if any((pos - p).length < min_sep for p in placed):
            return False
        rot = Euler((rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28)), "XYZ")
        spawn_ps_cluster(col, mesh_by_mat, cyl_bond, mat_p, mat_s_melt, pos, rot, kind=kind, scale=scale, rng=rng)
        placed.append(pos)
        return True

    # (a) Surface-adhering clusters wetting upper-right face, top tip, left tip, and bottom of Li2S (exact photo!)
    wet_anchors = [
        Vector((-2.6, -0.4, 2.3)),
        Vector((-1.5, 0.3, 1.4)),
        Vector((-0.8, -0.5, 0.2)),
        Vector((-0.8, 0.6, -0.9)),
        Vector((-4.3, -0.2, 3.2)),    # top apex cap
        Vector((-7.8, 0.1, -0.8)),    # far-left edge cluster
        Vector((-8.4, -0.2, -2.6)),   # lower-left edge cluster
        Vector((-7.4, 0.2, 1.4)),     # upper-left satellite near crystal
        Vector((-6.2, -0.1, 3.9)),    # upper-left floating dimer
        Vector((-5.2, 0.3, 6.1)),     # top-left corner cluster
        Vector((-3.4, -0.2, -5.8)),   # bottom satellite below crystal
        Vector((-9.4, 0.1, 3.4)),     # wide-left upper cluster
        Vector((-9.6, -0.3, -0.4)),   # wide-left mid cluster
        Vector((-9.2, 0.2, -4.6)),    # wide-left lower cluster
        Vector((-7.8, -0.1, 5.8)),    # wide-left top corner
    ]
    for wa in wet_anchors:
        rot = Euler((rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28)), "XYZ")
        knd = "monomer" if wa.x < -5.8 or wa.z < -5.0 else "dimer"
        spawn_ps_cluster(col, mesh_by_mat, cyl_bond, mat_p, mat_s_melt, wa, rot, kind=knd, scale=0.48, rng=rng)
        placed.append(wa)

    # (b) Rich upper arch, central reaction web, left/right wings filling out to the 4:3 frame borders!
    region_boxes = [
        # Upper arch (x in [-3.4, +6.6], z in [+2.4, +6.8])
        (44, (-3.4, 6.6), (-2.2, 2.2), (2.4, 6.8)),
        # Central-right main web (x in [-1.0, +7.8], z in [-2.8, +2.8])
        (50, (-1.0, 7.8), (-2.2, 2.2), (-2.8, 2.8)),
        # Lower-right & bottom-center branched clusters (x in [-1.2, +8.2], z in [-6.8, -2.2])
        (42, (-1.2, 8.2), (-2.2, 2.2), (-6.8, -2.2)),
        # Left wing margin clusters (x in [-10.6, -5.6], z in [-6.5, +6.5])
        (28, (-10.6, -5.6), (-2.0, 2.0), (-6.5, 6.5)),
        # Right wing margin clusters (x in [+6.8, +11.0], z in [-6.5, +6.5])
        (32, (6.8, 11.0), (-2.2, 2.2), (-6.5, 6.5)),
    ]
    kinds = ["cage", "dimer", "dimer", "monomer"]
    for count, xr, yr, zr in region_boxes:
        attempts = 0
        added = 0
        while added < count and attempts < count * 8:
            attempts += 1
            px = rng.uniform(*xr)
            py = rng.uniform(*yr)
            pz = rng.uniform(*zr)
            knd = kinds[rng.randrange(len(kinds))]
            if try_place_cluster(Vector((px, py, pz)), kind=knd, scale=rng.uniform(0.46, 0.54), min_sep=1.32):
                added += 1

    center = Vector((0.20, 0.0, -0.05))

    def area(name, offset, energy, sx, sy=None, color=(1.0, 1.0, 1.0)):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        if sy is not None:
            ldata.shape = "RECTANGLE"
            ldata.size = sx
            ldata.size_y = sy
        else:
            ldata.size = sx
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = center + Vector(offset)
        lobj.rotation_euler = (center - lobj.location).normalized().to_track_quat("-Z", "Y").to_euler()
        col.objects.link(lobj)

    sun_data = bpy.data.lights.new("SunKey", type="SUN")
    sun_data.energy = 3.1
    sun_data.angle = math.radians(4.0)
    sun_data.color = (1.0, 0.98, 0.93)
    sun_obj = bpy.data.objects.new("SunKey", sun_data)
    sun_dir = Vector((-0.55, -1.05, 1.15)).normalized()
    sun_obj.location = center + sun_dir * 38.0
    sun_obj.rotation_euler = (center - sun_obj.location).normalized().to_track_quat("-Z", "Y").to_euler()
    col.objects.link(sun_obj)

    area("FrontSoft", (14.0, -26.0, 10.0), energy=1450, sx=22.0, color=(0.97, 0.99, 1.0))
    area("LeftRim", (-22.0, -10.0, 16.0), energy=2300, sx=8.0, sy=18.0, color=(1.0, 0.99, 1.0))
    area("BottomBounce", (0.0, -18.0, -16.0), energy=880, sx=20.0, color=(1.0, 0.97, 0.91))

    # Zoomed in ('조금 확대해서 가장자리 여백을 채워') so the clusters fill the square tile edge-to-edge like Q1 & Q2!
    cam_dir = Vector((0.10, -0.985, 0.13)).normalized()
    cam_dist = 23.6
    cdata = bpy.data.cameras.new("Camera")
    cdata.sensor_fit = "VERTICAL"
    cdata.sensor_height = 36.0
    cdata.lens = 58.0
    cdata.dof.use_dof = True
    cdata.dof.focus_distance = cam_dist - 0.3
    cdata.dof.aperture_fstop = 3.6
    cobj = bpy.data.objects.new("Camera", cdata)
    cobj.location = center + cam_dir * cam_dist
    cobj.rotation_euler = (center - cobj.location).normalized().to_track_quat("-Z", "Y").to_euler()
    col.objects.link(cobj)
    bpy.context.scene.camera = cobj

    bpy.context.scene.render.filepath = OUT_ARG
    bpy.ops.render.render(write_still=True)
    print("MLIP_WIDE_4_3_DONE")


if __name__ == "__main__":
    render_synthesis_like_uploaded()
