// Shared pure CPU horizon sweep, also run off the rendering thread.
const smooth=(v,a,b)=>{const t=Math.max(0,Math.min(1,(v-a)/(b-a)));return t*t*(3-2*t)};
export function createSolarSweep(ground,tops,n,step,sun,bytes,horizon=new Float32Array(n*n)){
  const xMajor=Math.abs(sun.x)>=Math.abs(sun.z);
  const major=xMajor?sun.x:sun.z,minor=xMajor?sun.z:sun.x;
  const stride=major>=0?-1:1,ratio=minor/Math.max(.00001,Math.abs(major));
  const rise=step*Math.max(0,sun.y)/Math.max(.00001,Math.abs(major));
  const at=(m,k)=>xMajor?k*n+m:m*n+k;
  let m=stride<0?n-1:0;
  return (rows=n)=>{
  for(let row=0;row<rows&&m>=0&&m<n;row++,m+=stride){
    for(let k=0;k<n;k++){
      const i=at(m,k),prev=m-stride;
      let ray=-64;
      if(prev>=0&&prev<n){
        const pos=k+ratio,lo=Math.floor(pos),f=pos-lo;
        const a=lo>=0&&lo<n?horizon[at(prev,lo)]:-64;
        const b=lo+1>=0&&lo+1<n?horizon[at(prev,lo+1)]:a;
        ray=a+(b-a)*f-rise;
      }
      horizon[i]=Math.max(ray,tops[i]);
      const h=Math.round(Math.max(0,Math.min(1,(ray+64)/768))*65535),o=i*4;
      bytes[o]=h>>8;bytes[o+1]=h&255;
      bytes[o+2]=sun.y>0?Math.round(255*smooth(ray-ground[i],.30,2.3)):0;
      bytes[o+3]=255;
    }
  }
  return m<0||m>=n;
  };
}
export function sweepSolar(ground,tops,n,step,sun,bytes,horizon){
  createSolarSweep(ground,tops,n,step,sun,bytes,horizon)(n);return bytes;
}
