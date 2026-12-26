# Re-weights a MeshMint rigged GLB with Blender's heat solver. Skeleton, animations, textures and shape stay.
import bpy, sys, mathutils
src, dst = sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=src)
ctx = bpy.context
rig = next(o for o in ctx.scene.objects if o.type == "ARMATURE")
meshes = [o for o in ctx.scene.objects if o.type == "MESH" and any(m.type == "ARMATURE" for m in o.modifiers)]
rig.data.pose_position = "REST"
ctx.view_layer.update()
def select(active, *others):
    bpy.ops.object.select_all(action="DESELECT")
    for o in (active, *others): o.select_set(True)
    ctx.view_layer.objects.active = active
# 1. one watertight proxy of the whole character (loose parts and seams become one surface)
copies = []
for o in meshes:
    c = o.copy(); c.data = o.data.copy(); ctx.collection.objects.link(c)
    mw = o.matrix_world.copy(); c.parent = None; c.data.transform(mw); c.matrix_world.identity()
    c.modifiers.clear(); c.vertex_groups.clear()
    if c.data.shape_keys: c.shape_key_clear()
    copies.append(c)
select(*copies)
if len(copies) > 1: bpy.ops.object.join()
proxy = ctx.view_layer.objects.active
zs = [v.co.z for v in proxy.data.vertices]; H = max(zs) - min(zs)
proxy.data.remesh_voxel_size = H / 160
bpy.ops.object.voxel_remesh()
# 2. temporary skeleton with true bone segments
heads = {b.name: rig.matrix_world @ b.head_local for b in rig.data.bones}
prefer = {"hips": "spine", "chest": "neck"}
ends = {}
for b in rig.data.bones:
    h = heads[b.name]; kids = [c.name for c in b.children]
    pick = prefer.get(b.name) if prefer.get(b.name) in kids else (kids[0] if len(kids) == 1 else None)
    if pick: e = heads[pick]
    elif b.name == "head": e = mathutils.Vector((h.x, h.y, max(zs)))
    elif b.name.startswith("foot"): e = h + mathutils.Vector((0, -H * .09, -H * .02))
    else: e = h + (h - heads[b.parent.name]) * (.45 if b.name.startswith("hand") else 1)
    ends[b.name] = (h, e)
data = bpy.data.armatures.new("tmp"); tmp = bpy.data.objects.new("tmp", data); ctx.collection.objects.link(tmp)
select(tmp); bpy.ops.object.mode_set(mode="EDIT")
for name, (h, e) in ends.items():
    eb = data.edit_bones.new(name); eb.head = h; eb.tail = e
bpy.ops.object.mode_set(mode="OBJECT")
select(tmp, proxy); bpy.ops.object.parent_set(type="ARMATURE_AUTO")
names = [g.name for g in proxy.vertex_groups]
weights = [{names[g.group]: g.weight for g in v.groups if g.weight > 1e-4} for v in proxy.data.vertices]
done = sum(1 for w in weights if w) / len(weights)
if done < .98: raise SystemExit(f"Heat weighting failed ({done:.0%} covered). Nothing was written.")
# 3. copy weights back to the untouched original meshes
tree = mathutils.kdtree.KDTree(len(weights))
for i, v in enumerate(proxy.data.vertices):
    if weights[i]: tree.insert(proxy.matrix_world @ v.co, i)
tree.balance()
for o in meshes:
    o.vertex_groups.clear(); groups = {}
    for v in o.data.vertices:
        total = {}
        for _, i, d in tree.find_n(o.matrix_world @ v.co, 4):
            for n, w in weights[i].items(): total[n] = total.get(n, 0) + w / (d + H * .002)
        best = sorted(total.items(), key=lambda x: -x[1])[:4]; s = sum(w for _, w in best)
        for n, w in best:
            groups.setdefault(n, o.vertex_groups.get(n) or o.vertex_groups.new(name=n)).add([v.index], w / s, "REPLACE")
for o in (proxy, tmp): bpy.data.objects.remove(o)
rig.data.pose_position = "POSE"
bpy.ops.export_scene.gltf(filepath=dst, export_format="GLB")
print("OK", dst)
