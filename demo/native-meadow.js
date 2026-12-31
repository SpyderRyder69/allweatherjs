// Wild Meadow reference: WeedsJS v0.24.1 lab/main.js, lab/tuning.js and
// lab/index.html (MIT, maxliebscher). Native node material only.
import {DirectionalLight,HemisphereLight,MathUtils} from 'three';
import {createGrass,createGrassWind,grassProfiles} from 'weedsjs/grass';
import {flightLimits} from './flight-motion.js';
import {applyPhotonMeadow} from './photon.js';
import {uniform,positionGeometry,positionWorld,varying,smoothstep,mix,texture,max,vec3,vec4,dot} from 'three/tsl';

// Approved reference footprint and unchanged world-space seed origin.
// Keep this footprint for the existing separate flower placement filter.
export const wildMeadowPlot=Object.freeze({x:0,z:-3,extent:7.5});
export const meadowCoverage=Object.freeze({extent:25,reach:22,fullNear:5,coreFadeStart:6.5,coreFadeEnd:8.5,tail:.12});
export const wildMeadowOptions=Object.freeze({style:0,seed:713,quality:1,
  density:1,clumping:grassProfiles.meadow.clumping,patchSize:2.65,
  clumpSize:.46,heightVariation:grassProfiles.meadow.heightVariation,
  extent:meadowCoverage.extent,distance:22,castShadow:false});
export const wildMeadowLights=Object.freeze({
  sunset:Object.freeze({sky:0xafceff,soil:0xd9bfaf,ambient:1.78,sun:0xffce88,power:4.15,direction:Object.freeze([.118,.17,-1])}),
  noon:Object.freeze({sky:0xcdeaff,soil:0xffe6b5,ambient:1.94,sun:0xfff0d4,power:4.55,direction:Object.freeze([-.74,1.08,-.24])}),
  cloud:Object.freeze({sky:0xdde9ff,soil:0xb6b9b1,ambient:3.35,sun:0xf5f9ff,power:.42,direction:Object.freeze([.28,.92,-.32])})
});
export function inWildMeadowPlot(x,z){
  return Math.max(Math.abs(x-wildMeadowPlot.x),Math.abs(z-wildMeadowPlot.z))<=wildMeadowPlot.extent;
}
// Fixed, world-space coverage: preserve the approved core, extend the taper
// beyond its previous one-metre edge and surround the stationary home camera.
// Density is sampled only when WeedsJS grows deterministic roots. The native
// tile LOD, distance fade, bending, shader and blade profiles remain untouched.
export function meadowDensityAt(localX,localZ){
  const p=meadowCoverage;
  const d=Math.hypot(localX+wildMeadowPlot.x,localZ+wildMeadowPlot.z);
  const core=1-MathUtils.smoothstep(Math.max(Math.abs(localX),Math.abs(localZ)),p.coreFadeStart,p.coreFadeEnd);
  const tail=(1-MathUtils.smoothstep(d,p.fullNear,p.reach))*
    (1-(1-p.tail)*MathUtils.smoothstep(d,p.fullNear,p.fullNear+3));
  // Smooth union, with an exact zero at the outer radius and exact full
  // density inside either core. No discontinuous rings or moving masks.
  return (core+(1-core)*tail)*(1-MathUtils.smoothstep(d,p.reach-2,p.reach));
}
export function meadowWindTarget(s){
  // AllWeather's horizontal weather vector drives the original lab wind
  // integrator. Cap its magnitude to the lab's slider range (0–1.8).
  const strength=Math.hypot(s.windX,s.windZ),scale=strength>1.8?1.8/strength:1;
  return [s.windX*scale,s.windZ*scale];
}
export function createNativeMeadow(groundAt,native,light='sunset',rockMask=()=>1,flight=false){
  // Classic WebGLRenderer is not WebGPURenderer with its WebGL backend.
  // Do not substitute createTurf or baked vegetation for the native field.
  if(!native)return null;
  const {x,z}=wildMeadowPlot;
  const field=createGrass({...wildMeadowOptions,...(flight?{extent:flightLimits.radius+32}:{}),
    heightAt:(localX,localZ)=>groundAt(localX+x,localZ+z),
    densityAt:(localX,localZ)=>{
      const home=meadowDensityAt(localX,localZ);
      const d=Math.hypot(localX+x,localZ+z);
      const density=flight?MathUtils.lerp(home,.75,MathUtils.smoothstep(d,8,26)):home;
      return density*rockMask(localX+x,localZ+z);
    }
  });
  field.group.position.set(x,0,z);
  field.setGrowthNode(null);
  field.setGrowth(1,.045);
  field.setHeight(grassProfiles.meadow.height);
  field.setConditions({wetness:0,drought:0,maturity:.5});
  const p=Object.hasOwn(wildMeadowLights,light)?wildMeadowLights[light]:wildMeadowLights.sunset,skyLight=new HemisphereLight(p.sky,p.soil,p.ambient);
  const sun=new DirectionalLight(p.sun,p.power);
  sun.position.fromArray(p.direction).normalize().multiplyScalar(88);
  // Lab High doesn't enable the meadow shadow map.
  field.group.add(skyLight,sun,sun.target);
  let wind,last;
  const enabled=uniform(0),direct=uniform(1),debug=uniform(0),photon=uniform(0),material=uniform(0),patched=new WeakSet();
  function applyLighting(s,rig){
    if(!rig)return;
    enabled.value=rig.enabled?1:0;direct.value=rig.direct*(rig.shadowEnabled||rig.debug?1:0);debug.value=rig.debug?1:0;
    photon.value=rig.photon?1:0;material.value=rig.photon&&rig.material?1:0;
    // The fields' native light objects remain; only their irradiance changes.
    if(rig.photon){
      sun.position.set(s.sun.x,s.sun.y,s.sun.z).multiplyScalar(88);
      applyPhotonMeadow(rig.photonRig,sun,skyLight);
    }else if(rig.enabled&&s.sun&&s.tint){
      skyLight.color.set(p.sky);skyLight.groundColor.set(p.soil);
      sun.position.set(s.sun.x,s.sun.y,s.sun.z).multiplyScalar(88);
      sun.color.setRGB(s.tint.r,s.tint.g,s.tint.b);
      sun.intensity=3.65*(s.sunlight??1);
      skyLight.intensity=1.85*Math.max(.13,(s.ambient??.575)/.575);
    }else{
      skyLight.color.set(p.sky);skyLight.groundColor.set(p.soil);sun.position.fromArray(p.direction).normalize().multiplyScalar(88);sun.color.set(p.sun);sun.intensity=p.power;skyLight.intensity=p.ambient;
    }
    for(const mesh of field.group.children){
      const mat=mesh.material;if(!mat?.colorNode||!mat.opticsNode||patched.has(mat))continue;
      patched.add(mat);
      // Existing WeedsJS lighting model already has true thin-leaf transmission.
      // Strengthen it on exposed tips only, and retain the approved pigment.
      const tip=smoothstep(.06,.72,varying(positionGeometry.y));
      const coords=positionWorld.xz.sub(uniform(rig.contact.centre)).div(72).add(.5);
      const border=smoothstep(.37,.49,max(coords.sub(.5).abs().x,coords.sub(.5).abs().y)).oneMinus();
      const rock=texture(rig.contact.texture,coords.clamp(0,1)).rg.mul(border);
      const contact=rock.r;
      const world=positionWorld.xz;
      const tree=texture(rig.field,world.div(world.abs().add(340)).mul(.5).add(.5)).a;
      const solar=texture(rig.solar.texture,world.div(4608).add(.5).clamp(0,1)).b;
      const edge=smoothstep(2050,2290,max(world.x.abs(),world.y.abs())).oneMinus();
      const shade=max(rock.g,solar.mul(edge)).mul(direct);
      const roots=mix(.68,1,tip);
      const pigment=mat.colorNode;
      const legacy=pigment.mul(mix(1,roots.mul(max(contact,tree).mul(.46).oneMinus()).mul(shade.mul(.86).oneMinus()),enabled));
      const neutral=vec3(dot(pigment,vec3(.2126,.7152,.0722)));
      // Keep green chlorophyll distinct from the dry straw. Calibrate
      // reflectance, rather than saturating the fully lit final pixels.
      const fresh=smoothstep(.015,.20,pigment.g.sub(pigment.r));
      const photometric=mix(neutral,pigment,.94)
        .mul(mix(vec3(.83),vec3(.69,.93,.71),fresh))
        .mul(mix(.66,1,tip)).mul(max(contact,tree).mul(.46).oneMinus());
      // No new texture or geometry: the native local blade height and pigment
      // distinguish opaque bases from translucent living tips.
      const surface=photometric.mul(mix(vec3(1),mix(vec3(.86,.92,.81),vec3(1.045,1.035,.98),tip),material));
      mat.colorNode=mix(legacy,surface,photon);
      const f=mat.fieldNode;
      mat.fieldNode=vec4(mix(f.rgb,vec3(shade.oneMinus()),debug),mix(f.a,1,debug));
      const optics=mat.opticsNode;
      // Native LeafLighting uses optics.y for direct-beam exposure.
      // Leave its indirect term alone, including in the shade.
      mat.opticsNode=vec4(optics.x.mul(mix(1,mix(1,1.24,tip),enabled.mul(photon.oneMinus()))).mul(mix(1,mix(.77,1.19,tip),material)).saturate(),
        optics.y.mul(mix(1,shade.oneMinus(),photon)),optics.zw);
      mat.needsUpdate=true;
    }
  }
  return {group:field.group,field,native:true,
    update(s,camera,theme,rig){
      const [wx,wz]=meadowWindTarget(s);
      wind??=createGrassWind(wx,wz);
      const t=s.time,dt=last===undefined?0:Math.max(0,Math.min(.05,t-last));last=t;
      wind.gusts=1;
      wind.advance(dt,wx,wz);
      // Keep the reference summer defaults; the host still drives wetness,
      // seasonal drying and snow coverage. Native grass has no snow coating.
      const snow=MathUtils.smoothstep(Math.max(s.snowCover??0,(s.snow??0)*.59),.15,.95);
      const season=theme?(['summer','spring','autumn','winter'][s.season]??'peak'):'peak';
      field.setConditions({season,wetness:MathUtils.clamp(s.wetness??0,0,1),drought:0,maturity:.5});
      field.setHeight(grassProfiles.meadow.height*(1-.92*snow));
      if(flight){
        const altitude=camera.position.y-groundAt(camera.position.x,camera.position.z);
        field.group.visible=altitude<32;
        if(altitude<36)field.update(camera,t,wind,null,false,1800);
      }else field.update(camera,t,wind);
      applyLighting(s,rig);
    },
    dispose(){field.group.remove(skyLight,sun,sun.target);sun.dispose();field.dispose()}
  };
}
