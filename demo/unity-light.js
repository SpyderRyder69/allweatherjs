// Operation UNITY — shared lighting for the scenes that never received the
// Highlands LIGHT / PHOTON / MATERIAL work. This module only wires the
// approved rigs (demo/photon.js, demo/highland-light.js, demo/material-
// detail.js) into Valley and the woodland (Trail / Leaf) with per-scene
// settings. It contains no renderer, no geometry and no weather simulation,
// and Highlands never imports it: its approved path is untouched.
import {DataTexture,RGBAFormat,LinearFilter} from 'three';
import {buildLightField,createSolarField,createRockContact} from './highland-light.js';

// Valley terrain bed: the same height the watershed mesh and groundAt use,
// with the reservoir clamp, so ridge lines cast from their real height.
export function valleyBedAt(ridge,lake){
  return (x,z)=>Math.max(ridge(x,z),lake);
}

// A Highlands-shaped light rig for Valley, assembled from the same field
// builders Highlands uses, fed with Valley's own terrain and fir stands.
// There are no GeoloJS rocks in Valley, so the rock-contact field is an
// empty (all-zero) map: terrain self-shadowing, canopy contact and the
// solar horizon sweep are the working terms. The light field is built at
// 512 instead of the Highlands 768: Valley's analytic ridge() is far more
// expensive to sample than the Highlands triangle lookup, and the field
// is a low-frequency horizon/contact source, not final detail.
export function createValleyLight(ridge,lake,near,far){
  const bedAt=valleyBedAt(ridge,lake);
  const field=buildLightField(bedAt,[near,far],512);
  const texture=new DataTexture(field,512,512,RGBAFormat);
  texture.minFilter=texture.magFilter=LinearFilter;texture.needsUpdate=true;
  const contact=createRockContact([],bedAt);
  const solar=createSolarField(bedAt,[near,far]);
  return {field:texture,contact,solar,direct:1,debug:false,shadowEnabled:true,
    dispose(){texture.dispose();contact.dispose();solar.dispose()}};
}

// Per-scene settings. Valley samples the shared MATERIAL tile with its own
// world scale and a longer distance fade than Highlands (its camera sits
// ~50 m above a kilometre-scale watershed, not inside a meadow plot).
export const valleyMaterial={tileScale:.30,lodScale:.11,fadeNear:14,fadeFar:64,
  normalStrength:.8,soilStrength:.5,wetSpecular:.09};

// Valley photon rebalance (fix pass). The shared rig's direct term is
// tapered for the Highlands meadow; on Valley's kilometre slopes it
// leaves the solar sweep's shadows with almost no direct light to
// occlude. Valley scales its own rig instance: direct up (growing as
// the sun drops), sky/ground fill down by fillBase - fillLowSun*lowSun.
export const valleyPhoton={directBase:1.15,directLowSun:1.5,fillBase:.82,fillLowSun:.22};

// Woodland (Trail / Leaf) photon gains. The woodland shaders were tuned
// around a beam of ~3.2 and a dome of ~0.8 at clear noon; the PHOTON rig's
// scene-linear sun (~1.8) and sky (~0.5-0.75) are scaled to that range so
// the shared sun/sky/ground separation arrives without re-grading the
// scene. Night keeps the legacy moon key (the rig is a solar rig).
export const woodlandPhoton={beamGain:1.7,domeGain:1.9,skyWeight:.72};

// Blend the rig's oriented sky/ground diffuse into the woodland dome:
// mostly sky from above, with the ground-bounce term the legacy dome
// never separated out.
export function photonDome(rig,settings=woodlandPhoton){
  const s=settings.skyWeight,g=1-s,k=settings.domeGain;
  return [
    (rig.sky.x*s+rig.ground.x*g)*k,
    (rig.sky.y*s+rig.ground.y*g)*k,
    (rig.sky.z*s+rig.ground.z*g)*k
  ];
}
export function photonBeam(rig,settings=woodlandPhoton){
  const k=settings.beamGain;
  return [rig.sun.x*k,rig.sun.y*k,rig.sun.z*k];
}
