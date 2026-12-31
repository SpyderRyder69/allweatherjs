// World-space light data, shared by native and classic Highlands renderers.
// No scene-depth readback, additional renderer, or full-screen contrast pass.
import {DataTexture,RGBAFormat,LinearFilter,Vector2,Float32BufferAttribute,MathUtils} from 'three';
import {flightStonePlan,flightStoneTile} from './flight-stone.js';

export const lightFieldSize=768,lightFieldScale=340,contactSize=256,contactSpan=72;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
export const projectLight=x=>.5+.5*x/(lightFieldScale+Math.abs(x));
export const unprojectLight=u=>{const t=2*u-1;return lightFieldScale*t/Math.max(.0001,1-Math.abs(t))};
export const heightEncode=y=>Math.round(clamp((y+64)/768)*65535);
export const heightDecode=(r,g)=>((r*256+g)/65535)*768-64;
export function shadowWeather(s){
  // Keep diffuse contact shading in cloudy weather; only direct occlusion
  // loses contrast and gains a wider penumbra.
  return MathUtils.smoothstep(s.sun.y,.012,.10)*(1-.87*MathUtils.smoothstep(s.clouds??0,.35,.95))*(1-.7*(s.rain??0));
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
// Small snapped, camera-local contact map. Its guard band exceeds the
// native grass reach, so a cell shift never introduces a visible edge.
export function createRockContact(objects){
  const bytes=new Uint8Array(contactSize*contactSize*4),texture=map(bytes,contactSize),centre=new Vector2(0,0);
  const world=objects.map(o=>{const {min,max}=o.collision;return {x:(min[0]+max[0])/2,z:(min[2]+max[2])/2,rx:(max[0]-min[0])/2+.45,rz:(max[2]-min[2])/2+.45}});
  let previous;
  function update(camera,flight){
    const x=Math.round(camera.position.x/12)*12,z=Math.round(camera.position.z/12)*12;
    if(x===centre.x&&z===centre.y&&previous===flight)return false;
    centre.set(x,z);previous=flight;bytes.fill(0);
    const stones=[...world];
    if(flight){
      const a=Math.floor((x-contactSpan/2)/flightStoneTile),b=Math.floor((z-contactSpan/2)/flightStoneTile);
      for(let i=a;i<=a+4;i++)for(let j=b;j<=b+4;j++)for(const p of flightStonePlan(i,j))stones.push({x:p.x,z:p.z,rx:Math.hypot(p.size[0],p.size[2])*.36+.4,rz:Math.hypot(p.size[0],p.size[2])*.36+.4});
    }
    const scale=contactSize/contactSpan;
    for(const s of stones){
      // Flight stones fade at distance; the contact field is only used near the camera.
      const cx=(s.x-x+contactSpan/2)*scale-.5,cz=(s.z-z+contactSpan/2)*scale-.5,rx=s.rx*scale,rz=s.rz*scale;
      for(let j=Math.max(0,Math.ceil(cz-rz));j<=Math.min(contactSize-1,cz+rz);j++)for(let i=Math.max(0,Math.ceil(cx-rx));i<=Math.min(contactSize-1,cx+rx);i++){
        const q=((i-cx)/rx)**2+((j-cz)/rz)**2;if(q>1)continue;
        const k=4*(j*contactSize+i);bytes[k]=Math.max(bytes[k],Math.round(255*(1-q)**1.5));
      }
    }
    texture.needsUpdate=true;return true;
  }
  return {texture,centre,update,dispose:()=>texture.dispose()};
}
export function createHighlandLight(profile){
  const field=map(buildLightField(profile.bedAt,[profile.near,profile.far]),lightFieldSize);
  const contact=createRockContact(profile.stone.objects);
  return {field,contact,dispose(){field.dispose();contact.dispose()}};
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
