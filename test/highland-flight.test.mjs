import test from 'node:test';
import assert from 'node:assert/strict';
import {Group,MeshBasicMaterial,PerspectiveCamera,Vector3} from 'three';
import {createFlightMotion,flightLimits} from '../demo/flight-motion.js';
import {createHighlandProfile} from '../demo/highlands.js';
import {lakeCentre,lakeLevel} from '../demo/highland-lake.js';
import {wildMeadowPlot} from '../demo/native-meadow.js';
import {buildFlightStoneTile,flightStoneMask,flightStonePlan,createFlightStoneStream} from '../demo/flight-stone.js';

test('flight accelerates to each requested speed, normalizes diagonal travel, respects heading and hovers',()=>{
  for(let mode=0;mode<3;mode++){
    const flight=createFlightMotion(()=>0),position=new Vector3(0,12,0);
    for(let i=0;i<120;i++)flight.step(position,0,{x:0,z:1,y:0},mode,1/60);
    assert.ok(Math.abs(Math.hypot(flight.velocity.x,flight.velocity.z)-flightLimits.speeds[mode])<.1);
    assert.ok(position.z<0);assert.equal(position.x,0);
    for(let i=0;i<120;i++)flight.step(position,0,{x:0,z:0,y:0},mode,1/60);
    assert.equal(flight.moving,false);
    const still=position.clone();flight.step(position,0,{x:0,z:0,y:0},mode,1/60);assert.ok(position.equals(still));
  }
  const flight=createFlightMotion(()=>0),position=new Vector3(0,12,0);
  for(let i=0;i<120;i++)flight.step(position,Math.PI/2,{x:1,z:1,y:0},1,1/60);
  assert.ok(position.x<0&&position.z<0);assert.ok(Math.hypot(flight.velocity.x,flight.velocity.z)<=25);
});
test('swept flight remains above actual lake and terrain, below ceiling and inside soft boundary',()=>{
  const p=createHighlandProfile(true),motion=createFlightMotion(p.groundAt);
  assert.equal(p.groundAt(lakeCentre.x,lakeCentre.z),lakeLevel);
  const camera=new PerspectiveCamera(54,1.6,.08,15000);camera.position.set(0,62,15);camera.lookAt(lakeCentre.x,lakeLevel,lakeCentre.z);
  assert.equal(p.lake.visibleFrom(camera),true);camera.lookAt(0,62,50);assert.equal(p.lake.visibleFrom(camera),false);
  const position=new Vector3(lakeCentre.x,lakeLevel+4,lakeCentre.z);
  for(let i=0;i<180;i++)motion.step(position,0,{y:-1},0,1/60);
  assert.ok(Math.abs(position.y-lakeLevel-flightLimits.clearance)<1e-6);
  for(let i=0;i<120;i++){
    motion.step(position,0,{x:0,z:1,y:-1},2,.1);
    assert.ok(position.y>=p.groundAt(position.x,position.z)+flightLimits.clearance-1e-6);
    assert.ok(Math.hypot(position.x,position.z)<=flightLimits.radius+1e-7);
  }
  assert.ok(Math.hypot(position.x,position.z)>flightLimits.radius-flightLimits.softEdge);
  assert.ok(Math.abs(motion.velocity.z)<8);
  for(let i=0;i<400;i++)motion.step(position,0,{y:1},0,.1);
  assert.equal(position.y,flightLimits.ceiling);
  for(const g of [...p.rocks,p.geometry,p.near,p.far,...p.grass])g.dispose();
});
test('native flight grass streams to world coordinates, stays rooted and avoids water and rock masks',()=>{
  const p=createHighlandProfile(true),layer=p.createFlightGrass(true);
  const camera=new PerspectiveCamera(54,1.6,.08,15000);
  const s={time:0,windX:.6,windZ:0,snow:0,season:0,wetness:0};
  for(const [x,z] of [[0,0],[65,-48],[-150,61]]){
    camera.position.set(x,p.groundAt(x,z)+1.15,z);camera.rotation.set(-.35,0,0,'YXZ');camera.updateMatrixWorld();
    layer.group.updateMatrixWorld(true);
    for(let i=0;i<12;i++)layer.update({...s,time:i/60},camera,'summer');
    let count=0,closest=Infinity,triangles=0;
    for(const mesh of layer.field.group.children){
      if(!mesh.geometry||!mesh.visible)continue;
      const g=mesh.geometry,r=g.getAttribute('root');
      for(let i=0;i<g.instanceCount;i++){
        count++;const a=r.getX(i)+wildMeadowPlot.x,b=r.getZ(i)+wildMeadowPlot.z;
        closest=Math.min(closest,Math.hypot(a-x,b-z));
        assert.ok(Math.abs(r.getY(i)-p.bedAt(a,b))<.001);
        assert.equal(p.lake.depthAt(a,b),0);assert.ok(p.stone.mask(a,b)>0);assert.ok(flightStoneMask(a,b)>0);
      }
      triangles+=g.instanceCount*g.drawRange.count/3;
    }
    assert.ok(count>2500);assert.ok(closest<3);assert.ok(triangles<1300000);
    console.log({x,z,grassRoots:count,triangles,closest});
  }
  camera.position.y=170;camera.updateMatrixWorld();layer.update(s,camera,'summer');assert.equal(layer.group.visible,false);
  layer.dispose();for(const g of [...p.rocks,p.geometry,p.near,p.far,...p.grass])g.dispose();
});
test('Geolo flight tiles are repeatable, anchored and bounded; the approved near rocks remain separate',()=>{
  const p=createHighlandProfile(true),plan=flightStonePlan(3,-2);
  assert.ok(plan.length);assert.deepEqual(plan,flightStonePlan(3,-2));
  const a=buildFlightStoneTile(3,-2,p.bedAt),b=buildFlightStoneTile(3,-2,p.bedAt);
  assert.deepEqual(a.attributes.position.array,b.attributes.position.array);
  const anchor=a.attributes.stoneAnchor,pos=a.attributes.position;
  for(let i=0;i<pos.count;i++){
    const x=anchor.getX(i),z=anchor.getZ(i);
    assert.ok(Math.hypot(x,z)>=22);assert.equal(flightStoneMask(x,z),0);
    assert.ok(Math.abs(anchor.getY(i)-p.bedAt(x,z))<1);
  }
  for(const r of a.userData.ranges){
    let below=false,above=false;
    for(let i=r.vertex;i<r.vertex+r.vertices;i++){
      const d=pos.getY(i)-p.bedAt(pos.getX(i),pos.getZ(i));
      below ||= d<0; above ||= d>0;
    }
    assert.ok(below&&above,r.id);
  }
  const group=new Group(),material=new MeshBasicMaterial(),tiles=createFlightStoneStream(group,material,p.bedAt);
  for(const [x,z] of [[0,0],[150,20],[-200,20]]){
    const camera={position:{x,y:p.bedAt(x,z)+2,z}};
    for(let i=0;i<6;i++)tiles.update(camera,12);
    assert.ok(tiles.count<100);
  }
  tiles.dispose();assert.equal(group.children.length,0);
  a.dispose();b.dispose();for(const g of [...p.rocks,p.geometry,p.near,p.far,...p.grass])g.dispose();
});
