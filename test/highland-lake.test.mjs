import test from 'node:test';
import assert from 'node:assert/strict';
import {PerspectiveCamera,Vector3} from 'three';
import {createHighlandProfile,highlandHeight,meshGround} from '../demo/highlands.js';
import {lakeLevel,lakeCentre,lakeBounds,lakeTerrainHeight} from '../demo/highland-lake.js';
import {relief} from '../demo/terrain.js';
import {wildMeadowPlot} from '../demo/native-meadow.js';
import {createWaterWeather} from 'wateryjs';

test('lake has a bounded natural shoreline, mesh-rooted bed and surface collision, unchanged distant terrain',()=>{
  const p=createHighlandProfile(true),{lake,bedAt,groundAt}=p;
  assert.ok(lake.depthAt(lakeCentre.x,lakeCentre.z)>1.2);
  assert.equal(groundAt(lakeCentre.x,lakeCentre.z),lakeLevel);
  const old=relief(highlandHeight,384,215,0),before=meshGround(old);
  let flooded=0,dry=0;
  for(let x=-9;x<=9;x+=.25)for(let z=-17;z<=2;z+=.25){
    const d=lake.depthAt(x,z);
    if(d>0){flooded++;assert.equal(groundAt(x,z),lakeLevel);assert.equal(lake.mask(x,z),0)}
    else{dry++;assert.equal(groundAt(x,z),bedAt(x,z))}
    if(Math.hypot((x+.4)/4.9,(z+8.5)/4.7)>1.45){
      assert.equal(lakeTerrainHeight(highlandHeight(x,z),x,z),highlandHeight(x,z));
      assert.equal(bedAt(x,z),before(x,z));
      assert.equal(lake.mask(x,z),1);
    }
  }
  assert.ok(flooded>400&&dry>400);
  for(let i=0;i<360;i++){
    const a=i*Math.PI/180,x=lakeCentre.x+4.9*Math.cos(a),z=lakeCentre.z+4.7*Math.sin(a);
    assert.ok(bedAt(x,z)>lakeLevel,'shoreline escapes the bounded water at '+i);
  }
  const camera=new PerspectiveCamera(54,2.17,.08,15000);
  camera.position.set(0,groundAt(0,0)+1.05,0);camera.rotation.set(-.16,.09,0,'YXZ');camera.updateMatrixWorld();
  const point=new Vector3(lakeCentre.x,lakeLevel,lakeCentre.z).project(camera);
  assert.ok(Math.abs(point.x)<1&&Math.abs(point.y)<1);
  for(const g of p.grass){const r=g.attributes.root;for(let i=0;i<g.instanceCount;i++)assert.equal(lake.depthAt(r.getX(i),r.getZ(i)),0)}
  const layer=p.createGrassLayer(true);
  layer.update({time:0,windX:.63,windZ:0,snow:0,season:0,wetness:0},camera,'summer');
  let count=0;
  for(const mesh of layer.field.group.children){if(!mesh.geometry||!mesh.visible)continue;const g=mesh.geometry,r=g.getAttribute('root');
    for(let i=0;i<g.instanceCount;i++){count++;assert.equal(lake.depthAt(r.getX(i)+wildMeadowPlot.x,r.getZ(i)+wildMeadowPlot.z),0)}
  }
  assert.ok(count>9000); layer.dispose();old.dispose();
  for(const g of [...p.rocks,p.geometry,p.far,p.near,...p.grass])g.dispose();
});
test('WateryJS local forcing responds to host wind and rain',()=>{
  const forcing=createWaterWeather({...lakeBounds,width:20,height:20,depthAt:()=>1,seed:812});
  forcing.set({wind:0,windX:0,windZ:0,rain:0});forcing.advance(0);
  const calm={...forcing.sample(lakeCentre.x,lakeCentre.z)};
  forcing.set({wind:1.2,windX:1,windZ:0,rain:1});forcing.advance(8);
  const storm={...forcing.sample(lakeCentre.x,lakeCentre.z)};
  assert.notDeepEqual(storm,calm);forcing.dispose();
});
