import {DataTexture,RGBAFormat,UnsignedByteType,RepeatWrapping,LinearFilter,LinearMipmapLinearFilter,NoColorSpace} from 'three';

// Original periodic mineral / soil microstructure, packed as signed height
// derivatives, mineral reflectance and roughness. No external assets.
export const detailSize=256;
const wrap=(i,n)=>((i%n)+n)%n;
const hash=(x,y,seed)=>{
  let h=Math.imul(x+seed,374761393)+Math.imul(y+seed,668265263);
  h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967295;
};
const lerp=(a,b,t)=>a+(b-a)*t;
const fade=t=>t*t*(3-2*t);
function periodic(x,y,n,seed){
  x*=n;y*=n;
  const i=Math.floor(x),j=Math.floor(y),a=fade(x-i),b=fade(y-j);
  const at=(u,v)=>hash(wrap(u,n),wrap(v,n),seed);
  return lerp(lerp(at(i,j),at(i+1,j),a),lerp(at(i,j+1),at(i+1,j+1),a),b);
}
export function buildDetailPixels(size=detailSize){
  const height=new Float32Array(size*size),pigment=new Float32Array(size*size),rough=new Float32Array(size*size);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const u=x/size,v=y/size,i=y*size+x;
    const broad=periodic(u,v,7,13),chips=periodic(u,v,31,19),fine=periodic(u,v,83,29);
    const seam=Math.pow(1-Math.min(1,Math.abs(periodic(u,v,13,51)-.51)*14),3);
    height[i]=.36*broad+.32*chips+.15*fine-.17*seam;
    pigment[i]=.46*broad+.36*chips+.18*fine;
    rough[i]=.35+.5*chips+.15*fine;
  }
  const out=new Uint8Array(size*size*4);
  const byte=v=>Math.round(Math.max(0,Math.min(1,v))*255);
  const at=(x,y)=>height[wrap(y,size)*size+wrap(x,size)];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*size+x,k=i*4;
    out[k]=byte(.5+(at(x+1,y)-at(x-1,y))*1.85);
    out[k+1]=byte(.5+(at(x,y+1)-at(x,y-1))*1.85);
    out[k+2]=byte(pigment[i]);out[k+3]=byte(rough[i]);
  }
  return out;
}
export function createDetailTexture(){
  const tex=new DataTexture(buildDetailPixels(),detailSize,detailSize,RGBAFormat,UnsignedByteType);
  tex.name='Highlands material microstructure';tex.colorSpace=NoColorSpace;
  tex.wrapS=tex.wrapT=RepeatWrapping;tex.magFilter=LinearFilter;tex.minFilter=LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;return tex;
}

// Explicit conservative mip level, valid in divergent flow on both APIs.
// The grazing term prevents shimmering on the ground and near silhouettes.
export const materialDetailGLSL=/*glsl*/`
uniform float materialEnabled;
uniform sampler2D materialTile;
float materialLod(float d, float facingView,float scale){
  return clamp(log2(max(1.,d*scale/max(.23,facingView))),0.,8.);
}
vec3 mineralF0(vec3 a){return mix(vec3(.032),vec3(.052),clamp(a*1.8,vec3(0.),vec3(1.)));}
float mineralSpec(vec3 N,vec3 V,vec3 L,float roughness){
  vec3 H=normalize(V+L+vec3(.00001));
  float nl=max(0.,dot(N,L)),nv=max(.12,dot(N,V)),nh=max(0.,dot(N,H));
  float a=roughness*roughness,a2=a*a;
  float den=nh*nh*(a2-1.)+1.;
  float D=a2/max(.01,3.14159*den*den);
  float k=(roughness+1.)*(roughness+1.)*.125;
  float G=nl/(nl*(1.-k)+k)*nv/(nv*(1.-k)+k);
  return min(2.,D*G/max(.06,4.*nv));
}
`;
