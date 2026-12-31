import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PerspectiveCamera,Vector3,Color} from 'three';
import {createNativeMeadow,wildMeadowPlot,wildMeadowOptions,wildMeadowLights,meadowWindTarget,inWildMeadowPlot} from '../demo/native-meadow.js';

test('non-grass Highlands shaders exactly match the original specialized ground material',()=>{
  const code=readFileSync(new URL('../demo/valley.js',import.meta.url),'utf8');
  const hashes={vertexShader:'09f0aa589182e95f9e76cc1e67e71e24d81c5a63c5792cb5f29dd3cc34805c86',fragmentShader:'753595b903ba5872c0f907c48490e70fc6c7c1357a5fba7b6da2f184b564c62f'};
  for(const [name,hash] of Object.entries(hashes)){
    const s=code.split('const '+name+'=/*glsl*/`')[1].split('`;')[0],keep=[true];
    const specialized=s.split('\n').filter(line=>{
      const [tag,n]=line.trim().split(/\s+/);
      if(tag==='#ifdef')keep.push(keep.at(-1)&&n==='HIGHLANDS');
      else if(tag==='#else')keep.push(!keep.pop()&&keep.at(-1));
      else if(tag==='#endif')keep.pop();else return keep.at(-1);
      return false;
    }).join('\n').replace(/\s+/g,' ').trim();
    assert.equal(createHash('sha256').update(specialized).digest('hex'),hash);
  }
});
test('native WeedsJS grass is constructed with fixed terrain roots and weather state',()=>{
  const ground=(x,z)=>20+.03*x-.02*z,cam=new PerspectiveCamera(60,2,.1,100);
  cam.position.set(0,21.05,0);cam.rotation.x=-.16;cam.updateMatrixWorld();
  const layer=createNativeMeadow(ground,true);
  const s={time:0,snow:0,snowCover:0,season:0,windX:1,windZ:0,
    sun:new Vector3(.4,.8,.2).normalize(),tint:new Color(1,1,1),horizon:new Color(.5,.6,.8),sunlight:.8,ambient:.5,wetness:0};
  layer.update(s,cam,'summer');
  let count=0,triangles=0;
  for(const mesh of layer.field.group.children){
    if(!mesh.geometry||!mesh.visible)continue;
    const g=mesh.geometry,r=g.getAttribute('root');
    count+=g.instanceCount;triangles+=g.instanceCount*g.drawRange.count/3;
    for(let i=0;i<g.instanceCount;i++)assert.ok(Math.abs(r.getY(i)-ground(r.getX(i)+wildMeadowPlot.x,r.getZ(i)+wildMeadowPlot.z))<.0001);
    assert.equal(mesh.material.type,'FieldLeafMaterial');
  }
  assert.ok(count>2000);assert.ok(triangles>0); console.log({count,triangles});
  layer.update({...s,time:1,season:3,snowCover:1,wetness:.9},cam,'winter');
  assert.equal(inWildMeadowPlot(22,0),false);
  layer.dispose();
});

test('Wild Meadow reference uses original lab defaults and no classic substitute',()=>{
  assert.deepEqual(wildMeadowOptions,{style:0,seed:713,quality:1,density:1,clumping:.66,patchSize:2.65,clumpSize:.46,heightVariation:.46,extent:7.5,distance:22,castShadow:false});
  assert.equal(wildMeadowLights.sunset.power,4.15); assert.equal(wildMeadowLights.cloud.ambient,3.35); assert.equal(wildMeadowLights.noon.ambient,1.94);assert.equal(wildMeadowLights.noon.power,4.55);
  assert.deepEqual(meadowWindTarget({windX:.63,windZ:0}),[.63,0]);
  assert.ok(Math.abs(Math.hypot(...meadowWindTarget({windX:4,windZ:-7}))-1.8)<1e-9);
  assert.equal(createNativeMeadow(()=>0,false),null);
});
