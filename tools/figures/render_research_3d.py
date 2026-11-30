import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Euler, Matrix

from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
OUT_DIR = str(REPO_ROOT / "tools" / "_build" / "renders")
os.makedirs(OUT_DIR, exist_ok=True)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def setup_render(res_x, res_y, samples=72, ortho_scale=10.0, cam_loc=(10, -14, 7.5), target=(0, 0, 0), exposure=0.05):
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
    scene.cycles.max_bounces = 8
    scene.cycles.diffuse_bounces = 3
    scene.cycles.glossy_bounces = 4
    scene.cycles.transparent_max_bounces = 16
    scene.cycles.transmission_bounces = 8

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
    scene.view_settings.exposure = exposure

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.94, 0.96, 0.99, 1.0)
        bg.inputs["Strength"].default_value = 0.42

    col = scene.collection
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = ortho_scale
    cam_obj = bpy.data.objects.new("Cam", cam_data)
    col.objects.link(cam_obj)
    cam_obj.location = Vector(cam_loc)
    direction = Vector(target) - cam_obj.location
    cam_obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam_obj

    # 3-point crisp studio lighting
    def add_area(name, loc, energy, size, color=(1.0, 1.0, 1.0)):
        ldata = bpy.data.lights.new(name, type="AREA")
        ldata.energy = energy
        ldata.size = size
        ldata.color = color
        lobj = bpy.data.objects.new(name, ldata)
        lobj.location = Vector(loc)
        lobj.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
        col.objects.link(lobj)

    add_area("KeyLight", (12, -14, 14), 1600, 10, (1.0, 0.99, 0.97))
    add_area("FillLight", (-14, -8, 6), 550, 14, (0.85, 0.92, 1.0))
    add_area("RimLight", (2, 15, 11), 850, 10, (0.95, 0.97, 1.0))
    return scene, col


def make_mat(name, color, metallic=0.05, roughness=0.28, coat=0.2, alpha=1.0, emission=None, em_str=0.0):
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Alpha" in bsdf.inputs:
        bsdf.inputs["Alpha"].default_value = alpha
    for s_name in ("Specular IOR Level", "Specular"):
        if s_name in bsdf.inputs:
            bsdf.inputs[s_name].default_value = 0.52
    for coat_name in ("Coat Weight", "Clearcoat"):
        if coat_name in bsdf.inputs:
            bsdf.inputs[coat_name].default_value = coat
    if emission is not None and em_str > 0.0:
        for em_name in ("Emission Color", "Emission"):
            if em_name in bsdf.inputs:
                bsdf.inputs[em_name].default_value = (*emission, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = em_str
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


def make_cyl_mesh(name, segments=12):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, cap_tris=False, segments=segments, radius1=1.0, radius2=1.0, depth=1.0)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def spawn_sphere(col, mesh_by_mat, loc, mat, radius):
    if mat.name not in mesh_by_mat:
        m = mesh_by_mat["_base"].copy()
        m.materials.append(mat)
        mesh_by_mat[mat.name] = m
    obj = bpy.data.objects.new("Atom", mesh_by_mat[mat.name])
    obj.location = Vector(loc)
    obj.scale = (radius, radius, radius)
    col.objects.link(obj)
    return obj


def spawn_cyl(col, cyl_by_mat, p1, p2, mat, radius):
    v1, v2 = Vector(p1), Vector(p2)
    diff = v2 - v1
    if diff.length < 1e-4:
        return None
    if mat.name not in cyl_by_mat:
        m = cyl_by_mat["_base"].copy()
        m.materials.append(mat)
        cyl_by_mat[mat.name] = m
    obj = bpy.data.objects.new("Bond", cyl_by_mat[mat.name])
    obj.location = (v1 + v2) * 0.5
    obj.rotation_euler = diff.normalized().to_track_quat("Z", "Y").to_euler()
    obj.scale = (radius, radius, diff.length)
    col.objects.link(obj)
    return obj


def spawn_polyhedron(col, center, vertices, face_mat, edge_mat, edge_cyl_cache, edge_r=0.025):
    pts = [Vector(v) for v in vertices]
    c = Vector(center)
    mesh = bpy.data.meshes.new("Poly")
    bm = bmesh.new()
    verts = [bm.verts.new(p) for p in pts]
    try:
        res = bmesh.ops.convex_hull(bm, input=verts)
    except Exception:
        bm.free()
        return
    for f in bm.faces:
        f.smooth = False
    bm.to_mesh(mesh)
    bm.free()
    mesh.materials.append(face_mat)
    obj = bpy.data.objects.new("PolyObj", mesh)
    col.objects.link(obj)

    # Crisp polyhedron edges
    n = len(pts)
    for i in range(n):
        for j in range(i + 1, n):
            if n == 4 or (pts[i] - c).normalized().dot((pts[j] - c).normalized()) > -0.35:
                spawn_cyl(col, edge_cyl_cache, pts[i], pts[j], edge_mat, edge_r)


def spawn_unit_cell_box(col, cyl_cache, mat, v_origin, va, vb, vc, radius=0.032):
    o = Vector(v_origin)
    a, b, c = Vector(va), Vector(vb), Vector(vc)
    corners = [
        o,
        o + a,
        o + b,
        o + a + b,
        o + c,
        o + a + c,
        o + b + c,
        o + a + b + c,
    ]
    edges = [
        (0, 1), (0, 2), (1, 3), (2, 3),
        (4, 5), (4, 6), (5, 7), (6, 7),
        (0, 4), (1, 5), (2, 6), (3, 7),
    ]
    for i, j in edges:
        spawn_cyl(col, cyl_cache, corners[i], corners[j], mat, radius)


def get_argyrodite_sites():
    """F-43m Argyrodite Li6.5P0.5Ge0.5S5Cl stylized fractional sites for crisp crystallography render."""
    # P/Ge tetrahedral 4b sites in FCC unit cell
    fcc_shifts = [(0, 0, 0), (0, 0.5, 0.5), (0.5, 0, 0.5), (0.5, 0.5, 0)]
    tet_sites = []
    cl_sites = []
    for sx, sy, sz in fcc_shifts:
        tet_sites.append(((sx + 0.5) % 1.0, (sy + 0.5) % 1.0, (sz + 0.5) % 1.0))
        cl_sites.append((sx, sy, sz))

    # Add edge-centered duplicates inside [0, 1]^3 for visual completeness without clutter
    tet_vis = []
    for x, y, z in tet_sites:
        tet_vis.append((x, y, z))
    cl_vis = [
        (0, 0, 0), (1, 0, 0), (0, 1, 0), (0, 0, 1),
        (1, 1, 0), (1, 0, 1), (0, 1, 1), (1, 1, 1),
        (0.5, 0.5, 0), (0.5, 0.5, 1), (0.5, 0, 0.5), (0.5, 1, 0.5), (0, 0.5, 0.5), (1, 0.5, 0.5),
    ]

    # Li cage sites around (0.25, 0.25, 0.25) type cavities
    li_sites = []
    for cx, cy, cz in [(0.25, 0.25, 0.25), (0.75, 0.75, 0.25), (0.75, 0.25, 0.75), (0.25, 0.75, 0.75),
                       (0.75, 0.75, 0.75), (0.25, 0.25, 0.75), (0.25, 0.75, 0.25), (0.75, 0.25, 0.25)]:
        for dx, dy, dz in [(0.08, 0.08, 0.02), (-0.08, -0.08, 0.02), (0.08, -0.02, -0.08), (-0.02, 0.08, -0.08)]:
            li_sites.append((cx + dx, cy + dy, cz + dz))
    return tet_vis, cl_vis, li_sites


def render_flow_trajectory():
    """Render t=0.0, t=0.5, t=1.0 crystal generation frames for Area 02."""
    tet_vis, cl_vis, li_vis = get_argyrodite_sites()
    t_dirs = [
        Vector((1, 1, 1)).normalized(),
        Vector((1, -1, -1)).normalized(),
        Vector((-1, 1, -1)).normalized(),
        Vector((-1, -1, 1)).normalized(),
    ]

    for step_idx, (fname, t_val, skew, jitter_amp) in enumerate([
        ("flow_t0.png", 0.0, (0.34, 0.22, -0.18), 0.72),
        ("flow_t1.png", 0.5, (0.14, 0.08, -0.06), 0.22),
        ("flow_t2.png", 1.0, (0.0, 0.0, 0.0), 0.0),
    ]):
        clear_scene()
        scene, col = setup_render(720, 720, samples=72, ortho_scale=8.4, cam_loc=(9.5, -12.5, 6.2), target=(0, 0, 0))
        rng = random.Random(101 + step_idx)

        sphere_cache = {"_base": make_sphere_mesh("S", 3)}
        cyl_cache = {"_base": make_cyl_mesh("C", 12)}

        mat_wire = make_mat("CellWire", (0.12, 0.19, 0.30), metallic=0.2, roughness=0.4)
        mat_li = make_mat("LiGreen", (0.28, 0.78, 0.42), metallic=0.04, roughness=0.25, coat=0.25)
        mat_s = make_mat("Sulfur", (0.92, 0.76, 0.08), metallic=0.04, roughness=0.28, coat=0.18)
        mat_cl = make_mat("Chlorine", (0.08, 0.62, 0.26), metallic=0.05, roughness=0.26, coat=0.22)
        mat_p = make_mat("Phos", (0.48, 0.32, 0.86), metallic=0.05, roughness=0.25, coat=0.22)
        mat_ge = make_mat("GeTeal", (0.04, 0.58, 0.68), metallic=0.08, roughness=0.24, coat=0.25)
        mat_poly_p = make_mat("PolyP", (0.55, 0.42, 0.92), metallic=0.02, roughness=0.2, coat=0.3, alpha=0.52)
        mat_poly_ge = make_mat("PolyGe", (0.06, 0.68, 0.76), metallic=0.02, roughness=0.2, coat=0.3, alpha=0.52)
        mat_edge = make_mat("PolyEdge", (0.18, 0.24, 0.36), metallic=0.2, roughness=0.35)
        mat_gnn = make_mat("GNNEdge", (0.02, 0.52, 0.90), metallic=0.0, roughness=0.2, emission=(0.05, 0.62, 0.96), em_str=1.2)

        L = 4.35
        va = Vector((L, L * skew[2], L * skew[1] * 0.5))
        vb = Vector((L * skew[0], L, L * skew[2] * 0.5))
        vc = Vector((L * skew[1] * 0.4, L * skew[0] * 0.3, L))
        origin = -0.5 * (va + vb + vc)

        spawn_unit_cell_box(col, cyl_cache, mat_wire, origin, va, vb, vc, radius=0.036)

        def to_world(frac):
            f = Vector(frac)
            j = Vector((rng.uniform(-1, 1), rng.uniform(-1, 1), rng.uniform(-1, 1))) * jitter_amp
            return origin + f.x * va + f.y * vb + f.z * vc + j

        tet_centers = []
        for idx, frac in enumerate(tet_vis):
            w = to_world(frac)
            is_ge = idx % 2 == 1
            spawn_sphere(col, sphere_cache, w, mat_ge if is_ge else mat_p, 0.25)
            tet_centers.append((w, is_ge))
            if t_val >= 0.45:
                s_pts = []
                for d in t_dirs:
                    sp = w + d * (0.86 if t_val > 0.8 else 0.86 + rng.uniform(-0.15, 0.15))
                    spawn_sphere(col, sphere_cache, sp, mat_s, 0.24)
                    s_pts.append(sp)
                    if t_val == 0.5:
                        spawn_cyl(col, cyl_cache, w, sp, mat_gnn, 0.028)
                if t_val > 0.85:
                    spawn_polyhedron(col, w, s_pts, mat_poly_ge if is_ge else mat_poly_p, mat_edge, cyl_cache, edge_r=0.022)
            else:
                for d in t_dirs:
                    sp = w + d * 0.95 + Vector((rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4), rng.uniform(-0.4, 0.4)))
                    spawn_sphere(col, sphere_cache, sp, mat_s, 0.23)

        if t_val == 0.5:
            # Show message-passing GNN graph edges between close tet centers
            for i in range(len(tet_centers)):
                for j in range(i + 1, len(tet_centers)):
                    spawn_cyl(col, cyl_cache, tet_centers[i][0], tet_centers[j][0], mat_gnn, 0.032)

        for frac in cl_vis:
            spawn_sphere(col, sphere_cache, to_world(frac), mat_cl, 0.24)

        for k, frac in enumerate(li_vis):
            if k % 2 == 0 or t_val < 0.8:
                spawn_sphere(col, sphere_cache, to_world(frac), mat_li, 0.17)

        scene.render.filepath = os.path.join(OUT_DIR, fname)
        bpy.ops.render.render(write_still=True)


def render_mlip_pathway():
    """Render Li6.5P0.5Ge0.5S5Cl supercell + 3D Li+ cage-to-cage percolation tubes for Area 03."""
    clear_scene()
    scene, col = setup_render(1100, 900, samples=80, ortho_scale=10.6, cam_loc=(11.5, -14.5, 6.8), target=(0, 0, 0))

    sphere_cache = {"_base": make_sphere_mesh("S", 3)}
    cyl_cache = {"_base": make_cyl_mesh("C", 14)}

    mat_wire = make_mat("CellWire", (0.14, 0.20, 0.30), metallic=0.2, roughness=0.35)
    mat_li = make_mat("LiSky", (0.04, 0.65, 0.95), metallic=0.05, roughness=0.22, coat=0.35, emission=(0.02, 0.55, 0.92), em_str=0.45)
    mat_tube_a = make_mat("PathCyan", (0.02, 0.68, 0.96), metallic=0.04, roughness=0.22, coat=0.35, alpha=0.82, emission=(0.04, 0.68, 0.96), em_str=0.75)
    mat_tube_b = make_mat("PathAmber", (0.95, 0.52, 0.08), metallic=0.04, roughness=0.22, coat=0.35, alpha=0.78, emission=(0.95, 0.50, 0.08), em_str=0.55)
    mat_s = make_mat("Sulfur", (0.90, 0.75, 0.12), metallic=0.04, roughness=0.30, coat=0.14)
    mat_cl = make_mat("Chlorine", (0.10, 0.62, 0.30), metallic=0.05, roughness=0.28, coat=0.18)
    mat_p = make_mat("Phos", (0.48, 0.34, 0.86), metallic=0.05, roughness=0.25)
    mat_ge = make_mat("GeTeal", (0.05, 0.58, 0.68), metallic=0.08, roughness=0.25)
    mat_poly_p = make_mat("PolyP", (0.56, 0.44, 0.92), metallic=0.02, roughness=0.2, coat=0.25, alpha=0.42)
    mat_poly_ge = make_mat("PolyGe", (0.08, 0.70, 0.78), metallic=0.02, roughness=0.2, coat=0.25, alpha=0.42)
    mat_edge = make_mat("PolyEdge", (0.20, 0.26, 0.38), metallic=0.2, roughness=0.35)

    # 2 x 1 x 1 supercell
    L = 3.55
    va = Vector((L * 2.0, 0, 0))
    vb = Vector((0, L, 0))
    vc = Vector((0, 0, L))
    origin = -0.5 * (va + vb + vc)
    spawn_unit_cell_box(col, cyl_cache, mat_wire, origin, va, vb, vc, radius=0.032)

    t_dirs = [
        Vector((1, 1, 1)).normalized(),
        Vector((1, -1, -1)).normalized(),
        Vector((-1, 1, -1)).normalized(),
        Vector((-1, -1, 1)).normalized(),
    ]
    fcc = [(0, 0, 0), (0, 0.5, 0.5), (0.5, 0, 0.5), (0.5, 0.5, 0)]

    for cell_x in (0, 1):
        base_o = origin + Vector((cell_x * L, 0, 0))
        for idx, (sx, sy, sz) in enumerate(fcc):
            # Tetrahedra at (sx+0.5)%1
            fx, fy, fz = (sx + 0.5) % 1.0, (sy + 0.5) % 1.0, (sz + 0.5) % 1.0
            w = base_o + Vector((fx * L, fy * L, fz * L))
            is_ge = (idx + cell_x) % 2 == 1
            spawn_sphere(col, sphere_cache, w, mat_ge if is_ge else mat_p, 0.18)
            s_pts = []
            for d in t_dirs:
                sp = w + d * 0.70
                spawn_sphere(col, sphere_cache, sp, mat_s, 0.17)
                s_pts.append(sp)
            spawn_polyhedron(col, w, s_pts, mat_poly_ge if is_ge else mat_poly_p, mat_edge, cyl_cache, edge_r=0.016)
            # Cl ion
            wc = base_o + Vector((sx * L, sy * L, sz * L))
            spawn_sphere(col, sphere_cache, wc, mat_cl, 0.20)

    # 3D continuous Li+ cage-to-cage percolation network ribbons (smooth Bezier curves)
    cage_centers = [
        origin + Vector((x * L, y * L, z * L))
        for x in (0.25, 0.75, 1.25, 1.75)
        for y in (0.25, 0.75)
        for z in (0.25, 0.75)
    ]

    rng = random.Random(303)
    for k, cpos in enumerate(cage_centers):
        # Li+ cage ring ions (4 around each cage)
        for ang_i in range(4):
            a = ang_i * math.pi * 0.5 + 0.4
            lp = cpos + Vector((math.cos(a) * 0.46, math.sin(a) * 0.46, (1 if ang_i % 2 == 0 else -1) * 0.34))
            spawn_sphere(col, sphere_cache, lp, mat_li, 0.145)

    def add_curve_tube(name, pts, mat, bevel_r=0.078):
        curve_data = bpy.data.curves.new(name, type="CURVE")
        curve_data.dimensions = "3D"
        curve_data.resolution_u = 16
        curve_data.bevel_depth = bevel_r
        curve_data.bevel_resolution = 4
        sp = curve_data.splines.new("NURBS")
        sp.points.add(len(pts) - 1)
        for i, p in enumerate(pts):
            sp.points[i].co = (p.x, p.y, p.z, 1.0)
        sp.use_endpoint_u = True
        curve_data.materials.append(mat)
        obj = bpy.data.objects.new(name, curve_data)
        col.objects.link(obj)

    # Create interconnected intra-cage & inter-cage hopping channels across both unit cells
    for i in range(len(cage_centers)):
        for j in range(i + 1, len(cage_centers)):
            d = (cage_centers[i] - cage_centers[j]).length
            if abs(d - L * 0.5) < 0.15:
                mid = (cage_centers[i] + cage_centers[j]) * 0.5
                wiggle = Vector((rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22), rng.uniform(-0.22, 0.22)))
                m_use = mat_tube_a if (i + j) % 3 != 0 else mat_tube_b
                add_curve_tube(f"Hop_{i}_{j}", [cage_centers[i], mid + wiggle, cage_centers[j]], m_use, bevel_r=0.068)

    scene.render.filepath = os.path.join(OUT_DIR, "mlip_pathway.png")
    bpy.ops.render.render(write_still=True)


def render_sub1_polymer():
    """Render clean 1200x900 3D Crystalline Polymer Lamellae in periodic box (replaces blurry research_03)."""
    clear_scene()
    scene, col = setup_render(1200, 900, samples=72, ortho_scale=11.0, cam_loc=(11.5, -13.0, 5.2), target=(0, 0, 0))
    # Pure white background composited later, film_transparent=True
    sphere_cache = {"_base": make_sphere_mesh("S", 2)}
    cyl_cache = {"_base": make_cyl_mesh("C", 10)}

    mat_wire = make_mat("BoxEdge", (0.12, 0.16, 0.24), metallic=0.1, roughness=0.45)
    bx, by, bz = 5.4, 4.6, 5.2
    origin = Vector((-bx * 0.5, -by * 0.5, -bz * 0.5))
    spawn_unit_cell_box(col, cyl_cache, mat_wire, origin, (bx, 0, 0), (0, by, 0), (0, 0, bz), radius=0.028)

    # Create rainbow crystallographic gradient materials left-to-right across the lamellae
    n_palette = 9
    pal_mats = []
    # Scientific jet/turbo-inspired clean palette: deep indigo -> blue -> cyan -> green -> amber -> crimson
    pal_rgb = [
        (0.24, 0.18, 0.72),
        (0.14, 0.36, 0.88),
        (0.06, 0.58, 0.90),
        (0.05, 0.74, 0.72),
        (0.14, 0.76, 0.40),
        (0.56, 0.78, 0.16),
        (0.92, 0.68, 0.08),
        (0.92, 0.42, 0.08),
        (0.80, 0.16, 0.14),
    ]
    for idx, rgb in enumerate(pal_rgb):
        pal_mats.append(make_mat(f"PolyC{idx}", rgb, metallic=0.04, roughness=0.30, coat=0.16))

    rng = random.Random(404)
    n_layers = 9
    for lz in range(n_layers):
        z = origin.z + 0.36 + (lz / (n_layers - 1)) * (bz - 0.72)
        for ry in range(5):
            y = origin.y + 0.42 + (ry / 4.0) * (by - 0.84)
            # Tightly packed crystalline monomer chain along x
            n_beads = 24
            for kx in range(n_beads):
                u = (kx + 0.5) / n_beads
                x = origin.x + 0.28 + u * (bx - 0.56)
                # Subtle crystalline zigzag
                zz = z + (0.045 if kx % 2 == 0 else -0.045) + rng.uniform(-0.015, 0.015)
                yy = y + rng.uniform(-0.015, 0.015)
                # Color progresses smoothly along x with subtle z-shift
                c_idx = min(n_palette - 1, max(0, int((u * 0.88 + (lz / n_layers) * 0.12) * n_palette)))
                spawn_sphere(col, sphere_cache, (x, yy, zz), pal_mats[c_idx], 0.135)

    scene.render.filepath = os.path.join(OUT_DIR, "sub1_polymer.png")
    bpy.ops.render.render(write_still=True)


def render_sub2_synthesis():
    """Render 1200x900 Synthesis Nucleation Dynamics in periodic box (replaces blurry research_04)."""
    clear_scene()
    scene, col = setup_render(1200, 900, samples=72, ortho_scale=11.4, cam_loc=(11.0, -13.2, 5.6), target=(0, 0, 0))
    sphere_cache = {"_base": make_sphere_mesh("S", 2)}
    cyl_cache = {"_base": make_cyl_mesh("C", 10)}
    rng = random.Random(505)

    mat_wire = make_mat("BoxEdge", (0.12, 0.16, 0.24), metallic=0.1, roughness=0.45)
    bx, by, bz = 5.8, 5.2, 5.4
    origin = Vector((-bx * 0.5, -by * 0.5, -bz * 0.5))
    spawn_unit_cell_box(col, cyl_cache, mat_wire, origin, (bx, 0, 0), (0, by, 0), (0, 0, bz), radius=0.030)

    mat_li = make_mat("LiWhite", (0.94, 0.96, 0.96), metallic=0.02, roughness=0.28, coat=0.18)
    mat_sc = make_mat("SGray", (0.72, 0.78, 0.22), metallic=0.04, roughness=0.30, coat=0.12)
    mat_sm = make_mat("SMelt", (0.88, 0.70, 0.05), metallic=0.05, roughness=0.30, coat=0.15)
    mat_p = make_mat("POrange", (0.96, 0.34, 0.04), metallic=0.05, roughness=0.28, coat=0.18)

    # Two faceted octahedral Li2S nanoparticles in lower half
    for oct_c, rot_deg, n_max in [
        (Vector((-1.35, -0.45, -1.05)), (6, -5, 38), 6),
        (Vector((1.30, 0.35, -1.15)), (-4, 8, 22), 5),
    ]:
        rmat = Euler([math.radians(a) for a in rot_deg], "XYZ").to_matrix()
        step = 0.22
        for ix in range(-n_max, n_max + 1):
            for iy in range(-n_max, n_max + 1):
                for iz in range(-n_max, n_max + 1):
                    if abs(ix) + abs(iy) + abs(iz) > n_max:
                        continue
                    wp = oct_c + rmat @ (Vector((ix, iy, iz)) * step)
                    jit = Vector((rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02), rng.uniform(-0.02, 0.02)))
                    is_li = (ix + iy + iz) % 2 == 0
                    spawn_sphere(col, sphere_cache, wp + jit, mat_li if is_li else mat_sc, 0.115 if is_li else 0.095)

    # Disordered PxSy precursor melt clusters in upper & bridge region
    t_dirs = [Vector((1, 1, 1)).normalized(), Vector((1, -1, -1)).normalized(), Vector((-1, 1, -1)).normalized(), Vector((-1, -1, 1)).normalized()]
    placed = []
    for _ in range(130):
        px = rng.uniform(-2.4, 2.4)
        py = rng.uniform(-2.1, 2.1)
        pz = rng.uniform(-0.7, 2.25)
        pos = Vector((px, py, pz))
        if (pos - Vector((-1.35, -0.45, -1.05))).length < 1.38 or (pos - Vector((1.30, 0.35, -1.15))).length < 1.22:
            continue
        if any((pos - q).length < 0.56 for q in placed):
            continue
        placed.append(pos)
        rot = Euler((rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28))).to_matrix()
        spawn_sphere(col, sphere_cache, pos, mat_p, 0.105)
        for d in t_dirs:
            sp = pos + (rot @ d) * 0.28
            spawn_sphere(col, sphere_cache, sp, mat_sm, 0.112)
            spawn_cyl(col, cyl_cache, pos, sp, mat_p, 0.025)

    scene.render.filepath = os.path.join(OUT_DIR, "sub2_synthesis.png")
    bpy.ops.render.render(write_still=True)


def render_sub3_solvation():
    """Render 1200x900 Electrolyte Solvation Structure MD box (replaces blurry research_05)."""
    clear_scene()
    scene, col = setup_render(1200, 900, samples=72, ortho_scale=10.4, cam_loc=(10.5, -12.8, 5.4), target=(0, 0, 0))
    sphere_cache = {"_base": make_sphere_mesh("S", 3)}
    cyl_cache = {"_base": make_cyl_mesh("C", 10)}
    rng = random.Random(606)

    mat_wire = make_mat("BoxEdge", (0.12, 0.16, 0.24), metallic=0.1, roughness=0.45)
    bx, by, bz = 5.0, 5.0, 5.0
    origin = Vector((-bx * 0.5, -by * 0.5, -bz * 0.5))
    spawn_unit_cell_box(col, cyl_cache, mat_wire, origin, (bx, 0, 0), (0, by, 0), (0, 0, bz), radius=0.028)

    mat_li = make_mat("LiViolet", (0.58, 0.26, 0.88), metallic=0.05, roughness=0.22, coat=0.28)
    mat_c = make_mat("Carbon", (0.34, 0.37, 0.42), metallic=0.04, roughness=0.30, coat=0.12)
    mat_o = make_mat("Oxygen", (0.86, 0.14, 0.16), metallic=0.04, roughness=0.25, coat=0.20)
    mat_h = make_mat("Hydrogen", (0.95, 0.96, 0.98), metallic=0.0, roughness=0.28, coat=0.10)
    mat_n = make_mat("Nitrogen", (0.18, 0.46, 0.92), metallic=0.04, roughness=0.26, coat=0.18)
    mat_s = make_mat("Sulfur", (0.88, 0.72, 0.08), metallic=0.04, roughness=0.28, coat=0.15)
    mat_f = make_mat("Fluorine", (0.28, 0.78, 0.86), metallic=0.04, roughness=0.24, coat=0.20)
    mat_bond = make_mat("MolBond", (0.48, 0.52, 0.58), metallic=0.08, roughness=0.35)

    def add_mol_atom(p, mat, r):
        spawn_sphere(col, sphere_cache, p, mat, r)

    def add_mol_bond(p1, p2, r=0.036):
        spawn_cyl(col, cyl_cache, p1, p2, mat_bond, r)

    def spawn_carbonate(center, rot_e):
        rmat = rot_e.to_matrix()
        # 5-membered ring carbonate + carbonyl O
        pts_ring = [
            Vector((0.0, 0.36, 0.0)),   # C=O
            Vector((0.32, 0.10, 0.0)),  # O1
            Vector((0.22, -0.28, 0.05)), # CH2
            Vector((-0.22, -0.28, -0.05)), # CH2
            Vector((-0.32, 0.10, 0.0)),  # O2
        ]
        w_pts = [center + rmat @ p for p in pts_ring]
        o_carb = center + rmat @ Vector((0.0, 0.72, 0.0))
        add_mol_atom(w_pts[0], mat_c, 0.16)
        add_mol_atom(o_carb, mat_o, 0.165)
        add_mol_bond(w_pts[0], o_carb)
        ring_mats = [mat_c, mat_o, mat_c, mat_c, mat_o]
        for i in range(5):
            add_mol_atom(w_pts[i], ring_mats[i], 0.155)
            add_mol_bond(w_pts[i], w_pts[(i + 1) % 5])
        for ci in (2, 3):
            for sgn in (-1, 1):
                hp = w_pts[ci] + rmat @ Vector((0.12 * (1 if ci == 2 else -1), -0.14, 0.24 * sgn))
                add_mol_atom(hp, mat_h, 0.095)
                add_mol_bond(w_pts[ci], hp, 0.026)

    def spawn_fsi(center, rot_e):
        rmat = rot_e.to_matrix()
        pn = center
        ps1 = center + rmat @ Vector((-0.38, 0.10, 0.05))
        ps2 = center + rmat @ Vector((0.38, -0.10, -0.05))
        add_mol_atom(pn, mat_n, 0.165)
        add_mol_atom(ps1, mat_s, 0.19)
        add_mol_atom(ps2, mat_s, 0.19)
        add_mol_bond(pn, ps1)
        add_mol_bond(pn, ps2)
        for ps, sgn in ((ps1, -1), (ps2, 1)):
            for p_off, m_at in [
                (Vector((0.28 * sgn, 0.25, 0.12)), mat_o),
                (Vector((0.28 * sgn, -0.25, -0.12)), mat_o),
                (Vector((0.40 * sgn, 0.0, 0.26 * sgn)), mat_f),
            ]:
                ap = ps + rmat @ p_off
                add_mol_atom(ap, m_at, 0.15)
                add_mol_bond(ps, ap)

    # Place 6 solvated Li+ ions with coordinated FSI- and carbonate molecules
    li_coords = [
        Vector((-0.85, -0.65, 1.35)),
        Vector((1.05, 0.45, 0.85)),
        Vector((-1.15, 0.75, -0.75)),
        Vector((0.65, -0.95, -0.95)),
        Vector((0.15, 0.20, -0.15)),
        Vector((-0.35, -1.25, 0.20)),
    ]
    for lp in li_coords:
        spawn_sphere(col, sphere_cache, lp, mat_li, 0.30)

    for _ in range(18):
        pos = Vector((rng.uniform(-1.9, 1.9), rng.uniform(-1.9, 1.9), rng.uniform(-1.9, 1.9)))
        rot = Euler((rng.uniform(0, 6.28), rng.uniform(0, 6.28), rng.uniform(0, 6.28)))
        if rng.random() < 0.32:
            spawn_fsi(pos, rot)
        else:
            spawn_carbonate(pos, rot)

    scene.render.filepath = os.path.join(OUT_DIR, "sub3_solvation.png")
    bpy.ops.render.render(write_still=True)


def render_mno6_dft():
    """Render side-by-side 3D regular vs strained MnO6 octahedra for Area 04."""
    clear_scene()
    scene, col = setup_render(760, 420, samples=72, ortho_scale=7.6, cam_loc=(0, -10.5, 3.6), target=(0, 0, 0))
    sphere_cache = {"_base": make_sphere_mesh("S", 3)}
    cyl_cache = {"_base": make_cyl_mesh("C", 12)}

    mat_mn = make_mat("MnViolet", (0.30, 0.010, 0.24), metallic=0.08, roughness=0.24, coat=0.24)
    mat_o = make_mat("ORed", (0.86, 0.14, 0.16), metallic=0.04, roughness=0.24, coat=0.22)
    mat_poly_reg = make_mat("OctReg", (0.40, 0.015, 0.31), metallic=0.02, roughness=0.18, coat=0.35, alpha=0.52)
    mat_poly_str = make_mat("OctStr", (0.46, 0.025, 0.34), metallic=0.02, roughness=0.18, coat=0.35, alpha=0.52)
    mat_edge = make_mat("OctEdge", (0.18, 0.008, 0.14), metallic=0.2, roughness=0.30)

    rot = Euler((math.radians(14), math.radians(-10), math.radians(24))).to_matrix()

    # Left: Regular MnO6 octahedron
    c_left = Vector((-1.95, 0, 0))
    reg_dirs = [Vector((1, 0, 0)), Vector((-1, 0, 0)), Vector((0, 1, 0)), Vector((0, -1, 0)), Vector((0, 0, 1)), Vector((0, 0, -1))]
    spawn_sphere(col, sphere_cache, c_left, mat_mn, 0.34)
    pts_left = []
    for d in reg_dirs:
        p = c_left + (rot @ (d * 1.28))
        pts_left.append(p)
        spawn_sphere(col, sphere_cache, p, mat_o, 0.23)
    spawn_polyhedron(col, c_left, pts_left, mat_poly_reg, mat_edge, cyl_cache, edge_r=0.024)

    # Right: Jahn-Teller / Strain-distorted MnO6 octahedron (elongated z, sheared xy)
    c_right = Vector((1.95, 0, 0))
    str_dirs = [
        Vector((1.02, 0.10, 0.0)),
        Vector((-0.94, -0.08, 0.0)),
        Vector((0.08, 0.92, 0.0)),
        Vector((-0.10, -0.98, 0.0)),
        Vector((0.18, -0.10, 1.36)),
        Vector((-0.16, 0.08, -1.32)),
    ]
    spawn_sphere(col, sphere_cache, c_right, mat_mn, 0.34)
    pts_right = []
    for d in str_dirs:
        p = c_right + (rot @ (d * 1.18))
        pts_right.append(p)
        spawn_sphere(col, sphere_cache, p, mat_o, 0.23)
    spawn_polyhedron(col, c_right, pts_right, mat_poly_str, mat_edge, cyl_cache, edge_r=0.024)

    scene.render.filepath = os.path.join(OUT_DIR, "mno6_dft.png")
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    render_flow_trajectory()
    render_mlip_pathway()
    render_sub1_polymer()
    render_sub2_synthesis()
    render_sub3_solvation()
    render_mno6_dft()
    print("ALL BLENDER RENDERS DONE.")
