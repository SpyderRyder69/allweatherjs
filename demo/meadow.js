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
export function meadowCover(x,z){
  const d=Math.hypot(x,z);
  const patch=noise(x,z,3.1)*.66+noise(x+27,z-19,.72)*.34;
  // Empty hollows, dense groups, and an irregular, feathered outer margin.
  return smooth(.23,.62,patch)*(1-smooth(15+3*noise(x,z,5),meadowReach,d));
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
    const width=lod==='near'?2.2:lod==='mid'?2.9:3.5;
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
export function meadowGrass(groundAt,flowersOnly=false,flowerFilter=()=>true){
  const bands={near:[],mid:[],far:[]},flowers={oxeyeDaisy:[],cornflower:[]};
  // Bounded, progressive distribution: denser in the first few metres and
  // thinner over distant ground. Exactly one LOD for each permanent root.
  for(let i=0;i<6200;i++){
    const a=hash(i,614)*TAU,d=meadowReach*Math.pow(hash(i,711),.66);
    const x=d*Math.sin(a),z=d*Math.cos(a),cover=meadowCover(x,z);
    if(d<.7||hash(i,451)>cover)continue;
    // Rocky crests keep their original relief and colour, rather than being
    // carpeted in grass. Root lookup is the same triangulated groundAt.
    const slope=Math.hypot(groundAt(x+.18,z)-groundAt(x-.18,z),groundAt(x,z+.18)-groundAt(x,z-.18))/.36;
    if(slope>.95&&hash(i,277)<smooth(.95,1.6,slope))continue;
    const edge=1-smooth(16,meadowReach,d);
    const scale=(.52+.91*hash(i,302))*(.68+.42*cover)*(.13+.87*edge);
    const dry=smooth(.38,.82,noise(x+12,z-39,2.5)*.63+hash(i,87)*.37);
    // Vary the transition radii slightly per root; no runtime LOD switching.
    const band=d<5.4+1.2*hash(i,661)?'near':d<9.8+1.8*hash(i,662)?'mid':'far';
    bands[band].push([x,z,scale,i,dry]);
    if(d>3&&d<12&&cover>.4&&hash(i,903)>.971){
      const species=hash(i,105)>.55?'oxeyeDaisy':'cornflower';
      if(flowers[species].length<16)flowers[species].push([x,z,.64+.38*hash(i,100),i,0]);
    }
  }
  return [
    ...(flowersOnly?[]:Object.entries(bands).map(([lod,points])=>batch(groundAt,'meadow',lod,points))),
    ...Object.entries(flowers).map(([species,points])=>[species,points.filter(([x,z])=>flowerFilter(x,z))]).filter(([,points])=>points.length).map(([species,points])=>batch(groundAt,species,'far',points,true))
  ];
}
