import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera} from 'three';
import {readFileSync} from 'node:fs';
import {createHighlandProfile} from '../demo/highlands.js';
import {stonePlan,stoneReach} from '../demo/highland-stone.js';
import {wildMeadowPlot} from '../demo/native-meadow.js';

test('GeoloJS Highland rock batches have native pigments, deterministic placement and bounded near-only detail',()=>{
  const {stone,groundAt,geometry,far,near,grass}=createHighlandProfile(true);
  const plan=stonePlan();
  assert.equal(plan.length,28);
  assert.equal(stone.objects.length,plan.length);
  assert.ok(stone.metrics.triangles<4000);
  assert.equal(stone.metrics.drawCalls,1);
  assert.deepEqual(stonePlan(),plan);
  const rock=stone.rocks[0],positions=rock.attributes.position;
  assert.equal(rock.attributes.stoneColour,rock.attributes.color);
  assert.equal(rock.index.count/3,stone.metrics.triangles);
  assert.ok(rock.boundingSphere.radius<stoneReach+2);
  for(const o of stone.objects){
    const {min,max}=o.collision;
    assert.ok(o.supports.length>0);
    assert.ok(o.footprint.length>=3);
    assert.ok(o.top>o.bottom);
    assert.ok(Math.hypot((min[0]+max[0])/2,(min[2]+max[2])/2)<stoneReach);
    for(const [x,z] of o.footprint)assert.equal(stone.mask(x,z),0);
    assert.equal(stone.mask((min[0]+max[0])/2,(min[2]+max[2])/2),0);
  }
  // Each closed mesh straddles the actual terrain, so no floating rocks.
  for(const range of rock.userData.ranges??[]){
    let below=0,above=0;
    for(let i=range.vertex;i<range.vertex+range.vertices;i++){
      const delta=positions.getY(i)-groundAt(positions.getX(i),positions.getZ(i));
      if(delta<-.005)below++;
      if(delta>.005)above++;
    }
    assert.ok(below>0&&above>0,range.id+' must be partly buried');
  }
  assert.equal(stone.mask(30,30),1);
  for(const g of [...stone.rocks,geometry,far,near,...grass])g.dispose();
});
test('native meadow roots and separate flowers avoid GeoloJS footprints, while remaining terrain-rooted',()=>{
  const profile=createHighlandProfile(true),layer=profile.createGrassLayer(true);
  const camera=new PerspectiveCamera(54,2.17,.08,15000);
  camera.position.set(0,profile.groundAt(0,0)+1.05,0);
  camera.rotation.x=-.16;camera.updateMatrixWorld();
  layer.update({time:0,windX:.63,windZ:0,snow:0,season:0,wetness:0},camera,'summer');
  let count=0,triangles=0;
  for(const mesh of layer.field.group.children){
    if(!mesh.geometry||!mesh.visible)continue;
    const g=mesh.geometry,r=g.getAttribute('root');
    count+=g.instanceCount;triangles+=g.instanceCount*g.drawRange.count/3;
    for(let i=0;i<g.instanceCount;i++){
      const x=r.getX(i)+wildMeadowPlot.x,z=r.getZ(i)+wildMeadowPlot.z;
      assert.ok(profile.stone.mask(x,z)>0);
      assert.ok(Math.abs(r.getY(i)-profile.groundAt(x,z))<.0001);
    }
  }
  for(const g of profile.grass){
    const root=g.attributes.root;
    for(let i=0;i<g.instanceCount;i++)assert.equal(profile.stone.mask(root.getX(i),root.getZ(i)),1);
  }
  assert.ok(count>9000);
  assert.ok(triangles+profile.stone.metrics.triangles<807436);
  console.log({grassRoots:count,grassTriangles:triangles,stoneTriangles:profile.stone.metrics.triangles});
  layer.dispose();
  for(const g of [...profile.rocks,profile.geometry,profile.far,profile.near,...profile.grass])g.dispose();
});
test('rock shaders are connected to existing weather uniforms in both paths',()=>{
  const gl=readFileSync(new URL('../demo/valley.js',import.meta.url),'utf8');
  const gpu=readFileSync(new URL('../demo/valley-gpu.js',import.meta.url),'utf8');
  assert.match(gl,/stonePigment=stoneColour/);
  assert.match(gpu,/flags.STONE\)inputs.stonePigment=varying\(attribute\('stoneColour','vec3'\)\)/);
  assert.match(gl,/cap=smoothstep\(\.22,\.83,snow/);
  assert.match(gl,/solar\*wet\*sheen/);
});
