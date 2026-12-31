import {sweepSolar} from './highland-sweep.js';
let ground,tops,n,step,horizon;
self.onmessage=({data})=>{
  if(data.ground){({ground,tops,n,step}=data);horizon=new Float32Array(n*n);return}
  const bytes=new Uint8Array(n*n*4);
  sweepSolar(ground,tops,n,step,data.sun,bytes,horizon);
  self.postMessage({id:data.id,bytes},[bytes.buffer]);
};
