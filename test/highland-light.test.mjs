import test from 'node:test';
import assert from 'node:assert/strict';
import {Vector3,PerspectiveCamera,Color,BoxGeometry} from 'three';
import {heightEncode,heightDecode,projectLight,unprojectLight,buildLightField,shadowWeather,createRockContact,addStoneOcclusion,createHighlandLight} from '../demo/highland-light.js';
import {createNativeMeadow,wildMeadowLights} from '../demo/native-meadow.js';
test('height packing and world projection round trip',()=>{
  for(const h of [-64,-5,0,12,83,691,704]){const p=heightEncode(h);assert.ok(Math.abs(heightDecode(p>>8,p&255)-h)<.012)}
  for(const x of [-12000,-340,-.1,0,33,340,12000])assert.ok(Math.abs(unprojectLight(projectLight(x))-x)<1e-7);
});
test('light field encodes terrain, canopy and contact consistently',()=>{
  const data=buildLightField(()=>12,[{attributes:{root:{array:[0,12,0,16]}}}],256);
  const i=4*(128*256+128);assert.ok(data[i+2]>70);assert.ok(data[i+3]>80);
  assert.ok(Math.abs(heightDecode(data[i],data[i+1])-12)<.012);
  assert.equal(data[2],0);assert.equal(data[3],0);
});
test('direct shadows disappear at night and soften in rain and cloud',()=>{
  const sun=new Vector3(.5,.8,0);assert.equal(shadowWeather({sun,clouds:0,rain:0}),1);
  assert.ok(shadowWeather({sun,clouds:1,rain:1})<.05);
  assert.equal(shadowWeather({sun:new Vector3(1,0,0)}),0);
});
test('rock contact follows snapped camera without changing rock geometry',()=>{
  const r=createRockContact([{collision:{min:[-2,0,-2],max:[2,1,2]}}]);const camera=new PerspectiveCamera();
  assert.equal(r.update(camera,false),true);assert.equal(r.update(camera,false),false);
  const data=r.texture.image.data;assert.ok(data[4*(128*256+128)]>200);
  camera.position.x=13;assert.equal(r.update(camera,false),true);assert.equal(r.centre.x,12);
  const g=new BoxGeometry(1,1,1);addStoneOcclusion(g);assert.ok(g.attributes.stoneOcclusion.array.every(x=>x>=0&&x<=1));g.dispose();r.dispose();
});
test('native meadow light restores approved preset on Before',()=>{
  const rig=createHighlandLight({bedAt:()=>0,near:{attributes:{root:{array:[]}}},far:{attributes:{root:{array:[]}}},stone:{objects:[]}});
  const layer=createNativeMeadow(()=>0,true);const camera=new PerspectiveCamera(60,1,.1,100);camera.position.set(0,1,0);camera.updateMatrixWorld();
  const s={time:0,snow:0,season:0,windX:.1,windZ:0,sun:new Vector3(.3,.8,.2).normalize(),tint:new Color(1,.8,.6),sunlight:.6,ambient:.5,wetness:0};
  const sun=layer.group.children.find(x=>x.isDirectionalLight);
  rig.enabled=true;layer.update(s,camera,'summer',rig);assert.equal(sun.intensity,3.65*.6);
  rig.enabled=false;layer.update(s,camera,'summer',rig);assert.equal(sun.intensity,wildMeadowLights.sunset.power);
  assert.equal(sun.color.getHex(),wildMeadowLights.sunset.sun);
  layer.dispose();rig.dispose();
});

test('solar sweep produces continuous shadows on the lee of a hill and reverses with solar bearing',async()=>{
  const {sweepSolar}=await import('../demo/highland-light.js');
  const n=32,ground=new Float32Array(n*n),tops=new Float32Array(n*n),out=new Uint8Array(n*n*4);
  for(let z=0;z<n;z++){ground[z*n+15]=tops[z*n+15]=8;}
  sweepSolar(ground,tops,n,1,{x:1,y:.15,z:0},out);
  const shade=(x,z)=>out[4*(z*n+x)+2];
  assert.ok(shade(10,16)>230);assert.equal(shade(22,16),0);
  sweepSolar(ground,tops,n,1,{x:-1,y:.15,z:0},out);
  assert.ok(shade(22,16)>230);assert.equal(shade(10,16),0);
  sweepSolar(ground,tops,n,1,{x:-.5,y:.85,z:0},out);
  assert.equal(shade(22,16),0);
});
test('projected rock shadow reaches grass beyond the rock and moves with sun',()=>{
  const r=createRockContact([{collision:{min:[-1,0,-1],max:[1,1.5,1]}}]);const c=new PerspectiveCamera();
  const shade=(x,z)=>r.texture.image.data[4*(Math.floor((z+36)*256/72)*256+Math.floor((x+36)*256/72))+1];
  r.update(c,false,{x:1,y:.15,z:0});assert.ok(shade(-5,0)>170);assert.equal(shade(5,0),0);
  r.update(c,false,{x:-1,y:.15,z:0});assert.ok(shade(5,0)>170);assert.equal(shade(-5,0),0);r.dispose();
});
