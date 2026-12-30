// WeedsJS v0.24.1 CPU geometry, integrated into the existing weather material.
// The camera pans at a fixed lookout: static, seeded distance bands cannot
// replant or pop when the viewer turns. The last band tapers into the terrain.
import {getPlantData} from 'weedsjs/geometry';
import {InstancedBufferGeometry,Float32BufferAttribute,InstancedBufferAttribute,BufferAttribute} from 'three';

const TAU=Math.PI*2;
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
function hash(x,z){
  let h=Math.imul(x+431,374761393)^Math.imul(z-73,668265263);
  h=Math.imul(h^(h>>>13),1274126177);
  return ((h^(h>>>16))>>>0)/4294967296;
}
function noise(x,z,size){
  x/=size;z/=size;
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  return (hash(i,j)*(1-u)+hash(i+1,j)*u)*(1-v)+(hash(i,j+1)*(1-u)+hash(i+1,j+1)*u)*v;
}
export const meadowReach=28;
function originalCover(x,z){
  const d=Math.hypot(x,z);
  const patch=noise(x,z,3.1)*.66+noise(x+27,z-19,.72)*.34;
  // Empty hollows, dense groups, and an irregular, feathered outer margin.
  return smooth(.23,.62,patch)*(1-smooth(15+3*noise(x,z,5),meadowReach,d));
}
// Same spatial noise as the Highlands ground shader, so green carpet and
// clearings agree in world space. This is evaluated once at planting time.
function surfaceNoise(x,z){
  const fract=v=>v-Math.floor(v);
  const h=(a,b)=>{
    let r=fract(a*.1031),g=fract(b*.0832),q=fract(a*.0973);
    const t=r*(g+25.37)+g*(r+25.37)+q*(q+25.37);
    r+=t;g+=t;q+=t;return fract((r+q)*g);
  };
  const i=Math.floor(x),j=Math.floor(z),u=smooth(0,1,x-i),v=smooth(0,1,z-j);
  return (h(i,j)*(1-u)+h(i+1,j)*u)*(1-v)+(h(i,j+1)*(1-u)+h(i+1,j+1)*u)*v;
}
export function meadowCover(x,z){
  const patch=surfaceNoise(x*.48+5,z*.48-7)*.72+surfaceNoise(x*1.35,z*1.35)*.28;
  return smooth(.19,.42,patch)*(1-smooth(13,meadowReach,Math.hypot(x,z)));
}
function rootAt(groundAt,x,z,scale,seed,dry,roots,grain,slopes){
  const y=groundAt(x,z);
  const sx=(groundAt(x+.16,z)-groundAt(x-.16,z))/.32;
  const sz=(groundAt(x,z+.16)-groundAt(x,z-.16))/.32;
  roots.push(x,y-.015,z,scale);
  grain.push(hash(seed,71),hash(seed,82),dry);
  slopes.push(Math.max(-1.2,Math.min(1.2,sx)),Math.max(-1.2,Math.min(1.2,sz)));
}
function batch(groundAt,species,lod,points,flower=false){
  const options={lod,variant:0,maturity:flower?.95:.32,seed:391};
  const plant=getPlantData(species,options);
  const dry=flower?plant:getPlantData(species,{...options,drought:.88});
  const g=new InstancedBufferGeometry(),roots=[],grain=[],slopes=[];
  const {normal,color}=plant.attributes;
  const position=plant.attributes.position.slice();
  if(!flower){
    // Each WeedsJS ribbon ring is an adjacent left/right pair. Keep its
    // centerline exactly intact, widening both edges for pixel coverage.
    const width=lod==='near'?2.6:lod==='mid'?3.2:3.7;
    for(let i=0;i<position.length;i+=6)for(let axis=0;axis<3;axis++){
      const a=position[i+axis],b=position[i+3+axis],mid=(a+b)*.5;
      position[i+axis]=mid+(a-mid)*width;
      position[i+3+axis]=mid+(b-mid)*width;
    }
  }
  // A single opaque, double-sided draw per template; no alpha texture or
  // shadow-only draw. Preserve WeedsJS's baked blade curves and petal pigment.
  g.setAttribute('position',new Float32BufferAttribute(position,3));
  g.setAttribute('normal',new Float32BufferAttribute(normal,3));
  g.setAttribute('meadowFresh',new Float32BufferAttribute(color,3));
  g.setAttribute('meadowDry',new Float32BufferAttribute(dry.attributes.color,3));
  g.setIndex(new BufferAttribute(plant.index,1));
  for(const p of points)rootAt(groundAt,...p,roots,grain,slopes);
  g.setAttribute('root',new InstancedBufferAttribute(new Float32Array(roots),4));
  g.setAttribute('grain',new InstancedBufferAttribute(new Float32Array(grain),3));
  g.setAttribute('meadowSlope',new InstancedBufferAttribute(new Float32Array(slopes),2));
  g.instanceCount=roots.length/4;
  g.userData={species,lod,flower,source:'WeedsJS 0.24.1'};
  return g;
}
export function meadowGrass(groundAt){
  const bands={near:[],mid:[],far:[]},flowers={oxeyeDaisy:[],cornflower:[]};
  // Jittered cells avoid the large accidental holes of independent random
  // roots. Detail classes overlap radially, with no moving camera LOD boundary.
  function plantGrid(step,reach,band,weight,short=false){
    const n=Math.ceil(reach/step);
    const salt=band==='near'?100:band==='mid'?200:short?400:300;
    for(let i=-n;i<=n;i++)for(let j=-n;j<=n;j++){
      const seed=(i+1024)*2048+j+1024+salt*4194304;
      const x=(i+.16+.68*hash(seed,11))*step,z=(j+.16+.68*hash(seed,12))*step;
      const d=Math.hypot(x,z),cover=meadowCover(x,z);
      if(d<.7||d>=reach||hash(seed,13)>cover*weight(d))continue;
      const slope=Math.hypot(groundAt(x+.18,z)-groundAt(x-.18,z),groundAt(x,z+.18)-groundAt(x,z-.18))/.36;
      if(slope>.95&&hash(seed,277)<smooth(.95,1.6,slope))continue;
      const edge=1-smooth(15,meadowReach,d);
      const scale=(short?.48+.22*hash(seed,302):.95+.59*hash(seed,302))*(.15+.85*edge);
      const dry=smooth(.40,.88,surfaceNoise(x*.40+4,z*.40-13)*.8+hash(seed,87)*.2)*.82;
      bands[band].push([x,z,scale,seed,dry]);
    }
  }
  plantGrid(.35,4.4,'near',d=>1-smooth(3,4.4,d));
  plantGrid(.49,9.8,'mid',d=>smooth(2.5,4.4,d)*(1-smooth(7.4,9.8,d)));
  plantGrid(.43,5.8,'far',d=>.85*(1-smooth(4,5.8,d)),true);
  plantGrid(.87,meadowReach,'far',d=>smooth(6.8,10,d));
  // Keep the existing wildflowers unchanged, including their original roots.
  for(let i=0;i<6200;i++){
    const a=hash(i,614)*TAU,d=meadowReach*Math.pow(hash(i,711),.66);
    if(d<=3||d>=12||hash(i,903)<=.971)continue;
    const x=d*Math.sin(a),z=d*Math.cos(a),cover=originalCover(x,z);
    if(cover<=.4||hash(i,451)>cover)continue;
    const slope=Math.hypot(groundAt(x+.18,z)-groundAt(x-.18,z),groundAt(x,z+.18)-groundAt(x,z-.18))/.36;
    if(slope>.95&&hash(i,277)<smooth(.95,1.6,slope))continue;
    const species=hash(i,105)>.55?'oxeyeDaisy':'cornflower';
    if(flowers[species].length<16)flowers[species].push([x,z,.64+.38*hash(i,100),i,0]);
  }
  return [
    ...Object.entries(bands).map(([lod,points])=>batch(groundAt,'meadow',lod,points)),
    ...Object.entries(flowers).map(([species,points])=>batch(groundAt,species,'far',points,true))
  ];
}
