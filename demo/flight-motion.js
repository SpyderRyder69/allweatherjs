// Metres and real wall-clock seconds, independent of the weather playback rate.
export const flightLimits=Object.freeze({radius:280,softEdge:55,ceiling:180,clearance:1.05,verticalSpeed:8,speeds:[5,25,80]});
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const smooth=(n)=>{const t=clamp(n,0,1);return t*t*(3-2*t)};
export function createFlightMotion(groundAt){
  const velocity={x:0,y:0,z:0};
  function stop(){velocity.x=velocity.y=velocity.z=0}
  function step(position,yaw,input,mode,dt){
    dt=clamp(dt,0,.1);if(!dt)return false;
    const {radius,softEdge,ceiling,clearance,verticalSpeed,speeds}=flightLimits;
    let x=input.x||0,z=input.z||0;
    const length=Math.hypot(x,z);if(length>1){x/=length;z/=length}
    const speed=speeds[mode]??speeds[0];
    let tx=(Math.cos(yaw)*x-Math.sin(yaw)*z)*speed,tz=(-Math.sin(yaw)*x-Math.cos(yaw)*z)*speed;
    const distance=Math.hypot(position.x,position.z);
    if(distance>radius-softEdge){
      const nx=position.x/distance,nz=position.z/distance,out=tx*nx+tz*nz;
      if(out>0){const slow=smooth((distance-radius+softEdge)/softEdge);tx-=out*nx*slow;tz-=out*nz*slow}
    }
    const ty=clamp(input.y||0,-1,1)*verticalSpeed;
    const blend=1-Math.exp(-dt/((length||ty) ? .24 : .16));
    velocity.x+=(tx-velocity.x)*blend;velocity.z+=(tz-velocity.z)*blend;velocity.y+=(ty-velocity.y)*blend;
    for(const k of ['x','y','z'])if(Math.abs(velocity[k])<.015)velocity[k]=0;
    if(!velocity.x&&!velocity.y&&!velocity.z)return false;
    // Swept substeps, including at 80 m/s: never tunnel across the lake rim or
    // a steep terrain triangle. The floor is the actual ground/water lookup.
    const steps=Math.max(1,Math.ceil(Math.hypot(velocity.x,velocity.z)*dt/.35));
    for(let i=0;i<steps;i++){
      const t=dt/steps;
      let px=position.x+velocity.x*t,pz=position.z+velocity.z*t;
      const d=Math.hypot(px,pz);
      if(d>radius){
        const nx=px/d,nz=pz/d;px=nx*radius;pz=nz*radius;
        const out=velocity.x*nx+velocity.z*nz;
        if(out>0){velocity.x-=out*nx;velocity.z-=out*nz}
      }
      const floor=groundAt(px,pz)+clearance;
      let py=position.y+velocity.y*t;
      if(py<floor){py=floor;if(velocity.y<0)velocity.y=0}
      if(py>ceiling){py=ceiling;if(velocity.y>0)velocity.y=0}
      position.x=px;position.y=py;position.z=pz;
    }
    return true;
  }
  return {velocity,stop,step,get moving(){return !!(velocity.x||velocity.y||velocity.z)}};
}
