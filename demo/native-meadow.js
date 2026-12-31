// Host adapter only. Both renderers use upstream WeedsJS vegetation factories.
// MIT: WeedsJS attribution is included by tools/pages.mjs.
import {Color,DirectionalLight,HemisphereLight,MathUtils} from 'three';
import {createGrass,createGrassWind,grassProfiles} from 'weedsjs/grass';
import {createTurf} from 'weedsjs/turf';

const clamp=x=>MathUtils.clamp(x,0,1);
const smooth=(x,a,b)=>MathUtils.smoothstep(x,a,b);
const profile=grassProfiles.meadow;
const palette=[profile.root,profile.fresh,profile.dry].map(c=>new Color(c).toArray());
const glColor=palette.map(c=>'vec3('+c.map(v=>v.toFixed(6)).join(',')+')');
export function nativeMeadowMask(groundAt,x,z){
  const d=Math.hypot(x,z);
  if(d<.62||d>=22)return 0;
  const patch=.5+.27*Math.sin(x*.83+Math.sin(z*.91)*2)+.19*Math.cos(z*1.31-x*.46);
  const grade=Math.hypot(groundAt(x+.12,z)-groundAt(x-.12,z),groundAt(x,z+.12)-groundAt(x,z-.12))/.24;
  return smooth(patch,.035,.16)*(.76+.24*smooth(patch,.16,.58))*(1-smooth(d,12,22))*(1-smooth(grade,.8,1.5));
}
export const classicRings=Object.freeze([
  {reach:6.5,density:220,parts:3,tile:2},
  {reach:13,density:90,parts:2,tile:3},
  {reach:22,density:18,parts:1,tile:6}
]);
export function createNativeMeadow(groundAt,native){
  const densityAt=(x,z)=>nativeMeadowMask(groundAt,x,z);
  const heightScaleAt=(x,z)=>.73+.27*(.5+.5*Math.sin(x*1.2+Math.cos(z*.9)));
  const wind=createGrassWind();
  let field;
  const snow={value:0},wet={value:0},cure={value:0};
  if(native){
    field=createGrass({style:'meadow',seed:713,quality:1,extent:22,distance:16,
      density:.36,heightAt:groundAt,densityAt,heightScaleAt,receiveShadow:false,castShadow:false});
  }else{
    // The official classic-WebGL factory is required here; the live demo's
    // TSL material cannot run on the existing classic renderer.
    field=createTurf({height:profile.height,width:profile.width*.625,rings:classicRings,
      windows:[{size:28,cell:.125},{size:52,cell:.25}],seed:713,
      sample(x,z,out){
        out.y=groundAt(x,z);out.cover=densityAt(x,z);
        out.grow=heightScaleAt(x,z);out.dry=.12+.30*(.5+.5*Math.sin(x*.7+z*.8));
      },uniforms:{meadowSnow:snow,meadowWet:wet,meadowCure:cure},
      colour:`uniform float meadowSnow,meadowWet,meadowCure;
      vec3 turfColour(vec2 p,float dry){
        float a=.5+.5*sin(p.x*1.7+sin(p.y*2.));
        vec3 leaf=mix(${glColor[1]},${glColor[2]},max(dry*a,meadowCure));
        return mix(${glColor[0]},leaf,.78)*(1.-meadowWet*.24);
      }`});
    for(const mesh of field.rings){
      const material=mesh.material,compile=material.onBeforeCompile;
      material.onBeforeCompile=function(shader,renderer){
        compile.call(this,shader,renderer);
        shader.vertexShader=shader.vertexShader.replace('tall=uTurf.x*field.y','tall=(1.-.92*meadowSnow)*uTurf.x*field.y');
      };
      mesh.receiveShadow=false;
    }
  }
  // Native vegetation is lit by the same evolving host weather state. The
  // landscape's custom shader ignores these lights and is left intact.
  const skyLight=new HemisphereLight(0xcdeaff,0x82734e,0);
  const sun=new DirectionalLight(0xffffff,0);
  field.group.add(skyLight,sun,sun.target);
  const windVector={x:0,z:0};
  let last;
  return {group:field.group,field,native,
    update(s,camera,theme){
      const snowAmount=smooth(Math.max(s.snowCover??0,(s.snow??0)*.59),.15,.95);
      const season=theme?(['summer','spring','autumn','winter'][s.season]??'peak'):'peak';
      const t=s.time,dt=last===undefined?0:Math.max(0,Math.min(.1,t-last));last=t;
      const scale=.12;
      windVector.x=s.windX*scale;windVector.z=s.windZ*scale;
      wind.advance(dt,windVector.x,windVector.z);
      sun.position.copy(s.sun).multiplyScalar(100);sun.color.copy(s.tint);
      sun.intensity=2.8*(s.sunlight??0);
      skyLight.intensity=2.2*(s.ambient??.4);
      skyLight.color.setRGB(.54,.72,1).lerp(s.horizon,.22);
      snow.value=snowAmount;wet.value=clamp(s.wetness??0);cure.value=season==='winter'?.86:season==='autumn'?.48:0;
      if(native){
        field.setConditions({season,wetness:wet.value,maturity:.5});
        field.setHeight(profile.height*(1-.92*snowAmount));
        field.update(camera,t,wind);
      }else field.update(camera,t,windVector);
    },
    dispose(){field.group.remove(skyLight,sun,sun.target);sun.dispose();field.dispose()}
  };
}
