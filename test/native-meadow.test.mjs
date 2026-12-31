import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {PerspectiveCamera,Vector3,Color,MathUtils} from 'three';
import {createGrass} from 'weedsjs/grass';
import {createNativeMeadow,wildMeadowPlot,wildMeadowOptions,wildMeadowLights,meadowWindTarget,inWildMeadowPlot,meadowCoverage,meadowDensityAt} from '../demo/native-meadow.js';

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
  assert.deepEqual(wildMeadowOptions,{style:0,seed:713,quality:1,density:1,clumping:.66,patchSize:2.65,clumpSize:.46,heightVariation:.46,extent:25,distance:22,castShadow:false});
  assert.equal(wildMeadowLights.sunset.power,4.15); assert.equal(wildMeadowLights.cloud.ambient,3.35); assert.equal(wildMeadowLights.noon.ambient,1.94);assert.equal(wildMeadowLights.noon.power,4.55);
  assert.deepEqual(meadowWindTarget({windX:.63,windZ:0}),[.63,0]);
  assert.ok(Math.abs(Math.hypot(...meadowWindTarget({windX:4,windZ:-7}))-1.8)<1e-9);
  assert.equal(createNativeMeadow(()=>0,false),null);
});

test('foreground extension keeps density in the approved core and fades smoothly to existing ground',()=>{
  const {x,z,extent}=wildMeadowPlot;
  for(let a=0;a<Math.PI*2;a+=Math.PI/16){
    const sample=d=>meadowDensityAt(Math.cos(a)*d-x,Math.sin(a)*d-z);
    assert.equal(sample(0),1);
    assert.equal(sample(4.99),1);
    assert.equal(sample(meadowCoverage.reach),0);
    assert.equal(sample(meadowCoverage.reach+1),0);
    // The edge approaches zero rather than clipping a visible ring.
    assert.ok(sample(meadowCoverage.reach-.05)<.001);
    for(let d=0;d<meadowCoverage.reach;d+=.05){
      assert.ok(sample(d)>=0&&sample(d)<=1);
      assert.ok(Math.abs(sample(d+.05)-sample(d))<.05);
    }
  }
  for(let a=-extent+1;a<=extent-1;a+=.5)for(let b=-extent+1;b<=extent-1;b+=.5){
    assert.equal(meadowDensityAt(a,b),1);
  }
});
test('native extension retains approved near-root traits and stays within a modest geometry budget',()=>{
  const ground=(x,z)=>20+.03*x-.02*z,cam=new PerspectiveCamera(54,2.17,.08,15000);
  cam.position.set(0,21.05,0);
  const old=createGrass({...wildMeadowOptions,extent:7.5,
    heightAt:(x,z)=>ground(x,z-3),
    densityAt:(x,z)=>1-MathUtils.smoothstep(Math.max(Math.abs(x),Math.abs(z)),6.5,7.5)});
  old.group.position.z=-3;
  const layer=createNativeMeadow(ground,true);
  const state={time:0,windX:.63,windZ:0,season:0,snow:0,wetness:0};
  function inspect(field){
    let tris=0,roots=0,far=0;const near=[];
    for(const m of field.group.children){
      if(!m.geometry||!m.visible)continue;
      const g=m.geometry,r=g.getAttribute('root'),i=g.getAttribute('info');
      tris+=g.instanceCount*g.drawRange.count/3;roots+=g.instanceCount;
      for(let j=0;j<g.instanceCount;j++){
        const d=Math.hypot(r.getX(j),r.getZ(j)-3);
        if(d<2.5&&r.getZ(j)<=3)near.push([r.getX(j),r.getY(j),r.getZ(j),r.getW(j),i.getX(j),i.getY(j),i.getZ(j),i.getW(j)].join(','));
        if(d>12)far++;
      }
    }
    return {tris,roots,far,near:near.sort()};
  }
  for(const yaw of [0,Math.PI/2,Math.PI,Math.PI*1.5]){
    cam.rotation.set(-.16,yaw,0,'YXZ');cam.updateMatrixWorld();
    old.update(cam,0,.63);layer.update(state,cam,'summer');
    const a=inspect(old),b=inspect(layer.field);
    assert.deepEqual(b.near,a.near,'approved forward near roots and plant traits unchanged');
    assert.ok(b.far>a.far,'additional distant roots extend the field');
    assert.ok(b.tris<=a.tris*1.2,'geometry budget remains within 20% of approved plot');
    console.log({yaw,approvedTriangles:a.tris,extendedTriangles:b.tris,approvedRoots:a.roots,extendedRoots:b.roots});
  }
  old.dispose();layer.dispose();
});
