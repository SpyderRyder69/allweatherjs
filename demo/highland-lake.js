// One bounded Highland lake. The basin is part of the existing radial mesh.
import {createWater,currentMap,createWaterWeather} from 'wateryjs';
import {Frustum,Matrix4,Sphere,Vector3} from 'three';

export const lakeLevel=57.05;
export const lakeCentre=Object.freeze({x:-.4,z:-8.5});
const rx=4.9,rz=4.7;
export const lakeBounds=Object.freeze({
  minX:lakeCentre.x-rx,maxX:lakeCentre.x+rx,
  minZ:lakeCentre.z-rz,maxZ:lakeCentre.z+rz
});
const smooth=(a,b,x)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
function radial(x,z){return Math.hypot((x-lakeCentre.x)/rx,(z-lakeCentre.z)/rz)}
export function lakeTerrainHeight(original,x,z){
  const q=radial(x,z);
  if(q>=1.28)return original;
  const angle=Math.atan2((z-lakeCentre.z)/rz,(x-lakeCentre.x)/rx);
  const r=q/(1+.065*Math.sin(3*angle+.7)+.035*Math.sin(5*angle-1.3));
  const basin=lakeLevel-1.35*(1-smooth(.05,.82,r))+.38*smooth(.82,1.02,r);
  return basin+(original-basin)*smooth(1.05,1.28,q);
}
export function createHighlandLake(bedAt){
  const depthAt=(x,z)=>radial(x,z)<=1?Math.max(0,lakeLevel-bedAt(x,z)):0;
  const groundAt=(x,z)=>depthAt(x,z)>0?lakeLevel:bedAt(x,z);
  const mask=(x,z)=>{
    const q=radial(x,z);
    if(q>=1.12)return 1;
    const local=smooth(.10,.33,bedAt(x,z)-lakeLevel);
    return local+(1-local)*smooth(1,1.12,q);
  };
  const frustum=new Frustum(),clip=new Matrix4(),sphere=new Sphere(new Vector3(lakeCentre.x,lakeLevel,lakeCentre.z),Math.hypot(rx,rz)+1);
  const visibleFrom=camera=>{
    camera.updateMatrixWorld();
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(clip,camera.coordinateSystem,camera.reversedDepth);
    return frustum.intersectsSphere(sphere);
  };
  return {depthAt,groundAt,mask,visibleFrom,async createWater(renderer){
    const field=currentMap({...lakeBounds,width:64,height:64,sample(x,z,v){v.depth=depthAt(x,z)}});
    const weatherField=createWaterWeather({...lakeBounds,width:20,height:20,depthAt,seed:812});
    try{
      const water=await createWater({renderer,seed:812,detail:false,samples:0,
        level:lakeLevel,bodies:[{...lakeBounds,shape:'ellipse'}],field,weatherField,
        reflections:true,mirror:0,crossing:0,dynamics:0,lightField:0,foamDrift:0,
        surfaceSpeed:.27,causticSpeed:.24,density:.28,tint:[.018,.112,.087]});
      return {weather:s=>water.weather(s),render:(scene,camera,time,target)=>water.render(scene,camera,time,target),
        dispose(){water.dispose();weatherField.dispose()}};
    }catch(error){weatherField.dispose();throw error}
  }};
}
