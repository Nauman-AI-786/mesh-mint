import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {DRACOLoader} from "three/addons/loaders/DRACOLoader.js";
import {GLTFExporter} from "three/addons/exporters/GLTFExporter.js";
import {zipSync} from "three/addons/libs/fflate.module.js";
import {MeshoptDecoder} from "meshoptimizer";
import {compressGLB} from "./compressor.js";
import {NAMES,guess,build,animations} from "./rig.js";
const $=id=>document.getElementById(id),say=t=>$("msg").textContent=t;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/libs/draco/gltf/"));
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(35,1,.01,1e5),ren=new THREE.WebGLRenderer({antialias:true}),ctl=new OrbitControls(cam,ren.domElement),clock=new THREE.Clock(),dots=new THREE.Group();
$("view").append(ren.domElement);scene.add(new THREE.HemisphereLight(0xffffff,0x444444,3),dots);
new ResizeObserver(()=>{const w=$("view").clientWidth;ren.setSize(w,440);cam.aspect=w/440;cam.updateProjectionMatrix()}).observe($("view"));
let files=[],buffer,draco,model,holder,clips=[],rigged=false,mixer,H=1,marks=[],pick=-1;
ren.setAnimationLoop(()=>{const d=clock.getDelta();mixer?.update(d);ren.render(scene,cam)});
function show(o){if(holder)scene.remove(holder);holder=o;scene.add(o);mixer=new THREE.AnimationMixer(o)}
function drawDots(){dots.clear();marks.forEach((p,i)=>{for(const d of p.x?[1,-1]:[1]){const m=new THREE.Mesh(new THREE.SphereGeometry(H*.008),new THREE.MeshBasicMaterial({color:i===pick?0xffffff:0xb7f34a,depthTest:false}));m.renderOrder=1;m.position.set(p.x*d,p.y,p.z);dots.add(m)}})}
function buttons(){$("anims").innerHTML="";clips.forEach(c=>{const b=document.createElement("button");b.textContent=c.name;b.onclick=()=>{dots.visible=false;mixer.stopAllAction();mixer.clipAction(c).play()};$("anims").append(b)})}
function prepare(){model.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(model),c=box.getCenter(new THREE.Vector3()),s=box.getSize(new THREE.Vector3());H=s.y||1;
const g=new THREE.Group();g.add(model);model.position.x-=c.x;model.position.y-=box.min.y;model.position.z-=c.z;show(g);
cam.position.set(0,H*.6,Math.max(H,s.x)*2);ctl.target.set(0,H*.5,0);ctl.update();marks=guess(s);pick=-1;dots.visible=!rigged;if(rigged)dots.clear();else drawDots()}
$("file").onchange=async e=>{files=[...e.target.files];if(!files.length)return;$("down").disabled=$("rig").disabled=$("turn").disabled=true;
if(files.length>1){$("down").disabled=false;say(files.length+" files ready for batch compression. Choose settings in step 4.");return}
try{say("Reading...");buffer=await files[0].arrayBuffer();draco=new TextDecoder().decode(buffer.slice(20,20+new DataView(buffer).getUint32(12,true))).includes("KHR_draco");
const g=await loader.parseAsync(buffer.slice(0),"");model=g.scene;clips=g.animations;rigged=false;turned=false;model.traverse(o=>{if(o.isSkinnedMesh)rigged=true});prepare();buttons();$("rig").disabled=$("turn").disabled=rigged;$("down").disabled=false;say(rigged?"Already rigged: its own animations are below.":"Ready. Check the markers, then rig.")}catch(x){say("Could not read: "+x.message)}};
let turned=false;
$("turn").onclick=()=>{const g=new THREE.Group();g.rotation.y=Math.PI/2;g.add(model);model=g;turned=true;prepare()};
NAMES.forEach((n,i)=>{const b=document.createElement("button");b.textContent=n;b.onclick=()=>{pick=i;[...$("marks").children].forEach(x=>x.classList.toggle("on",x===b));drawDots()};$("marks").append(b)});
let down;ren.domElement.onpointerdown=e=>down=[e.clientX,e.clientY];
ren.domElement.onpointerup=e=>{if(pick<0||rigged||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;const r=ren.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),cam);const sides=new Map();holder.traverse(o=>{if(o.isMesh)for(const m of [o.material].flat()){sides.set(m,m.side);m.side=THREE.DoubleSide}});
const hit=ray.intersectObject(holder,true);sides.forEach((s,m)=>m.side=s);if(!hit.length)return;const p=hit[0].point.clone();if(hit[1])p.lerp(hit[1].point,.5);p.x=pick===0||pick===4?0:Math.abs(p.x);marks[pick]=p;drawDots()};
$("rig").onclick=()=>{try{say("Rigging...");const r=build(model,marks,$("fingers").checked);rigged=true;show(r.group);clips=animations(r);buttons();dots.visible=false;$("rig").disabled=$("turn").disabled=true;say("Rigged. Test the animations. To redo markers, upload the file again.")}catch(x){say("Could not rig: "+x.message)}};
const save=(data,name)=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
let h=[];try{h=JSON.parse(localStorage.getItem("mm")||"[]");h=[name+" · "+new Date().toLocaleString(),...h].slice(0,8);localStorage.setItem("mm",JSON.stringify(h))}catch{}$("history").textContent=h.join(" | ")};
async function pack(buf){const ratio=+$("ratio").value,size=+$("tex").value,on=!!$("comp").value;if(!on&&ratio===1&&size===8192)return new Uint8Array(buf);
return (await compressGLB(buf,{textureSize:size,webp:on,meshopt:on,prune:on,ratio,level:"medium"})).output}
const exportGLB=(o,a)=>new GLTFExporter().parseAsync(o,{binary:true,animations:a});
$("down").onclick=async()=>{$("down").disabled=true;try{say("Working...");
if(files.length>1){const out={},failed=[];for(const [i,f] of files.entries()){say("Compressing "+(i+1)+" of "+files.length);try{out[i+1+"-"+f.name]=await pack(await f.arrayBuffer())}catch{failed.push(f.name)}}save(zipSync(out),"meshmint-batch.zip");say("Done."+(failed.length?" Failed: "+failed.join(", "):""))}
else{let data=buffer;if(draco||turned||holder.children.some(o=>o.isSkinnedMesh)){mixer.stopAllAction();holder.traverse(o=>o.isSkinnedMesh&&o.skeleton.pose());data=await exportGLB(holder,clips)}
save(await pack(data),files[0].name.replace(/\.glb$/i,"")+"-meshmint.glb");say("Saved. Your original file is unchanged.")}}catch(x){say("Failed: "+x.message)}$("down").disabled=false};
