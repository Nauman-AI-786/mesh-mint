import * as THREE from "three";
import {OrbitControls} from "three/addons/controls/OrbitControls.js";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {DRACOLoader} from "three/addons/loaders/DRACOLoader.js";
import {GLTFExporter} from "three/addons/exporters/GLTFExporter.js";
import {MeshoptDecoder} from "meshoptimizer";
import {store} from "./store.js";
import {VERSION,NAMES,detect,build,animations} from "./rig.js?v=11";
const $=id=>document.getElementById(id),say=t=>$("msg").textContent=t;
const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(new DRACOLoader().setDecoderPath("https://cdn.jsdelivr.net/npm/three@0.188.0/examples/jsm/libs/draco/gltf/"));
const scene=new THREE.Scene(),cam=new THREE.PerspectiveCamera(35,1,.01,1e5),ren=new THREE.WebGLRenderer({antialias:true}),ctl=new OrbitControls(cam,ren.domElement),clock=new THREE.Clock(),dots=new THREE.Group();
$("view").append(ren.domElement);scene.add(new THREE.HemisphereLight(0xffffff,0x444444,2.5),dots);
new ResizeObserver(()=>{const w=$("view").clientWidth;ren.setSize(w,440);cam.aspect=w/440;cam.updateProjectionMatrix()}).observe($("view"));
let helper,active,files=[],buffer,draco,model,holder,clips=[],rigged=false,mixer,H=1,marks=[],pick=-1;
ren.setAnimationLoop(()=>{const d=clock.getDelta();mixer?.update(d);ren.render(scene,cam)});
function show(o){if(holder)scene.remove(holder);holder=o;scene.add(o);mixer=new THREE.AnimationMixer(o)}
const SHOWN={0:["chin (under lips)",0x22d3ee],2:["elbow",0xfacc15],3:["wrist",0x4ade80],4:["groin",0xf472b6],5:["knee",0xfb923c]};
function drawDots(){dots.clear();marks.forEach((p,i)=>{if(!SHOWN[i])return;for(const d of p.x?[1,-1]:[1]){const m=new THREE.Mesh(new THREE.SphereGeometry(H*.012),new THREE.MeshBasicMaterial({color:i===pick?0xffffff:SHOWN[i][1],depthTest:false}));m.renderOrder=1;m.position.set(p.x*d,p.y,p.z);dots.add(m)}})}
function buttons(){$("anims").innerHTML="";clips.forEach(c=>{const b=document.createElement("button");b.textContent=c.name;b.onclick=()=>{dots.visible=false;mixer.stopAllAction();mixer.clipAction(c).play();active=c;[...$("anims").children].forEach(x=>x.classList.toggle("on",x===b));say("▶ Playing: "+c.name)};$("anims").append(b)})}
function prepare(){if(helper){scene.remove(helper);helper=null}active=null;$("rig").textContent="Rig character";$("bones").disabled=true;model.updateMatrixWorld(true);const box=new THREE.Box3().setFromObject(model),c=box.getCenter(new THREE.Vector3()),s=box.getSize(new THREE.Vector3());H=s.y||1;
const g=new THREE.Group();g.add(model);model.position.x-=c.x;model.position.y-=box.min.y;model.position.z-=c.z;show(g);
cam.position.set(0,H*.6,Math.max(H,s.x)*2);ctl.target.set(0,H*.5,0);ctl.update();marks=detect(g);pick=-1;dots.visible=!rigged;if(rigged)dots.clear();else drawDots()}
$("file").onchange=async e=>{files=[...e.target.files];if(!files.length)return;$("down").disabled=$("next").disabled=$("rig").disabled=$("turn").disabled=true;
try{say("Reading...");buffer=await files[0].arrayBuffer();draco=new TextDecoder().decode(buffer.slice(20,20+new DataView(buffer).getUint32(12,true))).includes("KHR_draco");
const g=await loader.parseAsync(buffer.slice(0),"");model=g.scene;clips=g.animations;rigged=false;turned=false;model.traverse(o=>{if(o.isSkinnedMesh)rigged=true});prepare();buttons();$("rig").disabled=$("turn").disabled=rigged;$("down").disabled=$("next").disabled=!rigged;say(rigged?"Already rigged: its own animations are below.":"Ready. Check the markers, then rig.")}catch(x){say("Could not read: "+x.message)}};
let turned=false;
$("turn").onclick=()=>{const g=new THREE.Group();g.rotation.y=Math.PI/2;g.add(model);model=g;turned=true;prepare()};
Object.entries(SHOWN).forEach(([k,[n,col]])=>{const i=+k,b=document.createElement("button");b.textContent="● "+n;b.style.color="#"+col.toString(16).padStart(6,"0");b.onclick=()=>{pick=i;[...$("marks").children].forEach(x=>x.classList.toggle("on",x===b));drawDots()};$("marks").append(b)});
let down;ren.domElement.onpointerdown=e=>down=[e.clientX,e.clientY];
ren.domElement.onpointerup=e=>{if(pick<0||rigged||!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>6)return;const r=ren.domElement.getBoundingClientRect(),ray=new THREE.Raycaster();
ray.setFromCamera(new THREE.Vector2((e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2),cam);const sides=new Map();holder.traverse(o=>{if(o.isMesh)for(const m of [o.material].flat()){sides.set(m,m.side);m.side=THREE.DoubleSide}});
const hit=ray.intersectObject(holder,true);sides.forEach((s,m)=>m.side=s);if(!hit.length)return;const p=hit[0].point.clone();if(hit[1])p.lerp(hit[1].point,.5);p.x=pick===0||pick===4?0:Math.abs(p.x);if(pick===3){const move=p.clone().sub(marks[3]);for(let k=7;k<12;k++)marks[k].add(move)}marks[pick]=p;drawDots()};
$("rig").onclick=async()=>{try{say("⏳ Rigging, please wait...");$("rig").textContent="⏳ Rigging...";$("rig").disabled=true;await new Promise(r=>setTimeout(r,60));const r=build(model,marks,$("fingers").checked);rigged=true;show(r.group);clips=animations(r);buttons();dots.visible=false;helper=new THREE.SkeletonHelper(r.group);helper.material.depthTest=false;scene.add(helper);$("bones").disabled=false;$("down").disabled=$("next").disabled=false;$("rig").disabled=$("turn").disabled=true;[...$("anims").children].find(x=>x.textContent==="Walk").click();$("rig").textContent="✓ Rigged";say("✓ Rig complete. Walk is playing. Tap any animation below to test it.");$("view").scrollIntoView({behavior:"smooth",block:"center"})}catch(x){$("rig").textContent="Rig character";$("rig").disabled=false;say("✗ Could not rig: "+x.message)}};
const save=(data,name)=>{const a=document.createElement("a");a.href=URL.createObjectURL(new Blob([data]));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};
async function result(){mixer.stopAllAction();holder.traverse(o=>o.isSkinnedMesh&&o.skeleton.pose());return new GLTFExporter().parseAsync(holder,{binary:true,animations:clips})}
$("down").onclick=async()=>{try{save(await result(),"rigged-character.glb");if(active)mixer.clipAction(active).play();say("✓ Saved rigged-character.glb")}catch(x){say("Failed: "+x.message)}};
$("next").onclick=async()=>{try{await store({v:VERSION,data:await result()});location.href="animate.html"}catch(x){say("Failed: "+x.message)}};
$("bones").onclick=()=>{if(helper)helper.visible=!helper.visible};
$("ver").textContent="Engine "+VERSION+" loaded";
