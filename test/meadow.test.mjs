import test from 'node:test';
import assert from 'node:assert/strict';
import {meadowGrass,meadowCover,meadowReach} from '../demo/meadow.js';
import {getPlantData} from 'weedsjs/geometry';

const ground=(x,z)=>.04*x-.06*z+20;
test('WeedsJS template topology and pigments are retained for all three meadow LODs',()=>{
  const grass=meadowGrass(ground);
  for(const g of grass){
    const {species,lod,flower}=g.userData;
    const template=getPlantData(species,{lod,variant:0,maturity:flower?.95:.32,seed:391});
    assert.deepEqual(g.index.array,template.index);
    if(flower)assert.deepEqual(g.attributes.position.array,template.attributes.position);
    else for(let i=0;i<template.attributes.position.length;i+=6)for(let axis=0;axis<3;axis++){
      const sum=g.attributes.position.array[i+axis]+g.attributes.position.array[i+3+axis];
      assert.ok(Math.abs(sum-template.attributes.position[i+axis]-template.attributes.position[i+3+axis])<1e-6);
    }
    assert.deepEqual(g.attributes.meadowFresh.array,template.attributes.color);
    assert.equal(g.attributes.meadowDry.count,g.attributes.position.count);
    if(!flower)assert.notDeepEqual(g.attributes.meadowFresh.array,g.attributes.meadowDry.array);
    g.dispose();
  }
});
test('meadow root positions, LODs and lean are fixed, grounded and bounded',()=>{
  const a=meadowGrass(ground),b=meadowGrass(ground);
  let count=0,triangles=0,flowers=0;
  for(let j=0;j<a.length;j++){
    const g=a[j],roots=g.attributes.root.array;
    assert.deepEqual(roots,b[j].attributes.root.array);
    assert.deepEqual(g.attributes.grain.array,b[j].attributes.grain.array);
    assert.deepEqual(g.attributes.meadowSlope.array,b[j].attributes.meadowSlope.array);
    const {lod,flower}=g.userData;
    count+=g.instanceCount;triangles+=g.index.count/3*g.instanceCount;
    if(flower)flowers+=g.instanceCount;
    for(let i=0;i<roots.length;i+=4){
      const [x,y,z,scale]=roots.subarray(i,i+4),d=Math.hypot(x,z);
      assert.ok(Math.abs(y+.015-ground(x,z))<.0001);
      assert.ok(d<meadowReach&&scale>0);
      if(lod==='near')assert.ok(d<6.6);
      if(lod==='mid')assert.ok(d<11.6);
      if(d>25)assert.ok(scale<.55);
    }
    g.dispose();b[j].dispose();
  }
  assert.ok(count>1000&&count<3500);
  assert.ok(triangles<60000,'fixed meadow triangle budget');
  assert.ok(flowers>0&&flowers<=32);
});
test('meadow cover has real bare patches and fades continuously to zero',()=>{
  let bare=0,dense=0;
  for(let x=-10;x<=10;x+=.2)for(let z=-10;z<=10;z+=.2){
    const c=meadowCover(x,z);assert.ok(c>=0&&c<=1);
    if(c<.01)bare++;if(c>.85)dense++;
  }
  assert.ok(bare>0&&dense>0);
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    const sample=d=>meadowCover(d*Math.sin(a),d*Math.cos(a));
    assert.equal(sample(meadowReach),0);assert.equal(sample(meadowReach+1),0);
    assert.ok(sample(meadowReach-.05)<.001);
  }
});

test('healthy foreground is a continuous carpet with short infill, within the previous triangle budget',()=>{
  const grass=meadowGrass(ground),roots=[];
  let triangles=0,short=0;
  for(const g of grass){
    triangles+=g.index.count/3*g.instanceCount;
    if(!g.userData.flower){
      const r=g.attributes.root.array;
      for(let i=0;i<r.length;i+=4){
        roots.push([r[i],r[i+2]]);
        if(Math.hypot(r[i],r[i+2])<4&&r[i+3]<.75)short++;
      }
    }
    g.dispose();
  }
  let covered=0,total=0;
  for(let x=-4;x<4;x+=.15)for(let z=-4;z<4;z+=.15){
    const d=Math.hypot(x,z);
    if(d<.9||d>4||meadowCover(x,z)<.8)continue;
    total++;
    if(roots.some(([rx,rz])=>(rx-x)**2+(rz-z)**2<.25**2))covered++;
  }
  assert.ok(covered/total>.94,'healthy ground has closely spaced roots');
  assert.ok(short>100,'short foreground infill');
  assert.ok(triangles<=59582,'no increase in vegetation triangles');
});
