import test from 'node:test';
import assert from 'node:assert/strict';
import {NoColorSpace,RepeatWrapping,LinearMipmapLinearFilter} from 'three';
import {buildDetailPixels,createDetailTexture,detailSize} from '../demo/material-detail.js';
test('material atlas is deterministic, packed, nonconstant and bounded',()=>{
 const a=buildDetailPixels(),b=buildDetailPixels();
 assert.deepEqual(a,b);assert.equal(a.length,detailSize**2*4);
 for(let c=0;c<4;c++){let lo=255,hi=0;for(let i=c;i<a.length;i+=4){lo=Math.min(lo,a[i]);hi=Math.max(hi,a[i])}assert.ok(hi-lo>30)}
});
test('material tiles repeat with mipmaps and do not undergo colour conversion',()=>{
 const t=createDetailTexture();assert.equal(t.colorSpace,NoColorSpace);
 assert.equal(t.wrapS,RepeatWrapping);assert.equal(t.wrapT,RepeatWrapping);
 assert.equal(t.minFilter,LinearMipmapLinearFilter);assert.equal(t.generateMipmaps,true);t.dispose();
});
test('periodic edge transitions have no larger average discontinuity than interior',()=>{
 const a=buildDetailPixels(),n=detailSize;
 for(const channel of [0,1,2,3]) {
  let edge=0,interior=0;
  for(let y=0;y<n;y++){edge+=Math.abs(a[(y*n+n-1)*4+channel]-a[y*n*4+channel]);
   for(let x=1;x<n;x++)interior+=Math.abs(a[(y*n+x)*4+channel]-a[(y*n+x-1)*4+channel]);}
  assert.ok(edge/n<interior/(n*(n-1))*1.5+2);
 }
});
