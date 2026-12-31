// Deterministic GeoloJS flight tiles, independent of travel direction or frame rate.
// The approved stone batch remains untouched; new stones start beyond its reach.
import {compile,stream} from 'geolojs';
import {geometry as rockGeometry} from 'geolojs/three';
import {Float32BufferAttribute,MathUtils,Mesh} from 'three';
import {stoneSeed} from './highland-stone.js';
import {flightLimits} from './flight-motion.js';

export const flightStoneTile=24;
export const flightStoneFade=Object.freeze({start:32,end:56,load:82,unload:98});
const plans=new Map();
export function flightStonePlan(i,j){
  const key=i+','+j;if(plans.has(key))return plans.get(key);
  const random=stream(stoneSeed,'flight',key),pieces=[];
  for(let k=0;k<4;k++){
    const x=(i+.10+.8*random())*flightStoneTile,z=(j+.10+.8*random())*flightStoneTile;
    const w=.4+1.65*random(),h=w*(.25+.36*random()),d=w*(.65+.35*random());
    if(Math.hypot(x,z)<22||Math.hypot(x,z)>flightLimits.radius+60)continue;
    pieces.push({id:'flight-'+i+'-'+j+'-'+k,kind:k===0?'field':'talus',rock:'granite',x,z,
      size:[w,h,d],yaw:random()*Math.PI*2,embed:h*.35,age:.86,weathering:.76,detailCap:'mid'});
  }
  plans.set(key,pieces);return pieces;
}
// Conservative rooted clearance, available before any GPU tile builds.
export function flightStoneMask(x,z){
  const i=Math.floor(x/flightStoneTile),j=Math.floor(z/flightStoneTile);
  let cover=1;
  // The 2.4 m cell inset exceeds the widest stone plus clearance.
  for(const p of flightStonePlan(i,j)){
    const margin=.5*Math.hypot(p.size[0],p.size[2])+.38;
    cover=Math.min(cover,MathUtils.smoothstep(Math.hypot(x-p.x,z-p.z),margin,margin+.22));
    if(!cover)return 0;
  }
  return cover;
}
export function buildFlightStoneTile(i,j,bedAt){
  const pieces=flightStonePlan(i,j);if(!pieces.length)return null;
  // Local grid, sampled from the actual rendered terrain, not a second height function.
  const step=.8,origin=[i*flightStoneTile-2,j*flightStoneTile-2],n=36;
  const rows=Array.from({length:n},(_,r)=>Array.from({length:n},(_,c)=>bedAt(origin[0]+step*c,origin[1]+step*r)));
  const result=compile({seed:stoneSeed,rock:'granite',lod:'mid',pieces,terrain:{origin,step:[step,step],rows}});
  const cell=result.cells[0];if(!cell)return null;
  const g=rockGeometry(cell),anchors=new Float32Array(g.attributes.position.count*3);
  g.setAttribute('stoneColour',g.attributes.color);
  for(const range of cell.ranges){
    const p=pieces.find(p=>p.id===range.id);if(!p)continue;
    const y=bedAt(p.x,p.z)-p.size[1]*.35;
    for(let k=range.vertex;k<range.vertex+range.vertices;k++){anchors[3*k]=p.x;anchors[3*k+1]=y;anchors[3*k+2]=p.z}
  }
  g.setAttribute('stoneAnchor',new Float32BufferAttribute(anchors,3));
  g.userData.ranges=cell.ranges;
  return g;
}
export function createFlightStoneStream(group,material,bedAt,prepare=g=>g){
  const active=new Map();let lastX=NaN,lastZ=NaN,queue=[],disposed=false,suspended=false;
  const size=flightStoneTile,{load,unload}=flightStoneFade;
  function remove(key,tile){tile?.removeFromParent();tile?.geometry.dispose();active.delete(key)}
  function update(camera,budget=2){
    if(disposed)return;
    const {x,y,z}=camera.position,alt=y-bedAt(x,z);
    // At high altitude the shader has entirely faded the geometry.
    suspended=alt>100;
    if(suspended){for(const tile of active.values())if(tile)tile.visible=false;return}
    const ix=Math.floor(x/size),iz=Math.floor(z/size);
    if(ix!==lastX||iz!==lastZ){
      lastX=ix;lastZ=iz;queue=[];
      for(const [key,tile] of active){const [i,j]=key.split(',').map(Number);if(Math.hypot((i+.5)*size-x,(j+.5)*size-z)>unload+size)remove(key,tile)}
      const r=Math.ceil(load/size)+1;
      for(let i=ix-r;i<=ix+r;i++)for(let j=iz-r;j<=iz+r;j++){
        const key=i+','+j,d=Math.hypot((i+.5)*size-x,(j+.5)*size-z);
        if(d<=load+size*.71&&!active.has(key))queue.push({i,j,key,d});
      }
      queue.sort((a,b)=>a.d-b.d);
    }
    for(const tile of active.values())if(tile)tile.visible=true;
    for(let c=0;c<budget&&queue.length;c++){
      const {i,j,key}=queue.shift(),g=buildFlightStoneTile(i,j,bedAt);
      const mesh=g?new Mesh(prepare(g),material):null;
      if(mesh){mesh.name='GeoloJS flight tile '+key;group.add(mesh)}
      active.set(key,mesh);
    }
  }
  return {update,get pending(){return !suspended&&queue.length>0},get count(){return active.size},
    dispose(){disposed=true;for(const [k,v] of active)remove(k,v);queue=[];material.dispose()}};
}
