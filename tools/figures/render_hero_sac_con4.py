import math
import os
import bpy
import bmesh
from mathutils import Vector

from pathlib import Path
REPO_ROOT = Path(__file__).resolve().parents[2]
BUILD_DIR = REPO_ROOT / "tools" / "_build" / "renders"
OUT_SAC = str(BUILD_DIR / "home_sac_wide.png")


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
    scene.view_settings.exposure = -0.02

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    bg = world.node_tree.nodes.get("Background")
    if bg:
        bg.inputs["Color"].default_value = (0.88, 0.91, 0.96, 1.0)
        bg.inputs["Strength"].default_value = 0.24


def make_material(
    name,
    color,
    metallic=0.10,
    roughness=0.28,
    coat=0.25,
    coat_roughness=0.03,
    specular=0.55,
    emission_color=None,
    emission_strength=0.0,
):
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
    if emission_color is not None and emission_strength > 0.0:
        for em_name in ("Emission Color", "Emission"):
            if em_name in bsdf.inputs:
                bsdf.inputs[em_name].default_value = (*emission_color, 1.0)
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def make_radial_glow_disc(col, radius=2.35, z=-0.12):
    """Creates a smooth Gaussian radial luminescence halo centered behind the single Co atom."""
    mesh = bpy.data.meshes.new("MetalHaloMesh")
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=2, y_segments=2, size=radius)
    bm.to_mesh(mesh)
    bm.free()

    mat = bpy.data.materials.new("MetalHaloMat")
    nt = mat.node_tree
    nt.nodes.clear()

    out_node = nt.nodes.new("ShaderNodeOutputMaterial")
    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    emit = nt.nodes.new("ShaderNodeEmission")
    emit.inputs["Color"].default_value = (0.14, 0.36, 1.0, 1.0)
    emit.inputs["Strength"].default_value = 1.65

    tex_coord = nt.nodes.new("ShaderNodeTexCoord")
    # Object coordinates run [-radius, +radius]; normalize distance from origin (0,0,0)
    vec_len = nt.nodes.new("ShaderNodeVectorMath")
    vec_len.operation = "LENGTH"
    nt.links.new(tex_coord.outputs["Object"], vec_len.inputs[0])

    div_node = nt.nodes.new("ShaderNodeMath")
    div_node.operation = "DIVIDE"
    div_node.inputs[1].default_value = radius
    nt.links.new(vec_len.outputs["Value"], div_node.inputs[0])

    # Smooth Gaussian-like falloff: alpha = 0.42 * max(0, 1 - r^2)^2.4
    sq_node = nt.nodes.new("ShaderNodeMath")
    sq_node.operation = "POWER"
    sq_node.inputs[1].default_value = 2.0
    nt.links.new(div_node.outputs["Value"], sq_node.inputs[0])

    inv_node = nt.nodes.new("ShaderNodeMath")
    inv_node.operation = "SUBTRACT"
    inv_node.inputs[0].default_value = 1.0
    inv_node.use_clamp = True
    nt.links.new(sq_node.outputs["Value"], inv_node.inputs[1])

    pow_node = nt.nodes.new("ShaderNodeMath")
    pow_node.operation = "POWER"
    pow_node.inputs[1].default_value = 2.6
    nt.links.new(inv_node.outputs["Value"], pow_node.inputs[0])

    mul_node = nt.nodes.new("ShaderNodeMath")
    mul_node.operation = "MULTIPLY"
    mul_node.inputs[1].default_value = 0.46
    nt.links.new(pow_node.outputs["Value"], mul_node.inputs[0])

    nt.links.new(mul_node.outputs["Value"], mix_sh.inputs["Fac"])
    nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[1])
    nt.links.new(emit.outputs["Emission"], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs["Shader"], out_node.inputs["Surface"])

    mesh.materials.append(mat)
    obj = bpy.data.objects.new("MetalHalo", mesh)
    obj.location = Vector((0.0, 0.0, z))
    col.objects.link(obj)


def make_sphere_mesh(name, subdivisions=4):
    mesh = bpy.data.meshes.new(name)
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=1.0)
    for f in bm.faces:
        f.smooth = True
    bm.to_mesh(mesh)
    bm.free()
    return mesh


def make_cyl_mesh(name, segments=20):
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
    return obj


def spawn_cyl(col, cyl_by_mat, base_cyl, p1, p2, mat, radius):
    v1, v2 = Vector(p1), Vector(p2)
    diff = v2 - v1
    if diff.length < 1e-4:
        return
    if mat.name not in cyl_by_mat:
        cm = base_cyl.copy()
        cm.materials.append(mat)
        cyl_by_mat[mat.name] = cm
    obj = bpy.data.objects.new("Bond", cyl_by_mat[mat.name])
    obj.location = (v1 + v2) * 0.5
    obj.rotation_euler = diff.normalized().to_track_quat("Z", "Y").to_euler()
    obj.scale = (radius, radius, diff.length)
    col.objects.link(obj)


def spawn_bicolor_bond(col, cyl_by_mat, base_cyl, p1, p2, mat1, mat2, radius, split=0.5):
    v1, v2 = Vector(p1), Vector(p2)
    if mat1.name == mat2.name:
        spawn_cyl(col, cyl_by_mat, base_cyl, v1, v2, mat1, radius)
        return
    vmid = v1.lerp(v2, split)
    spawn_cyl(col, cyl_by_mat, base_cyl, v1, vmid, mat1, radius)
    spawn_cyl(col, cyl_by_mat, base_cyl, vmid, v2, mat2, radius)


def build_exact_nanoscale_sac_structure():
    """
    Exact D2h-symmetric planar Co-N4 defect graphene supercell matching DI Lab's uploaded figure
    (Nanoscale 2026 #83: Yewon Yang, Soyun Lee, and Joonhee Kang*).
    Coordinates extracted directly in Angstroms (outer C-C = 1.42 A).
    """
    # Quadrant I (x >= 0, y >= 0) atomic positions in Angstroms
    n_q1 = [(1.33, 1.19)]
    c_q1 = [
        (3.52, 0.00),
        (4.96, 0.00),
        (2.81, 1.26),
        (5.71, 1.25),
        (0.72, 2.49),
        (3.54, 2.48),
        (4.96, 2.49),
        (1.41, 3.72),
        (2.81, 3.72),
        (5.71, 3.69),
        (3.58, 4.91),
        (4.96, 4.97),
        (2.83, 6.01),
        (5.62, 6.01),
        (7.13, 1.25),
        (7.84, 0.00),
        (7.86, 2.48),
        (7.13, 3.71),
        (7.88, 4.94),
        (7.13, 6.04),
    ]
    h_q1 = [
        (0.86, 4.67),  # inner cavity C-H attached to (1.41, 3.72)
        (1.74, 6.01),  # top/bottom edge horizontal C-H attached to (2.83, 6.01)
    ]

    atoms = [("Co", Vector((0.0, 0.0, 0.0)))]

    def add_sym(elem, q_list):
        for qx, qy in q_list:
            sx_opts = [0.0] if abs(qx) < 1e-3 else [-qx, qx]
            sy_opts = [0.0] if abs(qy) < 1e-3 else [-qy, qy]
            for x in sx_opts:
                for y in sy_opts:
                    p = Vector((x, y, 0.0))
                    if not any((p - q).length < 0.08 for _, q in atoms):
                        atoms.append((elem, p))

    add_sym("N", n_q1)
    add_sym("C", c_q1)
    add_sym("H", h_q1)

    # Periodic boundary outgoing half-bond stubs extending cleanly past 4:3 frame edge (±9.00, ±6.70)
    box_x = 9.00
    box_y = 6.70
    stubs = []
    for elem, p in atoms:
        if elem == "C":
            if abs(abs(p.x) - 7.86) < 0.12:
                sgn_x = 1.0 if p.x > 0 else -1.0
                stubs.append((p, Vector((sgn_x * box_x, p.y, 0.0))))
            if (abs(abs(p.y) - 6.01) < 0.12 or abs(abs(p.y) - 6.04) < 0.12) and (
                abs(abs(p.x) - 2.83) < 0.15 or abs(abs(p.x) - 5.62) < 0.15 or abs(abs(p.x) - 7.13) < 0.15
            ):
                sgn_y = 1.0 if p.y > 0 else -1.0
                dx_out = 0.42 if p.x > 0 else -0.42
                stubs.append((p, Vector((p.x - dx_out, sgn_y * box_y, 0.0))))

    return atoms, stubs


def render_sac():
    clear_scene()
    os.makedirs(os.path.dirname(OUT_SAC), exist_ok=True)
    setup_render(samples=128, res_x=1200, res_y=900)
    col = bpy.context.scene.collection

    # 1. Materials:
    # Carbon = bright warm cream-ivory-yellow matching the bright Li2S region of Q3 (diagonal color symmetry!);
    # Co = deep royal indigo-blue with subtle glow; N = bright ice-sky blue; H = crisp cool porcelain white!
    mat_c = make_material("CarbonBrightIvory", (0.95, 0.93, 0.62), metallic=0.03, roughness=0.28, coat=0.20, specular=0.50)
    mat_n = make_material("NitrogenSky", (0.34, 0.65, 0.95), metallic=0.06, roughness=0.24, coat=0.35, specular=0.58)
    mat_h = make_material("HydrogenWhite", (0.92, 0.95, 1.00), metallic=0.02, roughness=0.20, coat=0.28, specular=0.55)

    # Central Metal (Co): Deep saturated royal sapphire-indigo blue + subtle internal luminescence + spotlight sheen!
    mat_co = make_material(
        "CobaltRoyalGlow",
        (0.018, 0.042, 0.56),
        metallic=0.14,
        roughness=0.13,
        coat=1.0,
        coat_roughness=0.012,
        specular=0.90,
        emission_color=(0.04, 0.11, 0.92),
        emission_strength=0.22,
    )

    # Soft feathered radial luminescence aura right behind the central Co atom
    make_radial_glow_disc(col, radius=2.45, z=-0.15)

    base_sphere = make_sphere_mesh("BaseSphere", subdivisions=4)
    mesh_by_mat = {"_base": base_sphere}
    base_cyl = make_cyl_mesh("BaseCyl", segments=20)
    cyl_by_mat = {}

    atoms, stubs = build_exact_nanoscale_sac_structure()

    radii = {"Co": 0.66, "N": 0.39, "C": 0.37, "H": 0.22}
    mats = {"Co": mat_co, "N": mat_n, "C": mat_c, "H": mat_h}

    for elem, pos in atoms:
        spawn_sphere(col, mesh_by_mat, pos, mats[elem], radii[elem])

    # Spawn two-tone bicolored chemical bonds matching VESTA / uploaded photo!
    n_atoms = len(atoms)
    for i in range(n_atoms):
        e1, p1 = atoms[i]
        for j in range(i + 1, n_atoms):
            e2, p2 = atoms[j]
            d = (p2 - p1).length
            pair = {e1, e2}
            if pair == {"Co", "N"} and d < 2.15:
                # Split slightly past Co's larger sphere radius so both royal-blue & sky-blue halves look balanced!
                split = 0.56 if e1 == "Co" else 0.44
                spawn_bicolor_bond(col, cyl_by_mat, base_cyl, p1, p2, mats[e1], mats[e2], radius=0.098, split=split)
            elif pair == {"N", "C"} and d < 1.75:
                spawn_bicolor_bond(col, cyl_by_mat, base_cyl, p1, p2, mats[e1], mats[e2], radius=0.090, split=0.50)
            elif pair == {"C", "C"} and d < 1.75:
                spawn_cyl(col, cyl_by_mat, base_cyl, p1, p2, mat_c, radius=0.090)
            elif pair == {"C", "H"} and d < 1.35:
                split = 0.54 if e1 == "C" else 0.46
                spawn_bicolor_bond(col, cyl_by_mat, base_cyl, p1, p2, mats[e1], mats[e2], radius=0.068, split=split)

    # Periodic edge bond stubs
    for p_from, p_to in stubs:
        spawn_cyl(col, cyl_by_mat, base_cyl, p_from, p_to, mat_c, radius=0.090)

    # 2. Studio Lighting + Dedicated Focused Pin-Spotlight on the Central Co Metal Atom!
    # Broad gentle key light from top-left (matching the upper-left specular dot on every sphere in the photo!)
    key_data = bpy.data.lights.new("TopLeftKey", type="AREA")
    key_data.energy = 1360
    key_data.size = 16.0
    key_data.color = (1.0, 0.995, 0.98)
    key_obj = bpy.data.objects.new("TopLeftKey", key_data)
    key_obj.location = Vector((-9.5, 9.5, 18.0))
    key_obj.rotation_euler = (Vector((0.0, 0.0, 0.0)) - key_obj.location).normalized().to_track_quat("-Z", "Y").to_euler()
    col.objects.link(key_obj)

    fill_data = bpy.data.lights.new("SoftFill", type="AREA")
    fill_data.energy = 780
    fill_data.size = 20.0
    fill_data.color = (0.95, 0.97, 1.0)
    fill_obj = bpy.data.objects.new("SoftFill", fill_data)
    fill_obj.location = Vector((8.0, -9.0, 18.0))
    fill_obj.rotation_euler = (Vector((0.0, 0.0, 0.0)) - fill_obj.location).normalized().to_track_quat("-Z", "Y").to_euler()
    col.objects.link(fill_obj)

    # Dedicated Center Pin-Spotlight aimed directly at the Co single atom (0, 0, 0)!
    spot_data = bpy.data.lights.new("MetalPinSpot", type="SPOT")
    spot_data.energy = 1850
    spot_data.spot_size = math.radians(17.0)
    spot_data.spot_blend = 0.68
    spot_data.shadow_soft_size = 0.45
    spot_data.color = (0.92, 0.96, 1.0)
    spot_obj = bpy.data.objects.new("MetalPinSpot", spot_data)
    spot_obj.location = Vector((-2.2, 2.2, 11.5))
    spot_obj.rotation_euler = (Vector((0.0, 0.0, 0.0)) - spot_obj.location).normalized().to_track_quat("-Z", "Y").to_euler()
    col.objects.link(spot_obj)

    # 3. True 2D Planar Top-Down Orthographic Camera (native 4:3 width = 16.96, height = 12.72)!
    cdata = bpy.data.cameras.new("Camera")
    cdata.type = "ORTHO"
    cdata.sensor_fit = "VERTICAL"
    cdata.ortho_scale = 12.72
    cobj = bpy.data.objects.new("Camera", cdata)
    cobj.location = Vector((0.0, 0.0, 20.0))
    cobj.rotation_euler = (0.0, 0.0, 0.0)
    col.objects.link(cobj)
    bpy.context.scene.camera = cobj

    bpy.context.scene.render.filepath = OUT_SAC
    bpy.ops.render.render(write_still=True)
    print("SAC_WIDE_4_3_DONE")


if __name__ == "__main__":
    render_sac()
