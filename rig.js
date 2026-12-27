import * as THREE from "three";
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z);
export const VERSION="v11";
export const NAMES=["chin","shoulder","elbow","wrist","groin","knee","ankle","thumb tip","index tip","middle tip","ring tip","little tip"];
export function detect(model){model.updateMatrixWorld(true);const pts=[];model.traverse(o=>{if(o.isMesh){const p=o.geometry.attributes.position;for(let i=0;i<p.count;i++)pts.push(V().fromBufferAttribute(p,i).applyMatrix4(o.matrixWorld))}});
const box=new THREE.Box3().setFromPoints(pts),c=box.getCenter(V()),H=box.max.y-box.min.y,W=(box.max.x-box.min.x)/2;pts.forEach(p=>p.sub(V(c.x,box.min.y,c.z)));
const M=guess(V(W*2,H,box.max.z-box.min.z));
const slice=x=>{const b=new THREE.Box3();for(const p of pts)if(Math.abs(p.x-x)<H*.015&&p.y>H*.4)b.expandByPoint(p);return b};
let sx=H*.11;for(let x=H*.06;x<W*.7;x+=H*.01){const b=slice(x);if(!b.isEmpty()&&b.max.y-b.min.y<H*.15){sx=x;break}}
[sx,sx+(W-sx)*.41,sx+(W-sx)*.76].forEach((x,i)=>{const b=slice(x);if(!b.isEmpty()){const m=b.getCenter(V());M[i+1].set(x,m.y,m.z)}});
const hand=slice(W*.93);if(!hand.isEmpty()){const m=hand.getCenter(V()),d=hand.max.z-hand.min.z;[.5,.3,0,-.25,-.45].forEach((f,k)=>M[7+k].set(W*[.9,.98,1,.98,.94][k],m.y,m.z+d*f))}
const tipX=W,sh=M[1].x;let best=Infinity,wx=sh+(tipX-sh)*.62;
for(let x=sh+(tipX-sh)*.57;x<sh+(tipX-sh)*.74;x+=H*.008){const b=slice(x);if(b.isEmpty())continue;const t=b.max.y-b.min.y+b.max.z-b.min.z;if(t<best){best=t;wx=x}}
for(const [i,x] of [[3,wx],[2,sh+(wx-sh)*.52]]){const b=slice(x);if(!b.isEmpty()){const c=b.getCenter(V());M[i].set(x,c.y,c.z)}}
// groin: the lowest height at which the two legs meet
let gy=H*.47;for(let y=H*.25;y<H*.56;y+=H*.005){if(pts.some(p=>Math.abs(p.x)<H*.006&&Math.abs(p.y-y)<H*.006)){gy=y;break}}
M[4].y=THREE.MathUtils.clamp(gy+H*.015,H*.4,H*.53);M[5].y=M[6].y+(M[4].y-M[6].y)*.52;
// chin: walking up from the neck, the first height where the face juts forward
const front=y=>pts.reduce((m,p)=>Math.abs(p.x)<H*.02&&Math.abs(p.y-y)<H*.006?Math.max(m,p.z):m,-Infinity);
let neck=Infinity,ny=M[1].y;for(let y=M[1].y+H*.01;y<M[1].y+H*.09;y+=H*.005){const z=front(y);if(z>-Infinity&&z<neck){neck=z;ny=y}}
let cy=ny+H*.03;for(let y=ny;y<H*.93;y+=H*.004){if(front(y)>neck+H*.028){cy=y;break}}
cy+=H*.012;M[0].set(0,cy,front(cy));return M}
export function guess(s){const H=s.y,W=s.x/2,P=(x,y,z=0)=>V(x,y*H,z),a=H*.11,l=W-a;
return [P(0,.87),P(a,.8),P(a+l*.41,.8),P(a+l*.76,.8),P(0,.5),P(H*.065,.28),P(H*.065,.05),...[[.88,.05],[.98,.025],[1,0],[.98,-.02],[.93,-.04]].map(([x,z])=>P(W*x,.8,H*z))]}
function bake(o){const g=o.geometry.clone();g.applyMatrix4(o.matrixWorld);const m=new THREE.Matrix3().setFromMatrix4(o.matrixWorld);
for(const list of Object.values(g.morphAttributes))list.forEach(a=>a.applyMatrix3(m));return g}
export function build(model,M,fingers){model.updateMatrixWorld(true);const parts=[];model.traverse(o=>{if(o.isSkinnedMesh)throw new Error("Already rigged.");if(o.isMesh)parts.push([bake(o),o.material,o])});
if(!parts.length)throw new Error("No mesh found.");
const box=new THREE.Box3();parts.forEach(([g])=>{g.computeBoundingBox();box.union(g.boundingBox)});const c=box.getCenter(V()),H=box.max.y-box.min.y;
parts.forEach(([g])=>g.translate(-c.x,-box.min.y,-c.z));
const [chin,sh,el,wr,gr,kn,an,...tips]=M,bones=[],info=[],at={},align={};
function bone(name,parent,pos,end,kind,side=0){const b=new THREE.Bone();b.name=name;at[name]=pos;b.position.copy(pos);if(parent){b.position.sub(at[parent.name]);parent.add(b)}bones.push(b);info.push({seg:new THREE.Line3(pos,end),kind,side});return b}
const y=v=>V(0,v,gr.z),top=sh.y,h0=gr.y+H*.02,s1=THREE.MathUtils.lerp(h0,top,.3),s2=THREE.MathUtils.lerp(h0,top,.6);
const hips=bone("hips",null,y(h0),y(s1),"body"),spine=bone("spine",hips,y(s1),y(s2),"body"),chest=bone("chest",spine,y(s2),y(top),"body");
const neck=bone("neck",chest,y(top),y(chin.y),"neck");bone("head",neck,y(chin.y),y(H),"head");
for(const [t,d] of [["L",1],["R",-1]]){const m=v=>V(v.x*d,v.y,v.z);
align[t]=new THREE.Quaternion().setFromUnitVectors(m(wr).sub(m(sh)).normalize(),V(d,0,0));
const collar=bone("collar"+t,chest,V(d*H*.012,top,sh.z),m(sh),"none",d),u=bone("upperArm"+t,collar,m(sh),m(el),"arm",d),f=bone("foreArm"+t,u,m(el),m(wr),"arm",d),hand=bone("hand"+t,f,m(wr),m(wr).lerp(m(tips[2]),fingers?.45:1),"hand",d);
if(fingers)tips.forEach((tip,k)=>{const a=m(wr).lerp(m(tip),.45),b=m(wr).lerp(m(tip),.72),p=bone("finger"+k+"a"+t,hand,a,b,"hand",d);bone("finger"+k+"b"+t,p,b,m(tip),"hand",d)});
const hip=V(kn.x*d,gr.y,gr.z),th=bone("thigh"+t,hips,hip,m(kn),"leg",d),sn=bone("shin"+t,th,m(kn),m(an),"leg",d);bone("foot"+t,sn,m(an),V(an.x*d,H*.01,an.z+H*.09),"leg",d)}
const group=new THREE.Group();group.add(hips);group.updateMatrixWorld(true);const skel=new THREE.Skeleton(bones),q=V();
const armDir=wr.clone().sub(sh),len2=armDir.lengthSq();
// Vertices at the same position share one node, so UV seams and clothing edges never split.
const ids=new Map(),pos=[],links=[],maps=parts.map(([g])=>{const p=g.attributes.position,map=[];for(let i=0;i<p.count;i++){const v=V().fromBufferAttribute(p,i),k=v.toArray().map(n=>Math.round(n/H*1e4)).join();if(!ids.has(k)){ids.set(k,pos.length);pos.push(v);links.push(new Set())}map.push(ids.get(k))}
const ix=g.index,n=ix?ix.count:p.count;for(let i=0;i<n;i+=3){const t=[0,1,2].map(j=>map[ix?ix.getX(i+j):i+j]);for(const a of t)for(const b of t)if(a!==b)links[a].add(b)}return map});
const field=voxels(parts,pos,info,H);
let W=pos.map((v,vi)=>{const side=Math.sign(v.x),m=V(Math.abs(v.x),v.y,v.z),along=m.clone().sub(sh).dot(armDir)/len2,found=[];
info.forEach((o,j)=>{if(o.kind==="none"||o.side&&side*o.side<0)return;const arm=o.kind==="arm"||o.kind==="hand";if(arm&&m.x<sh.x*.9)return;if(o.kind==="arm"&&m.x<sh.x*1.35){o.seg.closestPointToPoint(m,true,q);if(m.distanceTo(q)>H*.075)return}if(o.kind==="hand"&&along<.93)return;if(o.kind==="arm"&&along>1.08)return;if(o.kind==="leg"&&v.y>gr.y+H*.04)return;if(o.kind==="head"&&v.y<chin.y-H*.02)return;
o.seg.closestPointToPoint(v,true,q);const g=field[j][vi];found.push([g<Infinity?g+v.distanceTo(q)/H*.15:1+v.distanceTo(q)/H,j])});
if(!found.length)found.push([0,0]);found.sort((a,b)=>a[0]-b[0]);const w=new Map(),top2=found.slice(0,4).map(([d,j])=>[j,1/((d+.006)**5)]),sum=top2.reduce((s,x)=>s+x[1],0);top2.forEach(([j,x])=>w.set(j,x/sum));return w});
const soft=i=>info.every((o,j)=>o.kind!=="hand"||!W[i].has(j));
for(let it=0;it<6;it++)W=W.map((w,i)=>{if(!soft(i)||!links[i].size)return w;const r=new Map();w.forEach((x,j)=>r.set(j,x*.5));links[i].forEach(n=>W[n].forEach((x,j)=>r.set(j,(r.get(j)||0)+x*.5/links[i].size)));return r});
const axis=el.clone().sub(sh).normalize(),upper={"1":bones.findIndex(b=>b.name==="upperArmL"),"-1":bones.findIndex(b=>b.name==="upperArmR")};
const S=THREE.MathUtils.smoothstep,bi=n=>bones.findIndex(b=>b.name===n);
W=W.map((w,i)=>{const v=pos[i],side=Math.sign(v.x)||1,t2=side>0?"L":"R",m=V(Math.abs(v.x),v.y,v.z).sub(sh),t=m.dot(axis)/H,off=m.clone().addScaledVector(axis,-t*H).length()/H;
if(off>.13||t>.12||Math.abs(v.x)<sh.x*.3||v.y<sh.y-H*.11||v.y>sh.y+H*.08)return w;
let have=0;w.forEach((x,j)=>{if(info[j].kind==="arm")have+=x});
// blend the arm in gradually, fading out below the armpit and into the chest
const near=S(off,.08,.13),f=THREE.MathUtils.lerp(S(t,-.07,.11),have,near);
const g=.8*S(Math.abs(v.x),sh.x*.3,sh.x)*S(v.y,sh.y-H*.09,sh.y)*(1-S(v.y,sh.y+H*.04,sh.y+H*.08));
const r=new Map();let other=0;w.forEach((x,j)=>{if(info[j].kind!=="arm")other+=x});
const add=(j,x)=>r.set(j,(r.get(j)||0)+x);if(other>0)w.forEach((x,j)=>{if(info[j].kind!=="arm")add(j,x/other*(1-f)*(1-g))});else add(2,(1-f)*(1-g));
add(bi("collar"+t2),(1-f)*g);add(bi("upperArm"+t2),f);return r});
parts.forEach(([g,mat,src],n)=>{const count=g.attributes.position.count,I=new Uint16Array(count*4),F=new Float32Array(count*4);
maps[n].forEach((node,i)=>{const best=[...W[node]].sort((a,b)=>b[1]-a[1]).slice(0,4),s=best.reduce((t,x)=>t+x[1],0);best.forEach(([j,x],k)=>{I[i*4+k]=j;F[i*4+k]=x/s})});
g.setAttribute("skinIndex",new THREE.BufferAttribute(I,4));g.setAttribute("skinWeight",new THREE.BufferAttribute(F,4));const mesh=new THREE.SkinnedMesh(g,mat);mesh.name=src.name;mesh.morphTargetInfluences&&src.morphTargetInfluences&&(mesh.morphTargetInfluences=[...src.morphTargetInfluences]);group.add(mesh);mesh.bind(skel,mesh.matrixWorld)});
return {group,...fit({pos,W,info,H,sh,el,wr,chin,tip:tips[2]}),H,align,rest:at.hips,fingers}}
// Distance from each bone measured THROUGH the body, so an arm cannot pull on the chest next to it.
function voxels(parts,pos,info,H){const c=H/110,box=new THREE.Box3().setFromPoints(pos).expandByScalar(c*3),n=box.getSize(V()).divideScalar(c).ceil(),nx=n.x,ny=n.y,nz=n.z,N=nx*ny*nz;
const id=p=>{const x=Math.floor((p.x-box.min.x)/c),y=Math.floor((p.y-box.min.y)/c),z=Math.floor((p.z-box.min.z)/c);return x<0||y<0||z<0||x>=nx||y>=ny||z>=nz?-1:x+nx*(y+ny*z)};
const type=new Uint8Array(N),t=V(),A=V(),B=V(),C=V();
for(const [g] of parts){const p=g.attributes.position,ix=g.index,count=ix?ix.count:p.count;for(let i=0;i<count;i+=3){[A,B,C].forEach((v,j)=>v.fromBufferAttribute(p,ix?ix.getX(i+j):i+j));
const steps=Math.max(1,Math.ceil(Math.max(A.distanceTo(B),B.distanceTo(C),C.distanceTo(A))/c*2));for(let u=0;u<=steps;u++)for(let w=0;w<=steps-u;w++){t.copy(A).multiplyScalar(1-(u+w)/steps).addScaledVector(B,u/steps).addScaledVector(C,w/steps);const k=id(t);if(k>=0)type[k]=1}}}
const near=[];for(let z=-1;z<2;z++)for(let y=-1;y<2;y++)for(let x=-1;x<2;x++)if(x||y||z)near.push([x+nx*(y+ny*z),[10,14,17][Math.abs(x)+Math.abs(y)+Math.abs(z)-1]]);
const stack=[0];type[0]=2;while(stack.length){const k=stack.pop(),x=k%nx,y=Math.floor(k/nx)%ny,z=Math.floor(k/nx/ny);for(const [ok,m] of [[x>0,k-1],[x<nx-1,k+1],[y>0,k-nx],[y<ny-1,k+nx],[z>0,k-nx*ny],[z<nz-1,k+nx*ny]])if(ok&&!type[m]){type[m]=2;stack.push(m)}}
const solid=i=>type[i]!==2,at=pos.map(id);
return info.map(o=>{const dist=new Int32Array(N).fill(1e9),buckets=[[]],seed=k=>{dist[k]=0;buckets[0].push(k)};
for(let i=0;i<=80;i++){const k=id(o.seg.at(i/80,t));if(k>=0&&solid(k))seed(k)}
if(!buckets[0].length){o.seg.at(.5,t);let best=0,bd=Infinity;pos.forEach((p,i)=>{const d=p.distanceToSquared(t);if(d<bd){bd=d;best=i}});seed(at[best])}
for(let d=0;d<buckets.length;d++)for(const k of buckets[d]||[]){if(dist[k]!==d)continue;for(const [off,cost] of near){const m=k+off,nd=d+cost;if(m>=0&&m<N&&solid(m)&&nd<dist[m]){dist[m]=nd;(buckets[nd]||=[]).push(m)}}}
return at.map(k=>dist[k]<1e9?dist[k]/10*c/H:Infinity)})}
// Measure this particular body: how close the arms can hang, and where its brow and chest are.
function fit({pos,W,info,H,sh,el,wr,chin,tip}){const body=pos.filter((p,i)=>{let a=0;W[i].forEach((w,j)=>{if(info[j].kind==="arm"||info[j].kind==="hand")a+=w});return a<.2&&Math.abs(p.x)<sh.x*1.5});
const len=wr.distanceTo(sh),halfAt=y=>body.reduce((m,p)=>Math.abs(p.y-y)<H*.02?Math.max(m,Math.abs(p.x)):m,0);
let down=84;for(;down>60;down-=2){const c=Math.cos(down*Math.PI/180),n=Math.sin(down*Math.PI/180);if([.65,.82,1,1.15].every(f=>sh.x+len*f*c>halfAt(sh.y-len*f*n)+H*.018))break}
const front=(y,x)=>body.reduce((m,p)=>Math.abs(p.y-y)<H*.03&&Math.abs(Math.abs(p.x)-x)<H*.04?Math.max(m,p.z):m,0);
const brow=chin.y+(H-chin.y)*.55;return {down,arm:{sh,el,wr,hand:tip.distanceTo(wr)},brow:V(H*.06,brow,front(brow,H*.06)+H*.012),chest:front(sh.y-H*.1,H*.02)}}
// Two-bone IK: put the wrist on a target, so gestures fit any arm length and head size.
function pose(r,d,target,pole,handDir,palm){const m=v=>V(v.x*d,v.y,v.z),S=m(r.arm.sh),E=m(r.arm.el),Wr=m(r.arm.wr),l1=S.distanceTo(E),l2=E.distanceTo(Wr);
const to=target.clone().sub(S),dist=THREE.MathUtils.clamp(to.length(),Math.abs(l1-l2)+1e-4,(l1+l2)*.999);to.normalize();
const cos=THREE.MathUtils.clamp((l1*l1+dist*dist-l2*l2)/(2*l1*dist),-1,1),side=pole.clone().addScaledVector(to,-pole.dot(to)).normalize();
const elbow=S.clone().addScaledVector(to,l1*cos).addScaledVector(side,l1*Math.sqrt(1-cos*cos)),wrist=S.clone().addScaledVector(to,dist);
const basis=(x,n)=>{const a=x.clone().normalize(),y=n.clone().addScaledVector(a,-n.dot(a)).normalize();return new THREE.Matrix4().makeBasis(a,y,a.clone().cross(y))};
const full=(rest,dir,n)=>new THREE.Quaternion().setFromRotationMatrix(basis(dir,n).multiply(basis(rest,V(0,-1,0)).transpose()));
const rf=Wr.clone().sub(E),fdir=wrist.clone().sub(elbow),u=new THREE.Quaternion().setFromUnitVectors(E.clone().sub(S).normalize(),elbow.clone().sub(S).normalize());
const plain=new THREE.Quaternion().setFromUnitVectors(rf.clone().normalize().applyQuaternion(u),fdir.clone().normalize()).multiply(u),hd=handDir||fdir;
const f=plain.clone().slerp(full(rf,fdir,palm),.5),h=full(rf,hd,palm);
return {upperArm:u,foreArm:u.clone().invert().multiply(f),hand:f.clone().invert().multiply(h)}}
function gestures(r,clip){const H=r.H,sy=r.arm.sh.y,sx=r.arm.sh.x,T=[...Array(33).keys()].map(i=>clip.duration*i/32);
for(const [t,d] of [["L",1],["R",-1]]){const frames=T.map((_,i)=>{const p=i/32*Math.PI*2;
if(clip.name==="Wave"&&d<0){const l1=r.arm.el.distanceTo(r.arm.sh),l2=r.arm.wr.distanceTo(r.arm.el),el=V(-sx,sy,0).addScaledVector(V(-1,-.45,.3).normalize(),l1),dir=V(-.15-.35*Math.sin(p*2),1,.15).normalize();return pose(r,d,el.clone().addScaledVector(dir,l2),V(-.4,-1,.2),dir,V(0,0,1))}
if(clip.name==="Salute"&&d<0){const dir=V(1,.45,-.1).normalize(),tip=V(-r.brow.x,r.brow.y,r.brow.z);return pose(r,d,tip.addScaledVector(dir,-r.arm.hand),V(-1,-.25,.35),dir,V(0,-1,.6))}
if(clip.name==="Clap"){const gap=r.arm.hand*.6+H*(.004+.07*Math.max(0,Math.sin(p))),x=d*gap,y=sy-H*.06,reach=r.arm.sh.distanceTo(r.arm.el)+r.arm.el.distanceTo(r.arm.wr),z=Math.min(r.chest+H*.07,Math.sqrt(Math.max(0,.95*reach*reach-(sx-gap)**2-(H*.06)**2)));return pose(r,d,V(x,y,z),V(d,-.7,0),V(-d*.6,.35,.7).normalize(),V(-d,0,0))}
return null});
if(!frames[0])continue;for(const bone of ["upperArm","foreArm","hand"]){const name=bone+t+".quaternion";clip.tracks=clip.tracks.filter(k=>k.name!==name);clip.tracks.push(new THREE.QuaternionKeyframeTrack(name,T,frames.flatMap(f=>f[bone].toArray())))}}}
// The collar bone takes part of every arm movement, as a real shoulder does.
function collarShare(clip){for(const t of ["L","R"]){const arm=clip.tracks.find(k=>k.name==="upperArm"+t+".quaternion");if(!arm)continue;const collar=[],v=arm.values,I=new THREE.Quaternion();
for(let i=0;i<v.length;i+=4){const q=new THREE.Quaternion().fromArray(v,i),angle=I.angleTo(q),c=I.clone().slerp(q,angle?Math.min(.18,.24/angle):0);collar.push(...c.toArray());c.invert().multiply(q).toArray(v,i)}
clip.tracks.push(new THREE.QuaternionKeyframeTrack("collar"+t+".quaternion",arm.times,collar))}}
export function animations(r){const list=makeClips(r.H,r.down),Q=THREE.Quaternion;
const extra=(name,curl)=>{const c=list[0].clone();c.name=name;c.curl=curl;return c};if(r.fingers)list.push(extra("Fist",75),extra("Open hands",0));
for(const clip of list){for(const t of clip.tracks){const [bone,prop]=t.name.split("."),v=t.values;
if(prop==="position"){for(let i=0;i<v.length;i+=3){v[i]+=r.rest.x;v[i+1]+=r.rest.y-r.H*.52;v[i+2]+=r.rest.z}continue}
const m=bone.match(/^(upperArm|foreArm)([LR])$/);if(!m)continue;const a=r.align[m[2]],inv=a.clone().invert();
for(let i=0;i<v.length;i+=4){const x=new Q().fromArray(v,i);(m[1]==="upperArm"?x.multiply(a):x.premultiply(inv).multiply(a)).toArray(v,i)}}
if(r.fingers)for(const [s,d] of [["L",1],["R",-1]])for(let k=1;k<5;k++)for(const j of ["a","b"]){const a=r.align[s],x=a.clone().invert().multiply(new Q().setFromAxisAngle(V(0,0,1),-d*THREE.MathUtils.degToRad(clip.curl??12))).multiply(a).toArray();
clip.tracks.push(new THREE.QuaternionKeyframeTrack("finger"+k+j+s+".quaternion",[0,clip.duration],[...x,...x]))}
gestures(r,clip);collarShare(clip)}
return list}
function makeClips(H,D){const rad=THREE.MathUtils.degToRad,q=(x=0,y=0,z=0)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(x),rad(y),rad(z))),S=Math.sin,M=Math.max,A=Math.abs;
const names=["hips","spine","chest","neck","upperArmL","upperArmR","foreArmL","foreArmR","thighL","thighR","shinL","shinR"];
function clip(name,dur,fn){const T=[],F=[],pos=[];for(let i=0;i<=32;i++){const p=i/32*Math.PI*2,o={},m=[0,0];for(const n of names)o[n]=q();o.upperArmL=q(0,0,-D);o.upperArmR=q(0,0,D);o.foreArmL=q(0,-10,0);o.foreArmR=q(0,10,0);
fn(p,o,m,M(0,S(p)));T.push(dur*i/32);F.push(o);pos.push(H*m[0],H*(.52+m[1]),0)}
const tr=names.map(n=>new THREE.QuaternionKeyframeTrack(n+".quaternion",T,F.flatMap(f=>f[n].toArray())));tr.push(new THREE.VectorKeyframeTrack("hips.position",T,pos));return new THREE.AnimationClip(name,dur,tr)}
const gait=(leg,knee,arm,elbow,lean,bob)=>(p,o,m)=>{o.spine=q(lean);for(const [t,d,ph] of [["L",1,0],["R",-1,Math.PI]]){o["thigh"+t]=q(-leg*S(p+ph));o["shin"+t]=q(knee*M(0,Math.cos(p+ph)));o["upperArm"+t]=q(arm*S(p+ph)).multiply(q(0,0,-D*d));o["foreArm"+t]=q(0,-elbow*d,0)}m[1]=bob*A(Math.cos(p))};
const squat=(o,m,k)=>{for(const t of ["L","R"]){o["thigh"+t]=q(-80*k);o["shin"+t]=q(95*k)}o.spine=q(22*k);m[1]=-.17*k};
return [
clip("Idle",2.4,(p,o)=>{o.chest=q(2*S(p))}),
clip("Walk",1.1,gait(28,45,22,18,3,.012)),
clip("Run",.7,gait(45,85,40,75,12,.03)),
clip("Sneak",1.8,(p,o,m)=>{gait(25,60,12,60,30,0)(p,o,m);o.neck=q(-20);m[1]=-.06}),
clip("Jump",1.2,(p,o,m,k)=>{squat(o,m,k*.5);o.upperArmL=q(0,0,-D+120*k);o.upperArmR=q(0,0,D-120*k);m[1]=.18*k}),
clip("Wave",1.6,(p,o)=>{o.upperArmR=q(0,0,-5);o.foreArmR=q(0,0,-85+25*S(p*3))}),
clip("Salute",2.4,(p,o)=>{o.upperArmR=q(0,0,-8);o.foreArmR=q(0,35,-140)}),
clip("Clap",.8,(p,o)=>{const k=M(0,S(p));o.upperArmL=q(0,-85-22*k,-15);o.upperArmR=q(0,85+22*k,15)}),
clip("Cheer",1,(p,o,m,k)=>{o.upperArmL=q(0,0,65+15*S(p));o.upperArmR=q(0,0,-65-15*S(p));m[1]=.06*A(S(p))}),
clip("Dance",2,(p,o,m)=>{o.spine=q(0,0,10*S(p));o.neck=q(0,0,-8*S(p));o.upperArmL=q(0,0,-20+55*S(p));o.upperArmR=q(0,0,20+55*S(p));o.foreArmL=q(0,-50,0);o.foreArmR=q(0,50,0);for(const t of ["L","R"]){o["thigh"+t]=q(-14*A(S(p*2)));o["shin"+t]=q(28*A(S(p*2)))}m[0]=.04*S(p);m[1]=-.02*A(S(p*2))}),
clip("Twist",1.4,(p,o)=>{o.spine=q(0,30*S(p));o.chest=q(0,20*S(p));o.upperArmL=q(0,0,-35);o.upperArmR=q(0,0,35);o.foreArmL=q(0,-90,0);o.foreArmR=q(0,90,0)}),
clip("Punch",.9,(p,o)=>{for(const [t,d,ph] of [["L",1,0],["R",-1,Math.PI]]){const k=M(0,S(p+ph));o["upperArm"+t]=q(0,-90*d*k,-70*d*(1-k));o["foreArm"+t]=q(0,-120*d*(1-k),0)}o.chest=q(0,-18*S(p))}),
clip("Kick",1.3,(p,o,m,k)=>{o.thighR=q(-95*k);o.shinR=q(50*S(p*2)>0?50*S(p*2):0);o.spine=q(-10*k);o.upperArmL=q(0,0,-50);o.upperArmR=q(0,0,50)}),
clip("Squat",2,(p,o,m)=>{const k=(1-Math.cos(p))/2;squat(o,m,k);o.upperArmL=q(0,-85*k,-D*(1-k));o.upperArmR=q(0,85*k,78*(1-k))}),
clip("Sit",3,(p,o,m)=>{for(const t of ["L","R"]){o["thigh"+t]=q(-88);o["shin"+t]=q(88)}o.chest=q(2*S(p));o.foreArmL=q(0,-45,0);o.foreArmR=q(0,45,0);m[1]=-.22}),
clip("Bow",2.4,(p,o,m,k)=>{o.spine=q(40*k);o.chest=q(18*k);o.neck=q(12*k)}),
clip("Look around",3,(p,o)=>{o.neck=q(0,55*S(p));o.chest=q(0,12*S(p))})]}
