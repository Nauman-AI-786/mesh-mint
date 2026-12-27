// Binary FBX 7.4 writer: meshes, textures, skeleton, skin weights and animations.
import * as THREE from "three";
const enc=new TextEncoder(),join=a=>{const o=new Uint8Array(a.reduce((n,b)=>n+b.length,0));let p=0;for(const b of a){o.set(b,p);p+=b.length}return o};
const bytes=(T,v)=>new Uint8Array(T.from(v).buffer),u32=v=>bytes(Uint32Array,[v]);
const N=(name,props=[],kids=[])=>({name,props,kids});
const I=v=>["I",bytes(Int32Array,[v])],D=v=>["D",bytes(Float64Array,[v])],L=v=>["L",bytes(BigInt64Array,[BigInt(v)])];
const S=v=>{const b=enc.encode(v);return ["S",join([u32(b.length),b])]},R=b=>["R",join([u32(b.length),b])];
const arr=(c,T,v)=>[c,join([u32(v.length),u32(0),u32(v.length*T.BYTES_PER_ELEMENT),bytes(T,v)])];
const d=v=>arr("d",Float64Array,v),i=v=>arr("i",Int32Array,v),f=v=>arr("f",Float32Array,v),l=v=>arr("l",BigInt64Array,v.map(BigInt));
const P=(name,type,...v)=>N("P",[S(name),S(type),S(""),S("A"),...v]);
const vec=(name,v)=>P(name,name,D(v.x),D(v.y),D(v.z));
function write(node,at){const name=enc.encode(node.name),props=join(node.props.flatMap(([c,b])=>[enc.encode(c),b]));
let pos=at+13+name.length+props.length;const kids=node.kids.map(k=>{const b=write(k,pos);pos+=b.length;return b});
if(node.kids.length||!node.props.length){kids.push(new Uint8Array(13));pos+=13}
return join([u32(pos),u32(node.props.length),u32(props.length),new Uint8Array([name.length]),name,props,...kids])}
const trs=m=>{const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();m.decompose(p,q,s);const e=new THREE.Euler().setFromQuaternion(q,"ZYX"),k=180/Math.PI;return {p,r:new THREE.Vector3(e.x*k,e.y*k,e.z*k),s}};
export async function exportFBX(root,clips=[],png){
const objects=[],links=[];let next=1000;
const add=(type,name,cls,kids)=>{const id=next++;objects.push(N(type,[L(id),S(name+"\0\x01"+(cls==="Cluster"?"SubDeformer":type.replace("Animation","Anim"))),S(cls)],kids));return id};
const OO=(a,b)=>links.push(N("C",[S("OO"),L(a),L(b)])),OP=(a,b,prop)=>links.push(N("C",[S("OP"),L(a),L(b),S(prop)]));
const meshes=[],bones=new Map(),bind=new Map();root.traverse(o=>{if(o.isSkinnedMesh){o.skeleton.pose();o.skeleton.bones.forEach((b,k)=>{bones.set(b,0);bind.set(b,o.skeleton.boneInverses[k].clone().invert())})}});
root.updateMatrixWorld(true);root.traverse(o=>{if(o.isMesh)meshes.push(o)});
const offset=new Map();for(const o of meshes)if(o.isSkinnedMesh){let top=o.skeleton.bones[0];while(top.parent&&bones.has(top.parent))top=top.parent;const K=top.parent?top.parent.matrixWorld:new THREE.Matrix4();offset.set(o,K.clone().multiply(o.bindMatrix))}
for(const b of bones.keys())bind.set(b,b.matrixWorld.clone());
for(const b of bones.keys()){const id=add("Model",b.name||"bone"+next,"LimbNode",[N("Version",[I(232)])]);bones.set(b,id);const att=add("NodeAttribute",b.name,"LimbNode",[N("TypeFlags",[S("Skeleton")])]);OO(att,id)}
const local=b=>bones.has(b.parent)?b.matrix:b.matrixWorld;
for(const [b,id] of bones){const m=bones.has(b.parent)?bind.get(b.parent).clone().invert().multiply(bind.get(b)):bind.get(b),t=trs(m);
objects.find(o=>o.props[0][1].join()===L(id)[1].join()).kids.push(N("Properties70",[],[vec("Lcl Translation",t.p),vec("Lcl Rotation",t.r),vec("Lcl Scaling",t.s)]));OO(id,bones.get(b.parent)||0)}
const mats=new Map();
async function material(m){if(mats.has(m))return mats.get(m);const c=(m.color||new THREE.Color(1,1,1)).clone().convertLinearToSRGB(),name=(m.name||"material")+"_"+mats.size;
const id=add("Material",name,"",[N("Version",[I(102)]),N("ShadingModel",[S("lambert")]),N("Properties70",[],[P("DiffuseColor","Color",D(c.r),D(c.g),D(c.b))])]);mats.set(m,id);
const data=m.map&&png&&await png(m.map);if(data){const file=name+".png",video=add("Video",name,"Clip",[N("Type",[S("Clip")]),N("Filename",[S(file)]),N("RelativeFilename",[S(file)]),N("Content",[R(data)])]);
const tex=add("Texture",name,"",[N("Type",[S("TextureVideoClip")]),N("Version",[I(202)]),N("FileName",[S(file)]),N("RelativeFilename",[S(file)])]);OO(video,tex);OP(tex,id,"DiffuseColor")}return id}
for(const o of meshes){const g=o.geometry,pos=g.attributes.position,world=o.isSkinnedMesh?offset.get(o):o.matrixWorld,nm=new THREE.Matrix3().getNormalMatrix(world),v=new THREE.Vector3(),verts=[],normals=[],uvs=[];
if(!g.attributes.normal)g.computeVertexNormals();const n=g.attributes.normal,uv=g.attributes.uv,list=[o.material].flat(),flip=list[0].map&&!list[0].map.flipY;
for(let k=0;k<pos.count;k++){v.fromBufferAttribute(pos,k).applyMatrix4(world);verts.push(v.x,v.y,v.z);v.fromBufferAttribute(n,k).applyMatrix3(nm).normalize();normals.push(v.x,v.y,v.z);if(uv)uvs.push(uv.getX(k),flip?1-uv.getY(k):uv.getY(k))}
const count=g.index?g.index.count:pos.count,poly=[],uvi=[];for(let k=0;k<count;k++){const x=g.index?g.index.getX(k):k;uvi.push(x);poly.push(k%3===2?~x:x)}
const multi=list.length>1,which=multi?Array.from({length:count/3},(_,t)=>g.groups.find(q=>t*3>=q.start&&t*3<q.start+q.count)?.materialIndex||0):[0];
const layer=(type,map,ref,kids)=>N("LayerElement"+type,[I(0)],[N("Version",[I(101)]),N("Name",[S("")]),N("MappingInformationType",[S(map)]),N("ReferenceInformationType",[S(ref)]),...kids]);
const parts=[layer("Normal","ByVertice","Direct",[N("Normals",[d(normals)])]),layer("Material",multi?"ByPolygon":"AllSame","IndexToDirect",[N("Materials",[i(which)])])];
if(uv)parts.push(layer("UV","ByPolygonVertex","IndexToDirect",[N("UV",[d(uvs)]),N("UVIndex",[i(uvi)])]));
const geo=add("Geometry",o.name||"mesh","Mesh",[N("GeometryVersion",[I(124)]),N("Vertices",[d(verts)]),N("PolygonVertexIndex",[i(poly)]),...parts,N("Layer",[I(0)],[N("Version",[I(100)]),...["Normal","Material",...(uv?["UV"]:[])].map(t=>N("LayerElement",[],[N("Type",[S("LayerElement"+t)]),N("TypedIndex",[I(0)])]))])]);
const model=add("Model",o.name||"mesh","Mesh",[N("Version",[I(232)])]);OO(geo,model);OO(model,0);for(const m of list)OO(await material(m),model);
if(o.isSkinnedMesh){const skin=add("Deformer","skin","Skin",[N("Version",[I(101)])]);OO(skin,geo);const by=o.skeleton.bones.map(()=>[[],[]]),J=g.attributes.skinIndex,W=g.attributes.skinWeight;
for(let k=0;k<pos.count;k++)for(let c=0;c<4;c++){const w=W.getComponent(k,c);if(w>0){const [ix,ws]=by[J.getComponent(k,c)];if(ix[ix.length-1]===k)ws[ws.length-1]+=w;else{ix.push(k);ws.push(w)}}}
o.skeleton.bones.forEach((b,k)=>{const m=bind.get(b),id=add("Deformer",b.name,"Cluster",[N("Version",[I(100)]),N("Indexes",[i(by[k][0])]),N("Weights",[d(by[k][1])]),N("Transform",[d(m.clone().invert().elements)]),N("TransformLink",[d(m.elements)])]);OO(id,skin);OO(bones.get(b),id)})}}
const second=46186158000,mixer=new THREE.AnimationMixer(root);
if(bones.size)for(const clip of clips){const frames=Math.max(2,Math.round(clip.duration*30)+1),times=[],keys=new Map([...bones.keys()].map(b=>[b,[]]));
mixer.stopAllAction();const action=mixer.clipAction(clip);action.setLoop(THREE.LoopOnce);action.clampWhenFinished=true;action.play();
for(let k=0;k<frames;k++){const t=Math.min(clip.duration,k/30);mixer.setTime(t);root.updateMatrixWorld(true);times.push(Math.round(t*second));for(const [b,a] of keys){const x=trs(local(b));
const last=a[a.length-1];if(last)for(const c of ["x","y","z"])x.r[c]-=360*Math.round((x.r[c]-last.r[c])/360);a.push(x)}}
const stack=add("AnimationStack",clip.name,"",[N("Properties70",[],[P("LocalStop","KTime",L(times[frames-1]))])]),lay=add("AnimationLayer",clip.name,"",[]);OO(lay,stack);
for(const [b,a] of keys)for(const [prop,key,short] of [["Lcl Translation","p","T"],["Lcl Rotation","r","R"]]){const node=add("AnimationCurveNode",short,"",[N("Properties70",[],["X","Y","Z"].map(c=>P("d|"+c,"Number",D(a[0][key][c.toLowerCase()]))))]);OO(node,lay);OP(node,bones.get(b),prop);
for(const c of ["x","y","z"]){const curve=add("AnimationCurve","","",[N("Default",[D(0)]),N("KeyVer",[I(4008)]),N("KeyTime",[l(times)]),N("KeyValueFloat",[f(a.map(x=>x[key][c]))]),N("KeyAttrFlags",[i([8456])]),N("KeyAttrDataFloat",[f([0,0,0,0])]),N("KeyAttrRefCount",[i([frames])])]);OP(curve,node,"d|"+c.toUpperCase())}}}
mixer.stopAllAction();for(const b of bones.keys())if(!bones.has(b.parent))b.updateMatrixWorld(true);root.traverse(o=>o.isSkinnedMesh&&o.skeleton.pose());
const prop=(n,v)=>N("P",[S(n),S("int"),S("Integer"),S(""),I(v)]);
const top=[N("FBXHeaderExtension",[],[N("FBXHeaderVersion",[I(1003)]),N("FBXVersion",[I(7400)])]),
N("GlobalSettings",[],[N("Version",[I(1000)]),N("Properties70",[],[prop("UpAxis",1),prop("UpAxisSign",1),prop("FrontAxis",2),prop("FrontAxisSign",1),prop("CoordAxis",0),prop("CoordAxisSign",1),N("P",[S("UnitScaleFactor"),S("double"),S("Number"),S(""),D(100)])])]),
N("Definitions",[],[N("Version",[I(100)])]),N("Objects",[],objects),N("Connections",[],links)];
const head=join([enc.encode("Kaydara FBX Binary  \0"),new Uint8Array([26,0]),u32(7400)]),out=[head];let at=head.length;
for(const node of top){const b=write(node,at);out.push(b);at+=b.length}out.push(new Uint8Array(13));at+=13;
const hex=s=>new Uint8Array(s.match(/../g).map(h=>parseInt(h,16)));
out.push(hex("fabcab09d0c8d466b176fb831cf7267e"),new Uint8Array(4+(16-(at+20)%16)%16),u32(7400),new Uint8Array(120),hex("f85a8c6adef5d97eece90ce375758f29"));
return join(out)}
