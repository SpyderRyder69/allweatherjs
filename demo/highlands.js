// Original Highland meadow profile for the existing AllWeatherJS landscape owner.
import {relief,firs} from './terrain.js';
import {InstancedBufferGeometry,Float32BufferAttribute,InstancedBufferAttribute} from 'three';

const TAU=2*Math.PI, slices=384, rows=215;
const clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
const mix=(a,b,t)=>a+(b-a)*t;
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
function hash(x,z){
  let h=Math.imul(x+2017,374761393)^Math.imul(z-91,668265263);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967296;
}
function noise(x,z,scale){
  x/=scale;z/=scale;
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  return mix(mix(hash(i,j),hash(i+1,j),u),mix(hash(i,j+1),hash(i+1,j+1),u),v);
}
function rockRelief(x,z){
  // Embedded, irregular stone outcrops; part of the ground mesh, not props.
  const cell=3.2,i=Math.floor(x/cell),j=Math.floor(z/cell);
  let y=0;
  for(let a=i-1;a<=i+1;a++)for(let b=j-1;b<=j+1;b++){
    if(hash(a,b)<.73)continue;
    const dx=x-(a+.2+.6*hash(a+30,b))*cell,dz=z-(b+.2+.6*hash(a,b+51))*cell;
    const r=Math.hypot(dx/(.55+.8*hash(a+13,b)),dz/(.5+.5*hash(a,b+19)));
    y=Math.max(y,(.18+.54*hash(a-30,b))*Math.pow(1-smooth(.25,1,r),1.5));
  }
  return y;
}
export function highlandHeight(x,z){
  const d=Math.hypot(x,z);
  // A rolling grassy shoulder above a broad, asymmetric basin.
  const near=58-18*smooth(0,125,d)+5*(noise(x,z,46)-.5)*smooth(2,17,d)
    +2.6*(noise(x,z,13)-.5)+.72*(noise(x,z,3.5)-.5);
  const folds=40+125*(noise(x,z,680)-.38)+44*(noise(x,z,210)-.5)+18*(noise(x,z,83)-.5);
  const mountain=45+220*Math.pow(noise(x,z,1900),1.6)+75*(noise(x,z,530)-.35)
    +32*(noise(x,z,180)-.5);
  const far=45+360*Math.pow(noise(x,z,3600),2)+110*(noise(x,z,1100)-.35);
  let y=mix(near,folds,smooth(110,510,d));
  y=mix(y,mountain,smooth(600,2000,d));
  y=mix(y,far,smooth(2600,6200,d));
  if(d<100)y+= (1-smooth(36,100,d))*(.36*(noise(x,z,.9)-.5)+rockRelief(x,z));
  return y;
}

// The radial mesh is triangulated; analytic noise alone would disagree with
// the coarse distant triangles. Query the very same Float32 mesh triangles.
export function meshGround(geometry){
  const p=geometry.attributes.position.array,step=TAU/slices;
  const at=(i,j)=>3*(j*slices+(i+slices)%slices);
  const triangle=(a,b,c,x,z)=>{
    const ax=p[a],az=p[a+2],bx=p[b]-ax,bz=p[b+2]-az,cx=p[c]-ax,cz=p[c+2]-az;
    const det=bx*cz-bz*cx;
    if(Math.abs(det)<1e-12)return;
    const u=((x-ax)*cz-(z-az)*cx)/det,v=(bx*(z-az)-bz*(x-ax))/det;
    if(u>=-1e-5&&v>=-1e-5&&u+v<=1.00001)return p[a+1]+u*(p[b+1]-p[a+1])+v*(p[c+1]-p[a+1]);
  };
  return (x,z)=>{
    const d=Math.hypot(x,z);
    if(d<1e-8)return p[1];
    const a=(Math.atan2(x,z)+TAU)%TAU,i=Math.floor(a/step),delta=a-i*step;
    const radial=d*(Math.sin(step-delta)+Math.sin(delta))/Math.sin(step);
    const row=Math.floor(Math.log1p(radial/10)/.034);
    if(row>=rows)return highlandHeight(x,z);
    // Adjacent cells cover floating-point roundoff at ring boundaries.
    for(const j of [row,row-1,row+1]){
      if(j<0||j>=rows)continue;
      const a=at(i,j),b=at(i,j+1),c=at(i+1,j+1),e=at(i+1,j);
      const y=triangle(a,b,c,x,z)??triangle(c,e,a,x,z);
      if(y!==undefined)return y;
    }
    return highlandHeight(x,z);
  };
}

// A bounded foreground only: three tapered blades per clump. Seeded roots
// sit on the actual triangulated surface. No alpha textures or extra pass.
function meadowGrass(groundAt){
  const g=new InstancedBufferGeometry(),pos=[],uv=[],root=[],grain=[];
  for(let i=0;i<3;i++){
    const a=i*TAU/3,dx=Math.cos(a),dz=Math.sin(a),sx=-dz*.12,sz=dx*.12;
    pos.push(dx*.13+sx,0,dz*.13+sz,dx*.13-sx,0,dz*.13-sz,dx*.54,1-i*.12,dz*.54);
    uv.push(0,0,1,0,.5,1);
  }
  for(let i=0;i<8500;i++){
    const a=hash(i,614)*TAU,d=19*Math.sqrt(hash(i,711));
    const x=d*Math.sin(a),z=d*Math.cos(a),cover=noise(x,z,2.4);
    if(d<.7||hash(i,451)>.42+.54*cover)continue;
    const height=.19+.32*hash(i,302)*(.7+.6*cover);
    root.push(x,groundAt(x,z)-.015,z,height);
    grain.push(hash(i,53),hash(i,64),hash(i,87));
  }
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new Float32BufferAttribute(uv,2));
  g.setAttribute('root',new InstancedBufferAttribute(new Float32Array(root),4));
  g.setAttribute('grain',new InstancedBufferAttribute(new Float32Array(grain),3));
  g.instanceCount=root.length/4;
  return g;
}

export function createHighlandProfile(){
  const geometry=relief(highlandHeight,slices,rows,0),groundAt=meshGround(geometry);
  const forest=(x,z,d)=>d>115&&noise(x,z,180)*.67+noise(x,z,38)*.33>.57;
  return {
    geometry,groundAt,grass:meadowGrass(groundAt),
    far:firs(true,{heightAt:groundAt,count:32000,filter:forest}),
    near:firs(false,{heightAt:groundAt,count:1400,filter:forest}),
    highlands:true
  };
}
