import test from 'node:test';
import assert from 'node:assert/strict';
import {Color,DirectionalLight,HemisphereLight} from 'three';
import {createWeather} from '../src/weather.js';
import {createPhotonRig,updatePhotonRig,applyPhotonMeadow,photonWaterWeather} from '../demo/photon.js';
const state=(hour,preset)=>createWeather({hour,preset,day:205,transition:0}).state;
test('PHOTON follows solar altitude, and overcast shifts energy to diffuse fill',()=>{
  const noon=updatePhotonRig(state(12,'clear'),createPhotonRig());
  const sunset=updatePhotonRig(state(18.5,'clear'),createPhotonRig());
  const cloud=updatePhotonRig(state(12,'cloudy'),createPhotonRig());
  const night=updatePhotonRig(state(0,'clear'),createPhotonRig());
  assert.ok(noon.direct>sunset.direct&&sunset.direct>night.direct);
  assert.ok(sunset.sunColor.b<noon.sunColor.b);
  assert.ok(cloud.direct<noon.direct);
  assert.ok(cloud.skyPower>noon.skyPower);
  assert.ok(cloud.skyColor.r>noon.skyColor.r);
  assert.equal(night.direct,0);
  for(const rig of [noon,sunset,cloud,night])for(const v of [...rig.sun,...rig.sky,...rig.ground,...rig.air,rig.exposure])assert.ok(Number.isFinite(v)&&v>=0);
});
test('native meadow receives the shared irradiance without changing geometry',()=>{
  const p=updatePhotonRig(state(12,'clear'),createPhotonRig());
  const sun=new DirectionalLight(),sky=new HemisphereLight();
  applyPhotonMeadow(p,sun,sky);
  assert.equal(sun.intensity,p.direct*Math.PI);
  assert.ok(sun.color.equals(p.sunColor));
  assert.ok(sky.color.equals(new Color().copy(p.skyColor).multiplyScalar(p.skyPower)));
  assert.equal(sky.intensity,Math.PI);
});
test('lake lighting adapts without changing wind, rain, sun position, or input weather',()=>{
  const s=state(17,'rain'),old={...s,tint:{...s.tint}};
  const p=updatePhotonRig(s,createPhotonRig()),water=photonWaterWeather(s,p,{});
  assert.equal(water.wind,s.wind);assert.equal(water.rain,s.rain);assert.equal(water.sun,s.sun);
  assert.equal(water.tint,p.waterTint);assert.equal(water.sunlight,p.direct/1.85);
  assert.deepEqual(s,old);
});
