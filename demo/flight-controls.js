import {createFlightMotion,flightLimits} from './flight-motion.js';

// Pointer ownership is per control. The look surface, joystick and elevation
// buttons can be held by independent fingers, including non-primary pointers.
export function bindFlight({camera,groundAt,enter,exit,home,change,look}){
  const $=id=>document.getElementById(id);
  const root=$('flight-controls'),stick=$('flight-stick'),thumb=$('flight-thumb'),lookArea=$('flight-look');
  const input={x:0,z:0,y:0},held=new Map();
  const motion=createFlightMotion(groundAt);
  let active=false,mode=0,stickId=null,lookId=null,last,readout=0;
  function clear(){held.clear();stickId=lookId=null;last=undefined;input.x=input.z=input.y=0;thumb.style.transform='translate(0px,0px)';motion.stop();change()}
  function position(e){
    const r=stick.getBoundingClientRect(),radius=r.width*.5,dx=(e.clientX-r.left-radius)/(.68*radius),dy=(e.clientY-r.top-radius)/(.68*radius);
    const length=Math.hypot(dx,dy),m=Math.min(1,length),n=length>0?1/length:0;
    const v=m<=.09?0:(m-.09)/.91;
    input.x=dx*n*v;input.z=-dy*n*v;
    thumb.style.transform='translate('+dx*n*m*radius*.56+'px,'+dy*n*m*radius*.56+'px)';change();
  }
  stick.addEventListener('pointerdown',e=>{if(!active||stickId!==null)return;e.preventDefault();stickId=e.pointerId;stick.setPointerCapture(stickId);position(e)});
  stick.addEventListener('pointermove',e=>{if(e.pointerId===stickId)position(e)});
  const releaseStick=e=>{if(e.pointerId!==stickId)return;stickId=null;input.x=input.z=0;thumb.style.transform='translate(0px,0px)';change()};
  for(const event of ['pointerup','pointercancel','lostpointercapture'])stick.addEventListener(event,releaseStick);
  lookArea.addEventListener('pointerdown',e=>{if(!active||lookId!==null)return;e.preventDefault();lookId=e.pointerId;last={x:e.clientX,y:e.clientY};lookArea.setPointerCapture(lookId)});
  lookArea.addEventListener('pointermove',e=>{if(e.pointerId!==lookId||!last)return;const gain=1.65/Math.min(innerWidth,innerHeight);
    look(gain*(e.clientX-last.x),gain*(e.clientY-last.y));last={x:e.clientX,y:e.clientY};change()});
  for(const event of ['pointerup','pointercancel','lostpointercapture'])lookArea.addEventListener(event,e=>{if(e.pointerId===lookId){lookId=null;last=undefined}});
  for(const el of [$('flight-up'),$('flight-down')]){
    const update=()=>{input.y=Math.max(-1,Math.min(1,[...held.values()].reduce((a,b)=>a+b,0)));change()};
    el.addEventListener('pointerdown',e=>{if(!active)return;e.preventDefault();held.set(e.pointerId,el.id==='flight-up'?1:-1);el.setPointerCapture(e.pointerId);update()});
    for(const event of ['pointerup','pointercancel','lostpointercapture'])el.addEventListener(event,e=>{held.delete(e.pointerId);update()});
  }
  const buttons=[...$('flight-speeds').querySelectorAll('button')];
  function speed(next){mode=next;buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===mode)));change()}
  buttons.forEach((b,i)=>{
    // Do not rely on a compatibility click: a second finger can select a
    // speed while the first finger retains joystick capture.
    b.addEventListener('pointerdown',e=>{if(active){e.preventDefault();speed(i)}});
    b.onclick=()=>speed(i);
  });
  function gauges(){
    const speed=Math.hypot(motion.velocity.x,motion.velocity.z),height=Math.max(0,camera.position.y-groundAt(camera.position.x,camera.position.z));
    $('flight-speed-value').textContent=Math.round(speed);
    $('flight-height-value').textContent=height.toFixed(height<10?1:0);
    $('flight-speed-gauge').style.setProperty('--arc',Math.min(1,speed/80)*360+'deg');
    $('flight-height-gauge').style.setProperty('--arc',Math.min(1,height/(flightLimits.ceiling-30))*360+'deg');
  }
  function show(){
    if(active)return; if(!enter())return;
    active=true;root.hidden=false;$('flight-launch').hidden=true;
    document.body.classList.add('flying');clear();speed(0);gauges();
  }
  function hide(){
    if(!active)return;active=false;clear();root.hidden=true;document.body.classList.remove('flying');exit();
  }
  $('flight-launch').onclick=show;
  $('flight-home').onclick=()=>{clear();home();gauges();change()};
  $('flight-exit').onclick=hide;
  window.addEventListener('blur',clear);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)clear()});
  return {show,hide,clear,get active(){return active},
    get moving(){return active&&(!!(input.x||input.z||input.y)||motion.moving)},
    update(dt){
      if(!active)return;
      if(motion.step(camera.position,camera.rotation.y,input,mode,dt)){camera.updateMatrixWorld();change()}
      readout+=dt;if(readout>=.10){readout=0;gauges()}
    }
  };
}
