// Highlands-only lighting calibration. All components are scene-linear RGB;
// sunlight and diffuse irradiance are deliberately separate. No new renderer,
// light map, geometry, or weather simulation. The existing solar field
// controls visibility, while the host weather controls the available energy.
import {Color,Vector3,MathUtils} from 'three';
const clamp=MathUtils.clamp, smooth=MathUtils.smoothstep,lerp=MathUtils.lerp;
const pi=Math.PI;
export function createPhotonRig(){
  return {sun:new Vector3(),sky:new Vector3(),ground:new Vector3(),air:new Vector3(),
    sunColor:new Color(),skyColor:new Color(),groundColor:new Color(),
    direct:0,skyPower:0,bouncePower:0,exposure:1,waterTint:{r:1,g:1,b:1}};
}
export function updatePhotonRig(s,p){
  const y=clamp(s.sun.y,-1,1),day=1-clamp(s.night??0,0,1);
  const cover=smooth(s.clouds??0,.38,.98),ambient=clamp((s.ambient??.575)/.575,0,1.5);
  const altitude=smooth(y,-.025,.16);
  // The existing atmosphere provides the spectral direct beam. Allow a
  // modest broad-spectrum contribution from aerosols at twilight.
  const neutral=lerp(.12,.07,smooth(y,.08,.65));
  p.sunColor.setRGB(1,lerp(s.tint.g,1,neutral),lerp(s.tint.b,1,neutral));
  p.direct=1.85*clamp(s.sunlight??0,0,1)*altitude*(.62+.38*Math.sqrt(Math.max(0,y)));
  p.sun.set(p.sunColor.r,p.sunColor.g,p.sunColor.b).multiplyScalar(p.direct);
  // An overcast sky broadens and neutralizes the incident diffuse light.
  // Night remains dim; do not replace the existing blue twilight with a
  // constant daylight ambient floor.
  p.skyPower=ambient*lerp(.50,.75,cover);
  p.skyColor.setRGB(lerp(.64,.94,cover),lerp(.79,.98,cover),1);
  p.sky.set(p.skyColor.r,p.skyColor.g,p.skyColor.b).multiplyScalar(p.skyPower);
  const snow=clamp(s.snowCover??0,0,1),wet=clamp(s.wetness??0,0,1);
  p.bouncePower=ambient*lerp(.18,.34,snow)*(1-.25*wet);
  p.groundColor.setRGB(lerp(.64,.94,snow),lerp(.59,.97,snow),lerp(.40,1,snow));
  p.ground.set(p.groundColor.r,p.groundColor.g,p.groundColor.b).multiplyScalar(p.bouncePower);
  // In-scattered light approaches the host sky horizon; an overcast sky
  // is less chromatic than a clear Rayleigh horizon.
  const h=s.horizon;
  const lum=.2126*h.r+.7152*h.g+.0722*h.b;
  const chroma=lerp(.83,.65,cover);
  p.air.set(lerp(lum,h.r,chroma),lerp(lum,h.g,chroma),lerp(lum,h.b,chroma));
  // Slow solar variation only, not scene histogram readback. Exposure
  // remains deliberately low at night. One filmic output transform.
  p.exposure=lerp(.78,lerp(1.02,.88,smooth(y,.10,.72)),day)*lerp(1,1.10,cover);
  p.waterTint.r=p.sunColor.r;p.waterTint.g=p.sunColor.g;p.waterTint.b=p.sunColor.b;
  return p;
}
export function applyPhotonMeadow(p,sun,hemisphere){
  sun.color.copy(p.sunColor);
  // WeedsJS's native Lambert/transmission term divides incident irradiance
  // by PI. Convert our shared diffuse/direct factors back to irradiance.
  sun.intensity=p.direct*pi;
  hemisphere.color.copy(p.skyColor).multiplyScalar(p.skyPower);
  hemisphere.groundColor.copy(p.groundColor).multiplyScalar(p.bouncePower);
  hemisphere.intensity=pi;
}
// Same weather object fields, but host-matched spectral sun used by WateryJS.
// Never mutate the clock, wind, rain, snow or the weather object.
export function photonWaterWeather(s,p,out){
  return Object.assign(out,s,{tint:p.waterTint,sunlight:p.direct/1.85});
}
