// GeoloJS 0.10.0 (MIT, Max Liebscher), native deterministic piece geometry,
// host terrain contact and vertex pigments. No additional renderer or scene.
import {compile,stream} from 'geolojs';
import {geometry as rockGeometry} from 'geolojs/three';
import {MathUtils} from 'three';

export const stoneSeed=2809;
export const stoneReach=19;
const layouts=[
  // Four low, irregular, partially buried outcrop clusters. Leave the central view open.
  [-2.45,-3.7,1.65,.88,1.1,.38],[-3.55,-4.15,1.35,.62,.91,-.42],
  [3.25,-5.25,1.95,1.05,1.35,-.62],[4.55,-5.7,1.05,.56,.83,.16],
  [-6.7,-10.4,2.25,1.05,1.55,.87],[-5.65,-11.05,1.19,.65,.95,.21],
  [2.6,5.7,1.8,.94,1.25,-.27],[3.85,5.8,1.2,.58,.85,.67]
];
export function stonePlan(){
  const pieces=layouts.map(([x,z,w,h,d,yaw],i)=>({
    id:'outcrop-'+i,kind:i%2?'slab':'field',rock:'granite',
    x,z,size:[w,h,d],yaw,embed:h*.31,age:.86,weathering:.76,
    detailCap:Math.hypot(x,z)<8?'near':'mid'
  }));
  const random=stream(stoneSeed,'highlands','scatter');
  for(let i=0;i<180&&pieces.length<28;i++){
    const a=random()*Math.PI*2,d=2.4+16*random(),x=Math.sin(a)*d,z=Math.cos(a)*d;
    const w=.19+.46*random(),h=w*(.42+.36*random()),depth=w*(.66+.29*random());
    // Deterministic clearance from other stones, with irregular gaps.
    if(pieces.some(p=>Math.hypot(x-p.x,z-p.z)<.5*Math.hypot(p.size[0],p.size[2])+.5*w+.38))continue;
    pieces.push({id:'stone-'+i,kind:i%3?'pebble':'talus',rock:'granite',x,z,
      size:[w,h,depth],yaw:random()*Math.PI*2,embed:h*.3,age:.9,weathering:.75,
      detailCap:d<6?'mid':'far'});
  }
  return pieces;
}
// GeoloJS can seat on an indexed terrain patch directly. Keep the original
// Highlands triangles, rather than approximate them with a different grid.
export function stoneTerrain(geometry){
  const p=geometry.attributes.position.array,src=geometry.index.array,indices=[];
  const near=i=>Math.hypot(p[3*i],p[3*i+2])<=stoneReach+3;
  for(let i=0;i<src.length;i+=3){
    if(near(src[i])||near(src[i+1])||near(src[i+2]))indices.push(src[i],src[i+1],src[i+2]);
  }
  return {positions:p,indices:Uint32Array.from(indices)};
}
function footprintDistance(poly,x,z){
  let inside=false,min2=Infinity;
  for(let i=0,j=poly.length-1;i<poly.length;j=i++){
    const [ax,az]=poly[j],[bx,bz]=poly[i],dx=bx-ax,dz=bz-az;
    if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
    const t=MathUtils.clamp(((x-ax)*dx+(z-az)*dz)/Math.max(1e-12,dx*dx+dz*dz),0,1);
    min2=Math.min(min2,(x-ax-t*dx)**2+(z-az-t*dz)**2);
  }
  return inside?0:Math.sqrt(min2);
}
export function stoneGrassMask(objects){
  const bounds=objects.map(o=>{
    const {min,max}=o.collision;
    // Allow clearance for the existing curved/wind-driven grass blades.
    const margin=o.id.startsWith('outcrop')?.38:.23,fade=.19;
    return {poly:o.footprint,margin,fade,minX:min[0]-margin-fade,maxX:max[0]+margin+fade,
      minZ:min[2]-margin-fade,maxZ:max[2]+margin+fade};
  });
  return (x,z)=>{
    let cover=1;
    for(const b of bounds){
      if(x<b.minX||x>b.maxX||z<b.minZ||z>b.maxZ)continue;
      cover=Math.min(cover,MathUtils.smoothstep(footprintDistance(b.poly,x,z),b.margin,b.margin+b.fade));
      if(!cover)return 0;
    }
    return cover;
  };
}
export function createHighlandStone(terrainGeometry){
  const result=compile({seed:stoneSeed,rock:'granite',lod:'near',pieces:stonePlan(),terrain:stoneTerrain(terrainGeometry)});
  const rocks=result.cells.map(cell=>{
    const g=rockGeometry(cell);
    // The native GeoloJS vertex pigment is used by the shared host weather shader.
    g.setAttribute('stoneColour',g.getAttribute('color'));
    g.userData.ranges=cell.ranges;
    return g;
  });
  return {rocks,objects:result.objects,metrics:result.metrics,mask:stoneGrassMask(result.objects)};
}
