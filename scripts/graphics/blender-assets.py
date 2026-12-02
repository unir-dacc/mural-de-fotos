"""Deterministic pine geometry, render layers and GLB exports. Run inside Blender."""
import argparse
import json
import math
import random
import sys
import time
from pathlib import Path

import bpy
from mathutils import Vector

args = argparse.ArgumentParser()
args.add_argument("output", type=Path)
args.add_argument("--samples", type=int, required=True)
args.add_argument("--resolution", type=int, required=True)
args.add_argument("--frames", type=int, required=True)
args.add_argument("--seed", type=int, required=True)
args.add_argument("--part", choices=("all","models","still","loop","bake","header"), default="all")
args.add_argument("--texture-size", type=int, default=256)
args.add_argument("--no-denoise", action="store_true")
options = args.parse_args(sys.argv[sys.argv.index("--") + 1:])
out = options.output
out.mkdir(parents=True, exist_ok=True)
stats = {}


def material(name, color, roughness=.56, metallic=0, coat=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    shader = mat.node_tree.nodes.get("Principled BSDF")
    for key, value in {
        "Base Color": (*color, 1), "Roughness": roughness,
        "Metallic": metallic, "Coat Weight": coat,
    }.items():
        socket = shader.inputs.get(key) or shader.inputs.get({"Coat Weight":"Clearcoat"}.get(key,""))
        if socket is not None:
            socket.default_value = value
    return mat


def fresh_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = options.samples
    scene.cycles.seed = options.seed
    scene.cycles.max_bounces = 5
    scene.cycles.use_denoising = not options.no_denoise
    scene.cycles.denoiser = "OPENIMAGEDENOISE"
    if hasattr(scene.cycles, "use_gpu_denoising"):
        scene.cycles.use_gpu_denoising = False
    scene.render.film_transparent = True
    scene.render.image_settings.file_format = "PNG"
    scene.render.image_settings.color_mode = "RGBA"
    scene.world = bpy.data.worlds.new("Winter studio")
    scene.world.use_nodes = True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value = (.44, .55, .70, 1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value = .31
    if "AgX" in {item.name for item in scene.view_settings.bl_rna.properties["view_transform"].enum_items}:
        scene.view_settings.view_transform = "AgX"
    return scene


def export_coordinates(v):
    return (v[0], v[2], -v[1])


class Geometry:
    def __init__(self):
        self.vertices = []
        self.faces = []
        self.roots = []
        self.phases = []
        self.colors = []
        self.uvs = []

    def shape(self, vertices, faces, root, phase, color):
        offset = len(self.vertices)
        self.vertices.extend(vertices)
        self.faces.extend(tuple(i + offset for i in f) for f in faces)
        self.roots.extend([export_coordinates(root)] * len(vertices))
        self.phases.extend([phase] * len(vertices))
        self.colors.extend([(*color, 1)] * len(vertices))

    def tube(self, start, end, radius, tip, sides, root, phase, color):
        direction = (end - start).normalized()
        cross = direction.cross(Vector((0, 1, 0))).normalized()
        if cross.length < .01:
            cross = Vector((1, 0, 0))
        around = direction.cross(cross)
        ring = [cross * math.cos(i * math.tau / sides) + around * math.sin(i * math.tau / sides) for i in range(sides)]
        self.shape([start + n * radius for n in ring] + [end + n * tip for n in ring],
                   [(i, (i+1) % sides, (i+1) % sides+sides, i+sides) for i in range(sides)], root, phase, color)

    def needle(self, point, direction, axis, length, width, root, phase, color):
        end = point + direction * length
        flank = direction.cross(axis).normalized() * width
        center = point.lerp(end, .45)
        self.shape([point, center + flank, end, center - flank], [(0, 1, 2), (0, 2, 3)], root, phase, color)

    def card(self, base, tip, side, half_width, root, phase, color):
        offset = len(self.vertices)
        positions = [base-side*half_width, tip-side*half_width,
                     tip+side*half_width, base+side*half_width]
        self.shape(positions, [(0,1,2,3)], root, phase, color)
        self.uvs.extend([(0,0),(1,0),(1,1),(0,1)])
        assert len(self.uvs) == offset + 4

    def object(self, name, roughness, bark_uv=False):
        mesh = bpy.data.meshes.new(name)
        mesh.from_pydata(self.vertices, [], self.faces)
        mesh.update()
        if bark_uv:
            uv = mesh.uv_layers.new(name="Bark grain")
            for loop in mesh.loops:
                x,y,z = self.vertices[loop.vertex_index]
                uv.data[loop.index].uv = (math.atan2(y,x)/math.tau+.5, z)
        if self.uvs:
            uv = mesh.uv_layers.new(name="Branchlet atlas")
            for loop in mesh.loops:
                uv.data[loop.index].uv = self.uvs[loop.vertex_index]
        color = mesh.color_attributes.new(name="Canopy", type="FLOAT_COLOR", domain="POINT")
        color.data.foreach_set("color", [v for rgba in self.colors for v in rgba])
        mesh.attributes.new("_BRANCHROOT", "FLOAT_VECTOR", "POINT").data.foreach_set("vector", [v for xyz in self.roots for v in xyz])
        mesh.attributes.new("_BRANCHPHASE", "FLOAT", "POINT").data.foreach_set("value", self.phases)
        obj = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(obj)
        mat = material(name, (.8, .8, .8), roughness)
        nodes = mat.node_tree.nodes
        attribute = nodes.new("ShaderNodeVertexColor")
        attribute.layer_name = "Canopy"
        mat.node_tree.links.new(attribute.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
        mesh.materials.append(mat)
        return obj


def pine(density):
    wood, green, cards = Geometry(), Geometry(), Geometry()
    rng = random.Random(options.seed)
    bark = (.060, .037, .021)
    origin = Vector((0, 0, 0))
    anchors = []
    lights = []
    # Lower LODs use wider needles to preserve the projected coverage of the crown.
    needle_width = .0052 * (1 if density >= 24 else max(1, (14 / density)**.53))
    for n in range(15):
        h = n * .264
        start = Vector((.028*math.sin(h*2), .022*math.cos(h), h))
        end = Vector((.028*math.sin((h+.264)*2), .022*math.cos(h+.264), h+.264))
        wood.tube(start, end, .105*(1-n/16), .105*(1-(n+1)/16), 9, origin, 0, bark)
    for tier in range(17):
        t = tier / 17
        y = .38 + 3.43*t
        count = 7 - tier // 6
        for index in range(count):
            angle = index*math.tau/count + tier*2.399963 + rng.uniform(-.29, .29)
            forward = Vector((math.cos(angle), math.sin(angle), 0))
            side = Vector((-forward.y, forward.x, 0))
            root = Vector((.025*math.sin(y*2), 0, y + rng.uniform(-.086, .088)))
            reach = (1.48*(1-t)**.77+.04)*rng.uniform(.78, 1.13)
            phase = rng.uniform(0, math.tau)
            middle = root + forward * reach * .51 + Vector((0, 0, -.09*reach))
            tip = root + forward * reach + Vector((0, 0, .16*reach))
            wood.tube(root, middle, .028*(1-t)+.005, .010, 6, root, phase, bark)
            wood.tube(middle, tip, .010, .002, 5, root, phase, bark)
            if (tier + index) % 2 == 0:
                p = middle.lerp(tip, .66)
                anchors.append([*export_coordinates(p), *export_coordinates(root), phase])
            lights.append([*export_coordinates(tip), *export_coordinates(root), phase])
            inner = middle.lerp(tip, .34) - side * reach * .21
            lights.append([*export_coordinates(inner), *export_coordinates(root), phase+.8])
            for spray in range(7):
                u = .17 + .115*spray
                start = root.lerp(middle, u*2) if u < .5 else middle.lerp(tip, (u-.5)*2)
                spread = (.58 - u*.49)*reach + .055
                for sign in (-1, 1):
                    end = start + forward * (.24*reach + spread*.15) + side*(sign*spread) + Vector((0, 0, spread*.43))
                    wood.tube(start, end, .0037, .001, 3, root, phase, bark)
                    if density < 24 and spray >= 1:
                        direction = (end-start).normalized()
                        lateral = direction.cross(Vector((0,0,1))).normalized()
                        stem = start.lerp(end,.12)
                        tail = end + direction*(.07 + spread*.16)
                        # Tilt paired alpha-tested sprigs across the branchlet to fill its core.
                        width = .064 + spread*.22
                        tint = (.70+.20*u, .78+.14*u, .71+.18*u)
                        cards.card(stem,tail,lateral,width,root,phase,tint)
                        if density >= 5 or spray % 2 == 0:
                            cards.card(stem,tail,(lateral*.63+Vector((0,0,.77))).normalized(),
                                       width*.91,root,phase,tint)
                    for twig in range(4 if density >= 24 else 3):
                        a = start.lerp(end, .19+twig*.215)
                        b = a.lerp(end, .64) + side*(-sign*.21*spread) + Vector((0,0,.077))
                        # Separate seed per twig so LODs retain the same main silhouette and attachments.
                        needles = random.Random(options.seed + tier*92131 + index*1447 + spray*73 + twig*13 + sign)
                        axis = (b-a).normalized()
                        for k in range(density):
                            factor = (k+needles.random())/density
                            base = a.lerp(b, factor)
                            facing = (axis + side*(needles.uniform(-1.4,1.4)) + Vector((0,0,needles.uniform(-.62,.98)))).normalized()
                            exposure = (.39+.54*u)*needles.uniform(.70,1.25)
                            green.needle(base, facing, axis, needles.uniform(.087,.159)*(1-factor*.36), needle_width, root, phase,
                                         (.043*exposure, .185*exposure, .082*exposure))
    if cards.vertices:
        cards.object("Needle_cards",.84)
    return wood.object("Bark", .91, bark_uv=True), green.object("Fir shoots", .77), anchors, lights


def camera_and_lights(scene, target, location, scale, width, height):
    target = Vector(target)
    camera = bpy.data.objects.new("Camera", bpy.data.cameras.new("Camera"))
    bpy.context.collection.objects.link(camera)
    camera.location = location
    camera.rotation_euler = (target-camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.type = "ORTHO"
    camera.data.ortho_scale = scale
    scene.camera = camera
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.resolution_percentage = 100
    for point, power, color, size in [
        ((-3,-4,6), 790, (1,.67,.38), 4.5),
        ((2,1,4), 950, (.79,.91,1), 4),
        ((4,-3,2), 160, (1,.62,.36), 3.2),
    ]:
        light = bpy.data.objects.new("Softbox", bpy.data.lights.new("Softbox","AREA"))
        bpy.context.collection.objects.link(light)
        light.location = point
        light.rotation_euler = (target-light.location).to_track_quat("-Z","Y").to_euler()
        light.data.energy, light.data.color, light.data.size = power, color, size


def sphere(label, position, scale, mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=12, ring_count=8, location=position)
    obj = bpy.context.object
    obj.name = label
    obj.scale = scale
    obj.data.materials.append(mat)
    for polygon in obj.data.polygons:
        polygon.use_smooth = True
    return obj


def box(position, scale, mat):
    bpy.ops.mesh.primitive_cube_add(size=1, location=position)
    obj = bpy.context.object
    obj.scale = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    bevel = obj.modifiers.new("Folded corners", "BEVEL")
    bevel.width, bevel.segments = .024, 3
    obj.modifiers.new("Face normals", "WEIGHTED_NORMAL")
    return obj


def dress_tree(anchors, lights):
    gold = material("Champagne brass", (.72,.44,.17), .24, .81)
    cranberry = material("Cranberry enamel", (.32,.019,.033), .23, .42, .8)
    porcelain = material("Warm porcelain", (.68,.50,.32), .33, .05, .38)
    lamp = material("Filament", (1,.59,.24))
    principled = lamp.node_tree.nodes.get("Principled BSDF")
    (principled.inputs.get("Emission Color") or principled.inputs["Emission"]).default_value = (1,.54,.16,1)
    principled.inputs["Emission Strength"].default_value = 2.8
    movable = []
    for index, (x,y,z,*_) in enumerate(anchors):
        if index % 2:
            continue
        size = .058 + (index % 5)*.009
        movable.append(sphere("Bauble", (x,-z,y-.14), (size,)*3, [gold,cranberry,porcelain][index % 3]))
    for x,y,z,*_ in lights[::2]:
        movable.append(sphere("Filament", (x,-z,y), (.018,)*3, lamp))
    star = Geometry()
    vertices = [Vector((0,-.03,4.07))]
    for i in range(10):
        a = math.pi/2 + i*math.pi/5
        r = .22 if i % 2 == 0 else .092
        vertices.append(Vector((r*math.cos(a), .003, 4.07+r*math.sin(a))))
    star.shape(vertices, [(0,i+1,(i+1)%10+1) for i in range(10)], Vector(), 0, (.8,.52,.20))
    movable.append(star.object("Facet star", .26))
    for x,y,w,h,mat in [(-.80,-.54,.62,.37,cranberry),(.64,-.46,.53,.45,porcelain),(.93,-.16,.67,.27,cranberry)]:
        box((x,y,h/2),(w,.47,h),mat)
        box((x,y,h+.014),(w+.021,.49,.044),mat)
        box((x,y,h+.041),(w+.024,.063,.014),gold)
        box((x,y,h+.042),(.063,.493,.015),gold)
    return movable


def render(scene, name):
    scene.render.filepath = str(out / name)
    start = time.monotonic()
    bpy.ops.render.render(write_still=True)
    stats[name] = round(time.monotonic()-start,3)


def crown_corner(name, seed_offset):
    scene = fresh_scene()
    rng = random.Random(options.seed + seed_offset)
    bark, fir, ribbon = Geometry(), Geometry(), Geometry()
    root = Vector((-1.67, .14, .29))
    directions = [(2.41, .02, -.11), (1.64, -.17, -.53), (1.12, -.24, -.64),
                  (.72, .19, -.67), (1.98, .28, .07), (2.67, .21, .06), (1.37, -.12, -.34),
                  (1.78, -.19, -.17), (.93, -.25, -.46), (1.20, -.30, -.08), (2.14, -.24, -.31)]
    for index, (x, y, z) in enumerate(directions):
        start = root + Vector((rng.uniform(-.15, .16), rng.uniform(-.12, .12), rng.uniform(-.06, .07)))
        tip = start + Vector((x*rng.uniform(.89, 1.04), y, z + rng.uniform(-.09, .09)))
        axis = (tip-start).normalized()
        side = axis.cross(Vector((0, 1, 0))).normalized()
        middle = start.lerp(tip, .49) + Vector((0, rng.uniform(-.12, .12), -.082))
        bark.tube(start, middle, .019, .009, 7, root, 0, (.059, .036, .021))
        bark.tube(middle, tip, .009, .002, 5, root, 0, (.059, .036, .021))
        for twig in range(2, 18):
            along = twig / 19
            base = start.lerp(middle, along*2) if along < .5 else middle.lerp(tip, (along-.5)*2)
            for sign in (-1, 1):
                spread = (.24*(1-along) + .059) * rng.uniform(.7, 1.28)
                end = base + axis*(.12 + spread*.37) + sign*side*spread + Vector((0, rng.uniform(-.23, .16), 0))
                shoot = (end-base).normalized()
                bark.tube(base, end, .006, .0015, 4, root, 0, (.063, .051, .025))
                for needle in range(28):
                    t = (needle + rng.random()) / 28
                    facing = (shoot*.45 + side*rng.uniform(-1, 1) +
                              Vector((0, rng.uniform(-1.12, .8), 0))).normalized()
                    tint = (.58 + along*.40) * rng.uniform(.64, 1.32)
                    fir.needle(base.lerp(end, t), facing, shoot, rng.uniform(.065, .176)*(1-t*.30),
                               .0061, root, 0, (.041*tint, (.167 + (index % 3)*.023)*tint, .076*tint))
    bark.object("Fir branch structure", .82)
    fir.object("Layered fir needles", .76)

    berry = material("Red winter berries", (.36, .015, .031), .27, 0, .48)
    for x, y, z in [(-1.23, -.33, .09), (-.57, -.29, .03), (-.99, -.32, -.27)]:
        for i in range(5):
            angle = math.tau*i/5 + rng.uniform(-.25, .25)
            size = rng.uniform(.025, .042)
            sphere("Berry", (x+.08*math.cos(angle), y+rng.uniform(-.07, .04), z+.077*math.sin(angle)), (size,)*3, berry)

    cone = material("Toasted pinecone scales", (.20, .094, .039), .81)
    for x, y, z, tilt in [(-1.15, -.19, -.17, .53), (-.71, -.08, -.15, -.41)]:
        for i in range(28):
            angle = i*2.399963
            reach = .081*math.sin(math.pi*(i+4)/33)
            step = i*.0093
            scale = sphere("Pinecone scale", (x+math.cos(angle)*reach + step*tilt,
                           y+math.sin(angle)*reach, z-step), (.052, .031, .029), cone)
            scale.rotation_euler.y = tilt + .42*math.cos(angle)

    knot = Vector((-.81 + rng.uniform(-.10, .11), -.40, .14))
    for sign in (-1, 1):
        for tail in (False, True):
            vertices = []
            for i in range(19):
                t = i/18
                if tail:
                    center = knot + Vector((sign*(.11*t + .038*t*t), -.036*math.sin(t*math.pi), -.23*t))
                    width = .035*(1 + t*.19)
                else:
                    center = knot + Vector((sign*.202*math.sin(t*math.pi), -.096*math.sin(t*math.tau), .105*math.sin(t*math.pi)))
                    width = .025 + .027*math.sin(math.pi*t)
                cross = Vector((.93, .29*math.sin(math.tau*t), 0)) if tail else Vector((.27*sign, .36*math.sin(math.pi*t), .9))
                vertices.extend((center + cross*width, center - cross*width))
            ribbon.shape(vertices, [(2*i,2*i+1,2*i+3,2*i+2) for i in range(18)], root, 0, (.30, .026, .045))
    fabric = ribbon.object("Folded ribbon", .40)
    fabric.modifiers.new("Fabric thickness", "SOLIDIFY").thickness = .006
    satin = material("Ribbon knot", (.29, .028, .044), .40, .05, .2)
    sphere("Ribbon knot", knot, (.049, .037, .040), satin)

    pixels = max(180, min(768, options.resolution))
    camera_and_lights(scene, (-.02, 0, -.04), (-.02, -9, 1.86), 3.15, pixels, round(pixels*.37))
    render(scene, name)


if options.part in ("all","models"):
    for level, density in (("medium", 2), ("high", 3), ("ultra", 5), ("extreme", 8)):
        fresh_scene()
        start = time.monotonic()
        trunk, foliage, anchors, lights = pine(density)
        stats[level + "_geometry"] = round(time.monotonic()-start,3)
        bpy.ops.export_scene.gltf(filepath=str(out / (level + ".glb")), export_format="GLB", export_attributes=True, export_yup=True)
        if level == "medium":
            (out / "attachments.json").write_text(json.dumps({"ornaments":anchors,"lights":lights},separators=(",",":")))

if options.part in ("all","still","loop"):
    scene = fresh_scene()
    start = time.monotonic()
    trunk, foliage, anchors, lights = pine(24)
    movable = [trunk, foliage, *dress_tree(anchors,lights)]
    stats["master_geometry"] = round(time.monotonic()-start,3)
    pixels = options.resolution
    camera_and_lights(scene, (0,0,2.06), (3.5,-14,4.16), 4.63, round(pixels*.75), pixels)
    if options.part in ("all","still"):
        render(scene, "tree.png")
    for i in range(options.frames if options.part in ("all","loop") else 0):
        phase = math.tau*i/options.frames
        for obj in movable:
            obj.rotation_euler.y = .013*math.sin(phase)
            if obj not in (trunk, foliage):
                obj.delta_location.x = obj.location.z*.012*math.sin(phase+.12*obj.location.z)
        render(scene, f"loop-{i:03d}.png")

if options.part in ("all", "header"):
    crown_corner("crown-left.png", 232)
    crown_corner("crown-right.png", 417)

if options.part in ("all","still"):
    scene = fresh_scene()
    rng = random.Random(options.seed + 177)
    sprig = Geometry()
    zero = Vector()
    # Horizontal atlas: UV (0,.5) is the branchlet socket and (1,.5) its tip.
    for i in range(290):
        t = (i+rng.random())/290
        sign = (-1,1)[i%2]
        base = Vector((-.38+.76*t, rng.uniform(-.021,.021), rng.uniform(-.008,.008)))
        axis = Vector((1,0,0))
        facing = Vector((.48, sign*rng.uniform(.6,1.0), rng.uniform(.05,.38))).normalized()
        tint = rng.uniform(.64,1.18)
        sprig.needle(base,facing,axis,rng.uniform(.08,.26)*(1-t*.64),.0064,zero,0,
                     (.044*tint,.176*tint,.075*tint))
    sprig.object("Needle atlas",.81)
    camera_and_lights(scene,(.025,0,0),(.025,0,4),1.00, min(512,pixels), min(256,pixels//2))
    render(scene,"sprig.png")

if options.part in ("all", "bake"):
    scene = fresh_scene()
    resolution = options.texture_size
    scene.cycles.samples = max(4, min(options.samples, 32))
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=96, y_subdivisions=96, size=2, calc_uvs=True)
    high = bpy.context.object
    high.name = "Raised bark plates"
    for vertex in high.data.vertices:
        x, y, _ = vertex.co
        warp = x*46 + .63*math.sin(y*8+x*6) + .46*math.sin(y*19)
        vertex.co.z = .031 + .017*math.sin(warp)**3 + .006*math.sin(x*115+y*12)
    for polygon in high.data.polygons:
        polygon.use_smooth = True
    bpy.ops.mesh.primitive_plane_add(size=2)
    low = bpy.context.object
    mat = material("Bark bake target",(.26,.16,.09))
    low.data.materials.append(mat)
    node = mat.node_tree.nodes.new("ShaderNodeTexImage")
    mat.node_tree.nodes.active = node
    scene.render.bake.margin = 4
    for kind in ("NORMAL","AO"):
        target = low if kind == "NORMAL" else high
        if kind == "AO":
            high.data.materials.append(mat)
            low.hide_render = True
        bpy.ops.object.select_all(action="DESELECT")
        target.select_set(True)
        high.select_set(True)
        bpy.context.view_layer.objects.active = target
        image = bpy.data.images.new(kind, width=resolution,height=resolution,alpha=False)
        image.colorspace_settings.name = "Non-Color"
        node.image = image
        started = time.monotonic()
        bpy.ops.object.bake(type=kind, use_selected_to_active=(kind=="NORMAL"), cage_extrusion=.085)
        image.filepath_raw = str(out/(kind.lower()+".png"))
        image.file_format = "PNG"
        image.save()
        stats["bake_"+kind.lower()] = round(time.monotonic()-started,3)
if options.part in ("all","bake"):
    # Lat-long radiance probe of three broad studio sources and diffuse sky.
    width, height = 96, 48
    probe = bytearray(f"#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y {height} +X {width}\n".encode())
    lobes = [(Vector((.4,.62,.69)).normalized(), 8, (4.4, 2.6, 1.3)),
             (Vector((-.85,.3,.15)).normalized(), 15, (.72,1.36,1.20)),
             (Vector((.15,.81,-.58)).normalized(), 10, (1.8,2.1,2.7))]
    for y in range(height):
        row = []
        elevation = math.pi*(.5-(y+.5)/height)
        for x in range(width):
            longitude = math.tau*(x+.5)/width
            direction = Vector((math.cos(longitude)*math.cos(elevation),
                                math.sin(elevation),math.sin(longitude)*math.cos(elevation)))
            light = [.035,.046,.042]
            for center, sharpness, color in lobes:
                weight = math.exp((direction.dot(center)-1)*sharpness)
                for i,value in enumerate(color):
                    light[i] += value*weight
            m,e = math.frexp(max(light))
            scale = m*256/max(light)
            row.append(tuple(min(255, int(value*scale)) for value in light)+(e+128,))
        probe.extend((2,2,0,width))
        for i in range(4):
            probe.append(width)
            probe.extend(r[i] for r in row)
    (out/"studio.hdr").write_bytes(probe)

(out / "stages.json").write_text(json.dumps(stats,indent=2))
