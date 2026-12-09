"""Original fictional demo scenes. Run headlessly with Blender; no external assets."""
import bpy, sys
from pathlib import Path
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
out = Path(args[0])
out.mkdir(parents=True, exist_ok=True)
selected = {int(argument) for argument in args[1:]}
palettes = [
    ((.15,.10,.075),(.43,.24,.11),(.9,.72,.4)),
    ((.45,.56,.58),(.18,.40,.52),(.75,.87,.91)),
    ((.48,.56,.38),(.48,.53,.21),(.91,.81,.53)),
    ((.19,.25,.31),(.29,.40,.51),(.75,.81,.84)),
    ((.18,.11,.26),(.73,.19,.12),(.94,.53,.31)),
]

def mat(name,color,metal=0,rough=.34):
    m=bpy.data.materials.new(name)
    m.diffuse_color=(*color,1)
    m.use_nodes=True
    s=m.node_tree.nodes.get('Principled BSDF')
    s.inputs['Base Color'].default_value=(*color,1)
    s.inputs['Metallic'].default_value=metal
    s.inputs['Roughness'].default_value=rough
    return m

def finish(obj,m,bevel=.04):
    obj.data.materials.append(m)
    if bevel:
        b=obj.modifiers.new('Rounded edges','BEVEL'); b.width=bevel; b.segments=3
        n=obj.modifiers.new('Normals','WEIGHTED_NORMAL')
    return obj

def cube(p,d,m,bevel=.05):
    bpy.ops.mesh.primitive_cube_add(size=1,location=p)
    o=bpy.context.object;o.scale=d
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    return finish(o,m,bevel)

def tube(p,r,h,m):
    bpy.ops.mesh.primitive_cylinder_add(vertices=96,radius=r,depth=h,location=p)
    return finish(bpy.context.object,m)

def aim(obj,p):
    obj.rotation_euler=(Vector(p)-obj.location).to_track_quat('-Z','Y').to_euler()

for i,(bg,main,light) in enumerate(palettes):
    if selected and i + 1 not in selected:
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene=bpy.context.scene
    scene.render.engine='CYCLES';scene.cycles.samples=40;scene.cycles.use_denoising=False
    scene.render.threads_mode='FIXED';scene.render.threads=3
    scene.render.resolution_x, scene.render.resolution_y = (1440, 810) if i == 4 else (960, 760)
    scene.render.resolution_percentage=100
    scene.world=bpy.data.worlds.new('Studio')
    scene.world.use_nodes=True
    scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.25
    base=mat('Ground',bg,0,.65); subject=mat('Subject',main,.12,.31); trim=mat('Trim',light,.48,.29)
    paper=mat('Paper',(.88,.82,.69),0,.7)
    cube((0,0,-.2),(200,200,.3),base,0)
    if i<3:
        tube((.13,0,.15),1.32,.28,base)
        if i==0:
            tube((-.5,0,.85),.44,1.18,subject);tube((-.5,0,1.55),.45,.22,trim)
            tube((.57,.11,.58),.47,.56,subject);tube((.57,.11,.94),.48,.15,trim)
        else:
            x=.11
            h=1.25 if i==1 else 1.09
            tube((x,0,.29+h/2),.39 if i==1 else .52,h,subject)
            tube((x,0,.32+h),.22 if i==1 else .45,.20,trim)
            cube((x,-(.348 if i==1 else .491),.86),(.47,.047,.51),paper,.025)
            for j in range(3):cube((x,-(.378 if i==1 else .52),.99-j*.085),(.27-j*.032,.008,.009),subject,0)
            if i==1:
                bpy.ops.mesh.primitive_uv_sphere_add(radius=.19,location=(x,0,1.82))
                o=bpy.context.object;o.scale=(.73,.73,1.35);finish(o,trim,0)
            else:
                for j in range(6):
                    bpy.ops.mesh.primitive_uv_sphere_add(radius=.095,location=(.69+j*.108,-.58+(j%2)*.15,.33))
                    o=bpy.context.object;o.scale=(1.45,.62,.60);o.rotation_euler.z=j*.35;finish(o,paper,0)
    elif i==3:
        for j in range(8):
            x=(j%4-1.5)*.49;y=(j//4-.45)*.78;h=.76+.24*(j%4)+.23*(j//4)
            cube((x,y,h/2),(.43,.61,h),subject if j%2 else trim,.018)
            for k in range(round(h*5)):
                cube((x,y-.307,.13+k*.173),(.34,.013,.023),base,.003)
    else:
        for j in range(4):
            bpy.ops.mesh.primitive_torus_add(location=((j-1.5)*.48,.15*(j%2),.80+j*.21),major_radius=.57,minor_radius=.15,major_segments=80,minor_segments=24)
            o=bpy.context.object;o.rotation_euler=(.4+j*.30,.42, -.46*j)
            finish(o,subject if j%2 else trim,0)
            for face in o.data.polygons:face.use_smooth=True
    for name,pos,power,size in [('Key',(-3,-4,6),720,4),('Fill',(4,-1,3),370,3),('Rim',(1,4,5),650,3)]:
        d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size
        o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=pos;aim(o,(0,0,.8))
    bpy.ops.object.camera_add(location=(3,-6,3.25) if i!=3 else (4,-5,4))
    cam=bpy.context.object;cam.data.type='ORTHO';cam.data.ortho_scale=3.9 if i!=4 else 5.1;aim(cam,(0,0,.92));scene.camera=cam
    scene.render.image_settings.file_format='PNG';scene.render.filepath=str(out / f'm9-{i+1}.png')
    bpy.ops.render.render(write_still=True)
