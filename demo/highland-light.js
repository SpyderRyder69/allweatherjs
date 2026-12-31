// World-space light data, shared by native and classic Highlands renderers.
// No scene-depth readback, additional renderer, or full-screen contrast pass.
import {DataTexture,RGBAFormat,LinearFilter,Vector2,Float32BufferAttribute,MathUtils} from 'three';
import {flightStonePlan,flightStoneTile} from './flight-stone.js';
import {sweepSolar,createSolarSweep} from './highland-sweep.js';
export {sweepSolar} from './highland-sweep.js';

export const lightFieldSize=768,lightFieldScale=340,contactSize=256,contactSpan=72;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const projectLight=x=>.5+.5*x/(lightFieldScale+Math.abs(x));
export const unprojectLight=u=>{const t=2*u-1;return lightFieldScale*t/Math.max(.0001,1-Math.abs(t))};
export const heightEncode=y=>Math.round(clamp((y+64)/768)*65535);
export const heightDecode=(r,g)=>((r*256+g)/65535)*768-64;
export function shadowWeather(s){
  // Keep diffuse contact shading in cloudy weather; only direct occlusion
  // loses contrast and gains a wider penumbra.
  return MathUtils.smoothstep(s.sun.y,.006,.035)*(1-.87*MathUtils.smoothstep(s.clouds??0,.35,.95))*(1-.7*(s.rain??0));
}
function map(data,size){
  const t=new DataTexture(data,size,size,RGBAFormat);t.minFilter=t.magFilter=LinearFilter;t.needsUpdate=true;
  return t;
}
export function buildLightField(bedAt,stands,size=lightFieldSize){
  const bytes=new Uint8Array(size*size*4);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const px=clamp(unprojectLight((x+.5)/size),-12000,12000),pz=clamp(unprojectLight((z+.5)/size),-12000,12000);
    const h=heightEncode(bedAt(px,pz)),i=4*(z*size+x);bytes[i]=h>>8;bytes[i+1]=h&255;
  }
  for(const stand of stands){
    const a=stand.attributes.root.array;
    for(let i=0;i<a.length;i+=4){
      const x=a[i],z=a[i+2],h=a[i+3];if(Math.hypot(x,z)>2300)continue;
      const px=projectLight(x)*size-.5,pz=projectLight(z)*size-.5;
      const rx=Math.max(.65,(projectLight(x+.28*h)-projectLight(x))*size),rz=Math.max(.65,(projectLight(z+.28*h)-projectLight(z))*size);
      for(let j=Math.max(0,Math.ceil(pz-rz));j<=Math.min(size-1,pz+rz);j++)for(let k=Math.max(0,Math.ceil(px-rx));k<=Math.min(size-1,px+rx);k++){
        const q=((k-px)/rx)**2+((j-pz)/rz)**2;if(q>1)continue;
        const o=4*(j*size+k),c=(1-q);
        bytes[o+2]=Math.max(bytes[o+2],Math.round(255*clamp(h*c**.55/32)));
        bytes[o+3]=Math.max(bytes[o+3],Math.round(255*c**1.4));
      }
    }
  }
  return bytes;
}
// A sun-facing directional sweep computes a continuous horizon rather than
// testing isolated ray points. Each texel inherits the occluding height
// of the previous sunward row, reduced by the ray elevation.
export const solarSize=768,solarSpan=4608;
export function createSolarField(bedAt,stands,n=solarSize,span=solarSpan,{workerFactory=typeof Worker!=='undefined'?()=>new Worker(new URL('./highland-sweep-worker.js',import.meta.url),{type:'module'}):null,now=()=>performance.now()}={}){
  const step=span/n,ground=new Float32Array(n*n),tops=new Float32Array(n*n),horizon=new Float32Array(n*n);
  const bytes=new Uint8Array(n*n*4),texture=map(bytes,n);
  for(let z=0;z<n;z++)for(let x=0;x<n;x++){
    const i=z*n+x;ground[i]=tops[i]=bedAt((x+.5)*step-span/2,(z+.5)*step-span/2);
  }
  for(const stand of stands){
    const a=stand.attributes.root.array;
    for(let i=0;i<a.length;i+=4){
      const x=(a[i]+span/2)/step-.5,z=(a[i+2]+span/2)/step-.5,h=a[i+3];
      // A crown is narrow but may cross a texel boundary; conservatively
      // rasterize its height in the closest cell, not a point ray hit.
      const r=Math.max(.65,h*.25/step);
      for(let j=Math.max(0,Math.ceil(z-r));j<=Math.min(n-1,Math.floor(z+r));j++)for(let k=Math.max(0,Math.ceil(x-r));k<=Math.min(n-1,Math.floor(x+r));k++){
        const d=Math.hypot(k-x,j-z);if(d>r)continue;
        tops[j*n+k]=Math.max(tops[j*n+k],a[i+1]+h*(1-.40*d/r));
      }
      const k=Math.round(x),j=Math.round(z);
      if(k>=0&&j>=0&&k<n&&j<n)tops[j*n+k]=Math.max(tops[j*n+k],a[i+1]+h*.84);
    }
  }
  let last,worker,job,readyBytes,fallback,serial=0,disposed=false;
  // Keep the last complete atlas bound to the texture. This also avoids
  // changing its backing ArrayBuffer during a WebGPU texture upload.
  function complete(){
    if(!readyBytes||!job)return false;
    bytes.set(readyBytes);texture.needsUpdate=true;
    last=job.sun;job=readyBytes=fallback=undefined;return true;
  }
  function fallbackJob(){
    worker?.terminate();worker=undefined;
    if(!job||disposed||fallback||readyBytes)return;
    const next=new Uint8Array(bytes.length);
    fallback={next,step:createSolarSweep(ground,tops,n,step,job.sun,next,horizon)};
  }
  if(workerFactory){
    try{
      worker=workerFactory();
      worker.onmessage=e=>{
        if(disposed||!job||e.data?.id!==job.id)return;
        const data=e.data.bytes;
        if(!(data instanceof Uint8Array)||data.length!==bytes.length){fallbackJob();return}
        readyBytes=data;
      };
      worker.onerror=fallbackJob;
      worker.onmessageerror=fallbackJob;
      worker.postMessage({ground,tops,n,step});
    }catch{worker?.terminate();worker=undefined}
  }
  function update(sun){
    if(disposed||![sun.x,sun.y,sun.z].every(Number.isFinite))return false;
    let changed=complete();
    if(!last){
      last={x:sun.x,y:sun.y,z:sun.z};
      sweepSolar(ground,tops,n,step,last,bytes,horizon);
      texture.needsUpdate=true;return true;
    }
    if(job&&worker&&now()-job.started>2500)fallbackJob();
    if(fallback&&fallback.step(32)){
      readyBytes=fallback.next;changed=complete()||changed;
    }
    if(job||Math.hypot(sun.x-last.x,sun.y-last.y,sun.z-last.z)<.008)return changed;
    job={id:++serial,sun:{x:sun.x,y:sun.y,z:sun.z},started:now()};
    if(worker){
      try{worker.postMessage({id:job.id,sun:job.sun})}catch{fallbackJob()}
    }else fallbackJob();
    return changed;
  }
  return {
    texture,update,
    get pending(){return !!job},
    // During a deliberate pause no full scene draws are required while
    // waiting for the worker. The next result/fallback row wakes the loop.
    get needsFrame(){return !!(readyBytes||fallback||(job&&now()-job.started>2500))},
    dispose(){disposed=true;worker?.terminate();worker=job=readyBytes=fallback=undefined;texture.dispose()}
  };

}
// Small snapped, camera-local contact map. Its guard band exceeds the
// native grass reach, so a cell shift never introduces a visible edge.
export function createRockContact(objects,bedAt=()=>0){
  const bytes=new Uint8Array(contactSize*contactSize*4),texture=map(bytes,contactSize),centre=new Vector2(0,0);
  const world=objects.map(o=>{const {min,max}=o.collision;return {x:(min[0]+max[0])/2,z:(min[2]+max[2])/2,rx:(max[0]-min[0])/2+.45,rz:(max[2]-min[2])/2+.45,h:Math.max(.06,max[1]-bedAt((min[0]+max[0])/2,(min[2]+max[2])/2))}});
  let previous,lastSun;
  function update(camera,flight,sun={x:0,y:1,z:0}){
    const x=Math.round(camera.position.x/12)*12,z=Math.round(camera.position.z/12)*12;
    if(x===centre.x&&z===centre.y&&previous===flight&&lastSun&&Math.hypot(sun.x-lastSun.x,sun.y-lastSun.y,sun.z-lastSun.z)<.008)return false;
    lastSun={x:sun.x,y:sun.y,z:sun.z};
    centre.set(x,z);previous=flight;bytes.fill(0);
    const stones=[...world];
    if(flight){
      const a=Math.floor((x-contactSpan/2)/flightStoneTile),b=Math.floor((z-contactSpan/2)/flightStoneTile);
      for(let i=a;i<=a+4;i++)for(let j=b;j<=b+4;j++)for(const p of flightStonePlan(i,j))stones.push({x:p.x,z:p.z,rx:Math.hypot(p.size[0],p.size[2])*.36+.4,rz:Math.hypot(p.size[0],p.size[2])*.36+.4,h:p.size[1]*.65});
    }
    const scale=contactSize/contactSpan;
    for(const s of stones){
      // Flight stones fade at distance; the contact field is only used near the camera.
      const cx=(s.x-x+contactSpan/2)*scale-.5,cz=(s.z-z+contactSpan/2)*scale-.5,rx=s.rx*scale,rz=s.rz*scale;
      for(let j=Math.max(0,Math.ceil(cz-rz));j<=Math.min(contactSize-1,cz+rz);j++)for(let i=Math.max(0,Math.ceil(cx-rx));i<=Math.min(contactSize-1,cx+rx);i++){
        const q=((i-cx)/rx)**2+((j-cz)/rz)**2;if(q>1)continue;
        const k=4*(j*contactSize+i);bytes[k]=Math.max(bytes[k],Math.round(255*(1-q)**1.5));
      }
      // Project the actual above-ground height away from the sun. A tapered
      // capsule has a soft silhouette and encloses the rock footprint.
      const horizontal=Math.hypot(sun.x,sun.z);
      if(sun.y>.005&&horizontal>.001){
        const dx=-sun.x/horizontal,dz=-sun.z/horizontal;
        const len=Math.min(30,s.h*horizontal/Math.max(.035,sun.y));
        const ex=cx+dx*len*scale,ez=cz+dz*len*scale;
        const radius=Math.max(.25,(Math.hypot(rx*dz,rz*dx)-.35*scale));
        const pad=radius+scale*.32;
        for(let j=Math.max(0,Math.ceil(Math.min(cz,ez)-pad));j<=Math.min(contactSize-1,Math.floor(Math.max(cz,ez)+pad));j++)for(let i=Math.max(0,Math.ceil(Math.min(cx,ex)-pad));i<=Math.min(contactSize-1,Math.floor(Math.max(cx,ex)+pad));i++){
          const along=(i-cx)*dx+(j-cz)*dz,t=clamp(along/Math.max(.001,len*scale));
          const dist=Math.hypot(i-cx-dx*t*len*scale,j-cz-dz*t*len*scale);
          const width=radius*(1-.52*t),soft=.17*scale+.10*radius*t;
          const q=(1-MathUtils.smoothstep(dist,width-soft,width+soft))*(1-MathUtils.smoothstep(t,.88,1));
          const k=4*(j*contactSize+i)+1;bytes[k]=Math.max(bytes[k],Math.round(255*q));
        }
      }
    }
    texture.needsUpdate=true;return true;
  }
  return {texture,centre,update,dispose:()=>texture.dispose()};
}
export function createHighlandLight(profile){
  const field=map(buildLightField(profile.bedAt,[profile.near,profile.far]),lightFieldSize);
  const contact=createRockContact(profile.stone.objects,profile.bedAt);
  const solar=createSolarField(profile.bedAt,[profile.near,profile.far]);
  return {field,contact,solar,direct:1,debug:false,shadowEnabled:true,dispose(){field.dispose();contact.dispose();solar.dispose()}};
}
// Local curvature/height occlusion baked into each actual rock mesh, not
// painted into its original pigments. Concave folds, underside and base.
export function addStoneOcclusion(g){
  const p=g.attributes.position,n=g.attributes.normal,src=g.index.array;
  const sum=new Float32Array(p.count),count=new Uint16Array(p.count),out=new Float32Array(p.count);
  for(let i=0;i<src.length;i+=3)for(let e=0;e<3;e++){
    const a=src[i+e],b=src[i+(e+1)%3],dx=p.getX(b)-p.getX(a),dy=p.getY(b)-p.getY(a),dz=p.getZ(b)-p.getZ(a);
    const len=Math.hypot(dx,dy,dz);if(len<.00001)continue;
    sum[a]+=(dx*n.getX(a)+dy*n.getY(a)+dz*n.getZ(a))/len;count[a]++;
  }
  for(const r of g.userData.ranges??[{vertex:0,vertices:p.count}]){
    let low=Infinity,high=-Infinity;
    for(let j=r.vertex;j<r.vertex+r.vertices;j++){low=Math.min(low,p.getY(j));high=Math.max(high,p.getY(j))}
    for(let j=r.vertex;j<r.vertex+r.vertices;j++){
      const base=1-MathUtils.smoothstep(p.getY(j),low,low+Math.max(.001,.56*(high-low)));
      const fold=clamp((sum[j]/Math.max(1,count[j]))*4);
      out[j]=clamp(.35*base+.55*fold+.13*Math.max(0,-n.getY(j)));
    }
  }
  g.setAttribute('stoneOcclusion',new Float32BufferAttribute(out,1));return g;
}
