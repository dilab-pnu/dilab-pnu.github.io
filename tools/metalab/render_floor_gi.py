import bpy

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = "CYCLES"

prefs = bpy.context.preferences.addons["cycles"].preferences
try:
    prefs.compute_device_type = "CUDA"
    prefs.get_devices()
    for d in prefs.devices:
        d.use = True
    scene.cycles.device = "GPU"
except Exception:
    scene.cycles.device = "CPU"

scene.cycles.samples = 44
scene.cycles.use_denoising = True
# Exact 14.4 : 48.0 aspect ratio (3 : 10 -> 720 x 2400)
scene.render.resolution_x = 720
scene.render.resolution_y = 2400
scene.view_settings.view_transform = "AgX"
scene.view_settings.exposure = 0.55

ROOM_W = 14.4
ROOM_D = 48.0
z_to_ybl = lambda wz: -wz

mat_floor = bpy.data.materials.new("FloorMat")
mat_floor.use_nodes = True
nt = mat_floor.node_tree
nt.nodes.clear()
out = nt.nodes.new("ShaderNodeOutputMaterial")
bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
bsdf.inputs["Roughness"].default_value = 0.65
nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])

tex_coord = nt.nodes.new("ShaderNodeTexCoord")
brick = nt.nodes.new("ShaderNodeTexBrick")
brick.offset = 0.0
brick.inputs["Brick Width"].default_value = 1.2
brick.inputs["Row Height"].default_value = 1.2
brick.inputs["Scale"].default_value = 1.0
brick.inputs["Mortar Size"].default_value = 0.018
brick.inputs["Mortar Smooth"].default_value = 0.4
brick.inputs["Color1"].default_value = (0.89, 0.915, 0.94, 1.0)
brick.inputs["Color2"].default_value = (0.86, 0.89, 0.925, 1.0)
brick.inputs["Mortar"].default_value = (0.71, 0.75, 0.81, 1.0)
nt.links.new(tex_coord.outputs["Object"], brick.inputs["Vector"])
nt.links.new(brick.outputs["Color"], bsdf.inputs["Base Color"])

bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0, 0, 0))
fl = bpy.context.active_object
fl.scale = (ROOM_W, ROOM_D, 1.0)
bpy.ops.object.transform_apply(scale=True)
fl.data.materials.append(mat_floor)

def add_rug(cx, wz, w, d, col, z_h=0.006):
    m = bpy.data.materials.new("Rug")
    m.use_nodes = True
    m.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (*col, 1.0)
    m.node_tree.nodes["Principled BSDF"].inputs["Roughness"].default_value = 0.88
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx, z_to_ybl(wz), z_h))
    r = bpy.context.active_object
    r.scale = (w, d, 0.008)
    r.data.materials.append(m)

# Starting Room (Alumni Hall of Fame Foyer: z = +14.4 to +23.8) royal slate-navy gallery runner
add_rug(0.0, 19.1, 4.6, 8.6, (0.78, 0.82, 0.89), 0.005)
add_rug(0.0, 19.1, 4.3, 8.3, (0.83, 0.86, 0.92), 0.007)

# Metallic Hangar Door Threshold Strip at z = +14.2 + yellow/slate safety threshold lines
add_rug(0.0, 14.2, ROOM_W, 0.56, (0.62, 0.67, 0.74), 0.008)
add_rug(0.0, 14.62, 4.8, 0.12, (0.85, 0.68, 0.16), 0.009)

# Main Lab Corridor central runner (z = +13.4 down to -17.2)
add_rug(0.0, -1.9, 2.7, 30.6, (0.81, 0.85, 0.90), 0.004)
add_rug(-1.42, -1.9, 0.09, 30.6, (0.55, 0.66, 0.80), 0.006)
add_rug(1.42, -1.9, 0.09, 30.6, (0.55, 0.66, 0.80), 0.006)

# Lounge rug (+9.8) & PI Sanctuary rug (-20.4)
add_rug(4.4, 9.8, 3.6, 3.6, (0.78, 0.84, 0.83), 0.006)
add_rug(0.0, -20.4, 5.8, 4.2, (0.76, 0.81, 0.88), 0.006)

mat_occ = bpy.data.materials.new("OccMat")
mat_occ.use_nodes = True
mat_occ.node_tree.nodes["Principled BSDF"].inputs["Base Color"].default_value = (0.85, 0.88, 0.92, 1.0)

def add_occluder(cx, wz, cz, sx, sy, sz):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(cx, z_to_ybl(wz), cz))
    o = bpy.context.active_object
    o.scale = (sx, sy, sz)
    o.visible_camera = False
    o.data.materials.append(mat_occ)

# Elevated tabletops & partition wall lintel for soft GI contact shadows
add_occluder(-4.75, 14.2, 2.5, 4.9, 0.28, 0.25)
add_occluder(4.75, 14.2, 2.5, 4.9, 0.28, 0.25)
add_occluder(4.4, 9.8, 0.85, 1.0, 2.3, 0.08)    # 01 Lounge
add_occluder(-4.4, 3.4, 0.85, 0.95, 1.1, 0.08)   # Cobot Arm
add_occluder(4.4, 3.2, 0.85, 1.02, 2.45, 0.08)   # 02 Battery
add_occluder(-5.9, -4.2, 2.1, 1.5, 5.3, 0.12)    # 04 HPC
add_occluder(4.2, -4.2, 0.85, 1.8, 1.8, 0.08)    # 03 Crystal
add_occluder(4.4, -12.4, 0.85, 1.0, 2.4, 0.08)   # 05 LLM
add_occluder(0.0, -20.4, 0.85, 2.4, 1.05, 0.08)  # 06 PI Office

world = bpy.data.worlds.new("LabWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes["Background"]
bg.inputs["Color"].default_value = (0.88, 0.91, 0.96, 1.0)
bg.inputs["Strength"].default_value = 0.85

def add_area_light(x, wz, z_h, size_x, size_y, energy, rgb):
    ld = bpy.data.lights.new("AreaL", type="AREA")
    ld.shape = "RECTANGLE"
    ld.size = size_x
    ld.size_y = size_y
    ld.energy = energy
    ld.color = rgb
    lo = bpy.data.objects.new("AreaLObj", ld)
    scene.collection.objects.link(lo)
    lo.location = (x, z_to_ybl(wz), z_h)

# Warm gallery lights in Alumni Foyer (+21, +17) + crisp studio LEDs along Main Lab Corridor
add_area_light(0.0, 20.8, 5.0, 5.2, 3.8, 65.0, (1.0, 0.98, 0.92))
add_area_light(0.0, 16.8, 5.0, 5.2, 3.8, 65.0, (1.0, 0.98, 0.92))
for wz in [10.5, 4.0, -2.5, -9.0, -15.5, -21.0]:
    add_area_light(0.0, wz, 5.0, 4.8, 3.8, 65.0, (0.98, 0.99, 1.0))

add_area_light(-4.3, -4.2, 1.8, 2.2, 5.0, 28.0, (0.28, 0.72, 1.0))
add_area_light(4.2, -4.2, 1.5, 2.4, 2.4, 22.0, (0.35, 0.78, 1.0))

cam_data = bpy.data.cameras.new("OrthoCam")
cam_data.type = "ORTHO"
cam_data.ortho_scale = ROOM_D
cam_obj = bpy.data.objects.new("OrthoCamObj", cam_data)
scene.collection.objects.link(cam_obj)
cam_obj.location = (0, 0, 14.0)
scene.camera = cam_obj

from pathlib import Path
out_file = str(Path(__file__).resolve().parents[2] / "assets" / "pg_floor_gi.jpg")
scene.render.image_settings.file_format = "JPEG"
scene.render.image_settings.quality = 94
scene.render.filepath = out_file
bpy.ops.render.render(write_still=True)
print("Baked Foyer + Hangar Door + Corridor GI Floor:", out_file)
