import test from 'node:test';
import assert from 'node:assert/strict';
import {Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3} from 'three';
import {createHighlandProfile} from '../demo/highlands.js';
import {initialScene,initialView,viewLink} from '../demo/start.js';

test('Highlands links and defaults use the wide landscape settings',()=>{
  const read=query=>initialScene(new URLSearchParams(query));
  const a=read(''),b=read('view=highlands');
  assert.deepEqual(b,{...a,view:'highlands'});
  assert.equal(initialView(new URL(viewLink('https://example.test/?paused','highlands')).searchParams),'highlands');
  assert.equal(read('view=grove').preset,'rain');
  assert.equal(read('view=leaf').preset,'rain');
});

test('Highlands groundAt matches rendered mesh triangles and stays below terrain budget',()=>{
  const profile=createHighlandProfile(),{geometry,groundAt,near,far}=profile;
  assert.ok(geometry.index.count/3<303580);
  assert.ok(near.instanceCount+far.instanceCount<40000);
  const mesh=new Mesh(geometry,new MeshBasicMaterial({side:DoubleSide}));
  const ray=new Raycaster(new Vector3(),new Vector3(0,-1,0));
  for(let i=0;i<75;i++){
    const a=i*2.39996323,d=i<25?i*.73:Math.exp((i-25)*.175);
    const x=d*Math.sin(a),z=d*Math.cos(a);
    ray.ray.origin.set(x,2000,z);
    const hit=ray.intersectObject(mesh)[0];
    assert.ok(hit,'missing surface at '+d);
    assert.ok(Math.abs(hit.point.y-groundAt(x,z))<.001,'surface mismatch at '+d);
  }
  assert.ok(profile.grass.reduce((sum,g)=>sum+g.instanceCount,0)<8500);
  for(const g of [near,far]){
    const roots=g.attributes.root.array;
    for(let i=0;i<roots.length;i+=4)assert.ok(Math.abs(roots[i+1]+roots[i+3]*.05-groundAt(roots[i],roots[i+2]))<.003);
    g.dispose();
  }
  for(const grass of profile.grass){
    const roots=grass.attributes.root.array;
    for(let i=0;i<roots.length;i+=4)assert.ok(Math.abs(roots[i+1]+.015-groundAt(roots[i],roots[i+2]))<.003);
    grass.dispose();
  }
  geometry.dispose();mesh.material.dispose();
});
