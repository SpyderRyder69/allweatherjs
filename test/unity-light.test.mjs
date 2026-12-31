import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,Color} from 'three';
import {createPhotonRig,updatePhotonRig} from '../demo/photon.js';
import {valleyBedAt,photonBeam,photonDome,woodlandPhoton,valleyMaterial} from '../demo/unity-light.js';
import {buildLightField,lightFieldSize} from '../demo/highland-light.js';

const state=(patch={})=>({
  sun:new Vector3(0,1,0),tint:new Color(1,1,1),horizon:new Color(.4,.5,.7),
  sunlight:1,ambient:.575,clouds:0,night:0,snowCover:0,wetness:0,...patch});

test('valley bed clamps the reservoir floor but keeps ridge heights',()=>{
  const bed=valleyBedAt((x,z)=>x+z,-106);
  assert.equal(bed(3,4),7);
  assert.equal(bed(-300,0),-106);
});

test('woodland photon beam scales the shared rig sun',()=>{
  const rig=updatePhotonRig(state(),createPhotonRig());
  const beam=photonBeam(rig);
  assert.equal(beam[0],rig.sun.x*woodlandPhoton.beamGain);
  assert.ok(rig.direct>1.5&&rig.direct<2.1,'clear-noon direct in expected range');
  assert.ok(beam[1]>2.5&&beam[1]<3.9,'beam lands near the legacy woodland range');
});

test('woodland photon dome separates sky from ground bounce',()=>{
  const rig=updatePhotonRig(state(),createPhotonRig());
  const dome=photonDome(rig);
  const snow=photonDome(updatePhotonRig(state({snowCover:1}),createPhotonRig()));
  assert.ok(dome.every(v=>v>0&&v<2.2));
  assert.ok(snow[1]>dome[1],'snow raises the ground-bounce contribution');
});

test('photon dome and beam collapse at night so the moon key stays legacy',()=>{
  const rig=updatePhotonRig(state({night:1,sunlight:0,ambient:.06,sun:new Vector3(0,-.4,0)}),createPhotonRig());
  assert.ok(photonBeam(rig)[1]<.01);
  assert.ok(photonDome(rig).every(v=>v<.3));
});

test('valley light field encodes bed height and stays bounded',()=>{
  const bed=(x,z)=>Math.max(-106,40-Math.hypot(x,z)*.01);
  const bytes=buildLightField(bed,[],256);
  assert.equal(bytes.length,256*256*4);
  const centre=4*(128*256+128);
  assert.ok(bytes[centre]>0||bytes[centre+1]>0,'centre texel carries a height');
  const bytes768=buildLightField(()=>0,[]);
  assert.equal(bytes768.length,lightFieldSize*lightFieldSize*4);
});

test('valley material settings differ from the highlands meadow scale',()=>{
  assert.ok(valleyMaterial.fadeFar>52,'valley detail fades farther than highlands terrain');
  assert.ok(valleyMaterial.tileScale<.43,'valley tile is sampled at a broader world scale');
});
