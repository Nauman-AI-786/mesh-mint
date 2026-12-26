import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "meshoptimizer";
import { compressGLB, inspectGLB, undraco } from "./compressor.js";

const $ = id => document.getElementById(id);
const state = { file: null, originalBuffer: null, outputBlob: null, outputName: "optimized.glb", controllers: [], viewers: [], busy: false };
const formatBytes = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : `${(n/1048576).toFixed(2)} MB`;
const setStatus = (message, type="") => { $("statusMessage").textContent = message; $("statusMessage").className = `status-message ${type}`; };
function progress(percent, label) { $("progressFill").style.width = `${percent}%`; $("progressPercent").textContent = `${percent}%`; $("progressLabel").textContent = label; }
function resetResults(keepStats) {
  $("savedPercent").innerHTML = `—<small>%</small>`; $("savingBar").style.width = "0%"; $("savingCaption").textContent = "Compress a model to see your results.";
  $("outputSize").textContent = "—";
  if (!keepStats) $("originalSize").textContent = $("triangleCount").textContent = $("textureCount").textContent = "—";
  $("resultNotice").textContent = "Your model statistics will appear here after loading.";
  $("downloadBtn").disabled = true; state.outputBlob = null;
}
class ModelViewer {
  constructor(element, prefix) {
    this.element = element; this.prefix = prefix; this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x1c1f24);
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.01, 1000); this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2)); this.renderer.outputColorSpace = THREE.SRGBColorSpace; this.renderer.toneMapping = THREE.ACESFilmicToneMapping; this.renderer.toneMappingExposure = 1.15;
    this.element.innerHTML = ""; this.element.appendChild(this.renderer.domElement);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true; this.controls.dampingFactor = .07; this.controls.minDistance = .1; this.controls.maxDistance = 500;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x343b47, 2));
    const key = new THREE.DirectionalLight(0xffffff, 2.1); key.position.set(4, 7, 5); this.scene.add(key);
    const rim = new THREE.DirectionalLight(0xb7f34a, 1.1); rim.position.set(-5, 2, -4); this.scene.add(rim);
    this.grid = new THREE.GridHelper(10, 20, 0x454b52, 0x30353b); this.grid.position.y = -0.001; this.scene.add(this.grid);
    this.loader = new GLTFLoader(); this.loader.setMeshoptDecoder(MeshoptDecoder);
    this.mixer = null; this.actions = []; this.model = null; this.frame = null; this.resizeObserver = new ResizeObserver(() => this.resize()); this.resizeObserver.observe(element);
    this.clock = new THREE.Clock(); this.animate = this.animate.bind(this); this.frame = requestAnimationFrame(this.animate);
  }
  async load(buffer) {
    this.clearModel();
    const gltf = await this.loader.parseAsync(buffer.slice(0), "");
    this.model = gltf.scene; this.scene.add(this.model);
    const box = new THREE.Box3().setFromObject(this.model); const size = box.getSize(new THREE.Vector3()); const center = box.getCenter(new THREE.Vector3());
    this.model.position.sub(center);
    const maxDim = Math.max(size.x, size.y, size.z) || 1; this.camera.position.set(maxDim * 1.8, maxDim * 1.15, maxDim * 2.2);
    this.controls.target.set(0, 0, 0); this.controls.minDistance = maxDim * .25; this.controls.maxDistance = maxDim * 12; this.controls.update();
    this.grid.scale.setScalar(Math.max(1, maxDim * .35)); this.grid.position.y = -size.y * .52;
    this.mixer = gltf.animations.length ? new THREE.AnimationMixer(this.model) : null;
    this.actions = gltf.animations.map((clip, i) => ({ name: clip.name || `Animation ${i+1}`, action: this.mixer.clipAction(clip) }));
    this.populateAnimations();
    this.resize();
    return this.actions.length;
  }
  populateAnimations() {
    const select = $(`${this.prefix}Animation`), play = $(`${this.prefix}Play`), reset = $(`${this.prefix}Reset`);
    select.innerHTML = "";
    if (!this.actions.length) { select.add(new Option("No animations", "")); select.disabled = true; play.disabled = true; }
    else { this.actions.forEach((a,i) => select.add(new Option(a.name, String(i)))); select.disabled = false; play.disabled = false; }
    reset.disabled = false;
    this.playing = false; play.textContent = "▶";
    select.onchange = () => this.play(Number(select.value));
    play.onclick = () => this.toggle();
  }
  play(index) {
    if (!this.actions[index]) return;
    this.actions.forEach(a => a.action.stop()); this.actions[index].action.reset().play(); this.playing = true;
    $(`${this.prefix}Play`).textContent = "Ⅱ";
  }
  toggle() {
    if (!this.actions.length) return;
    if (this.playing) { this.mixer?.stopAllAction(); this.playing = false; $(`${this.prefix}Play`).textContent = "▶"; }
    else this.play(Number($(`${this.prefix}Animation`).value || 0));
  }
  reset() {
    if (!this.model) return;
    const box = new THREE.Box3().setFromObject(this.model); const size = box.getSize(new THREE.Vector3()); const maxDim = Math.max(size.x,size.y,size.z) || 1;
    this.camera.position.set(maxDim*1.8,maxDim*1.15,maxDim*2.2); this.controls.target.set(0,0,0); this.controls.update();
  }
  clearModel() {
    if (this.model) { this.scene.remove(this.model); this.model.traverse(o => { if(o.geometry) o.geometry.dispose(); if(o.material) (Array.isArray(o.material)?o.material:[o.material]).forEach(m=>m.dispose()); }); }
    this.model = null; this.mixer = null; this.actions = []; this.playing = false;
  }
  resize() {
    const w = Math.max(1,this.element.clientWidth), h = Math.max(1,this.element.clientHeight);
    this.camera.aspect = w/h; this.camera.updateProjectionMatrix(); this.renderer.setSize(w,h,false);
  }
  animate() { this.frame = requestAnimationFrame(this.animate); const dt = Math.min(this.clock.getDelta(),.05); this.mixer?.update(dt); this.controls.update(); this.renderer.render(this.scene,this.camera); }
  dispose() { cancelAnimationFrame(this.frame); this.resizeObserver.disconnect(); this.clearModel(); this.controls.dispose(); this.renderer.dispose(); }
}
let beforeViewer = new ModelViewer($("beforeViewport"),"before"), afterViewer = new ModelViewer($("afterViewport"),"after");
state.viewers.push(beforeViewer,afterViewer);
$("beforeReset").onclick = () => beforeViewer.reset(); $("afterReset").onclick = () => afterViewer.reset();
function setBusy(busy) { state.busy=busy; $("compressBtn").disabled=busy||!state.file; $("browseBtn").disabled=busy; $("removeFileBtn").disabled=busy; $("progressWrap").classList.toggle("hidden",!busy); }
function clearFile() {
  if (state.busy) return;
  state.file=null; state.originalBuffer=null; state.outputBlob=null;
  state.viewers.forEach(v => { v.dispose(); v.renderer.forceContextLoss(); });
  $("beforeViewport").innerHTML='<div class="viewport-empty"><div class="wire-cube">◇</div><span>3D PREVIEW</span></div>';
  $("afterViewport").innerHTML='<div class="viewport-empty"><div class="wire-cube">◇</div><span>OPTIMIZED PREVIEW</span></div>';
  beforeViewer = new ModelViewer($("beforeViewport"),"before"); afterViewer = new ModelViewer($("afterViewport"),"after");
  state.viewers = [beforeViewer, afterViewer];
  $("fileStrip").classList.add("hidden"); $("dropZone").classList.remove("hidden");
  $("beforeTag").textContent="WAITING FOR FILE"; $("afterTag").textContent="NOT PROCESSED";
  $("beforeReset").disabled=$("afterReset").disabled=$("beforePlay").disabled=$("afterPlay").disabled=true;
  $("beforeAnimation").disabled=$("afterAnimation").disabled=true;
  resetResults(); $("compressBtn").disabled=true; setStatus("");
}
async function loadFile(file) {
  if (state.busy) return;
  if (!file || !file.name.toLowerCase().endsWith(".glb")) { setStatus("Please choose a single .glb file. GLTF JSON and other formats are not supported.","error"); return; }
  if (file.size < 12) { setStatus("This file is too small to be a valid GLB.","error"); return; }
  clearFile();
  state.file=file; setStatus("Reading model locally…");
  try {
    const buffer=await undraco(await file.arrayBuffer());
    const stats=await inspectGLB(buffer);
    state.originalBuffer=buffer;
    $("fileName").textContent=file.name; $("fileMeta").textContent=`${formatBytes(file.size)} · ${stats.animations} animation${stats.animations===1?"":"s"}`;
    $("fileStrip").classList.remove("hidden"); $("dropZone").classList.add("hidden");
    $("originalSize").textContent=formatBytes(file.size); $("outputSize").textContent="—";
    $("triangleCount").textContent=stats.triangles.toLocaleString(); $("textureCount").textContent=stats.textures;
    $("resultNotice").textContent=`Loaded successfully · ${stats.animations} animation${stats.animations===1?"":"s"} detected.`;
    const count=await beforeViewer.load(buffer);
    $("beforeTag").textContent="MODEL LOADED"; $("beforeReset").disabled=false;
    setStatus(`Loaded ${file.name}. Drag to rotate, scroll or pinch to zoom.`, "success");
    $("compressBtn").disabled=false;
  } catch(error) {
    state.file=null; state.originalBuffer=null; resetResults();
    setStatus(`Could not read this GLB: ${error.message || "The file may be corrupt or use an unsupported extension."}`,"error");
  }
}
$("browseBtn").onclick=()=> $("fileInput").click();
$("fileInput").onchange=e=>{const f=e.target.files?.[0]; if(f) loadFile(f); e.target.value="";};
$("removeFileBtn").onclick=clearFile;
$("dropZone").addEventListener("click",e=>{if(e.target.id!=="browseBtn") $("fileInput").click();});
$("dropZone").addEventListener("dragover",e=>{e.preventDefault();$("dropZone").classList.add("dragover");});
$("dropZone").addEventListener("dragleave",()=> $("dropZone").classList.remove("dragover"));
$("dropZone").addEventListener("drop",e=>{e.preventDefault();$("dropZone").classList.remove("dragover");loadFile(e.dataTransfer.files?.[0]);});
const presets={
  high:{textureSize:"2048",webp:false,meshopt:true,prune:true,level:"high"},
  balanced:{textureSize:"1024",webp:true,meshopt:true,prune:true,level:"medium"},
  smallest:{textureSize:"512",webp:true,meshopt:true,prune:true,level:"high"}
};
let level="medium";
function applyPreset(name){const p=presets[name];level=p.level;$("textureSize").value=p.textureSize;$("webpOption").checked=p.webp;$("meshoptOption").checked=p.meshopt;$("pruneOption").checked=p.prune;document.querySelectorAll(".preset").forEach(b=>b.classList.toggle("selected",b.dataset.preset===name));}
document.querySelectorAll(".preset").forEach(b=>b.addEventListener("click",()=>applyPreset(b.dataset.preset)));
["textureSize","webpOption","meshoptOption","pruneOption"].forEach(id=>$(id).addEventListener("change",()=>document.querySelectorAll(".preset").forEach(b=>b.classList.remove("selected"))));
$("cancelBtn").onclick=()=>state.controllers.at(-1)?.abort();
$("compressBtn").onclick=async()=>{
  if(!state.file||state.busy)return;
  const controller=new AbortController();state.controllers.push(controller);setBusy(true);setStatus("");progress(1,"Starting…");resetResults(true);afterViewer.clearModel();$("afterTag").textContent="NOT PROCESSED";
  try{
        const result=await compressGLB(state.originalBuffer,{textureSize:$("textureSize").value,webp:$("webpOption").checked,meshopt:$("meshoptOption").checked,ratio:+$("ratio").value,prune:$("pruneOption").checked,level},controller.signal,p=>progress(p.percent,p.label));
    if(controller.signal.aborted)throw new DOMException("Compression cancelled.","AbortError");
    const inputSize=state.file.size, candidate=new Blob([result.output],{type:"model/gltf-binary"});
    const grew=candidate.size>=inputSize;state.outputBlob=grew?new Blob([state.originalBuffer],{type:"model/gltf-binary"}):candidate;
    state.outputName=state.file.name.replace(/\.glb$/i,"")+(grew?"-original.glb":"-optimized.glb");
    const outputSize=state.outputBlob.size, saved=grew?0:Math.max(0,(1-outputSize/inputSize)*100);
    $("savedPercent").innerHTML=`${saved.toFixed(1)}<small>%</small>`;$("savingBar").style.width=`${saved}%`;
    $("savingCaption").textContent=grew?"No size reduction — original retained.":`${formatBytes(inputSize-outputSize)} smaller than the original.`;
    $("originalSize").textContent=formatBytes(inputSize);$("outputSize").textContent=formatBytes(outputSize);
    $("triangleCount").textContent=`${result.before.triangles.toLocaleString()} → ${result.after.triangles.toLocaleString()}`;
    $("textureCount").textContent=`${result.before.textures} → ${result.after.textures}`;
    $("resultNotice").textContent=grew?"The optimized result was larger than the input. The downloadable file is the untouched original.":`Optimized successfully · ${result.animations} animation${result.animations===1?"":"s"} retained · ${result.convertedTextures} texture(s) converted/resized.${result.skippedTextures ? ` ${result.skippedTextures} texture(s) could not be read and were left unchanged.` : ""}`;
    await afterViewer.load(await state.outputBlob.arrayBuffer());
    $("afterTag").textContent=grew?"ORIGINAL RETAINED":"OPTIMIZED";$("afterReset").disabled=false;
    $("downloadBtn").disabled=false;setStatus(grew?"Compression increased the file size, so the original is kept for download.":"Your optimized GLB is ready to download.","success");
  }catch(error){
    if(error.name==="AbortError")setStatus("Compression cancelled. Your original file is unchanged.");
    else setStatus(`Compression failed: ${error.message||"Unknown processing error."}`,"error");
  }finally{setBusy(false);state.controllers.pop();}
};
$("downloadBtn").onclick=()=>{
  if(!state.outputBlob)return;
  const url=URL.createObjectURL(state.outputBlob),a=document.createElement("a");a.href=url;a.download=state.outputName;document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
};
window.addEventListener("beforeunload",()=>state.viewers.forEach(v=>v.dispose()));
