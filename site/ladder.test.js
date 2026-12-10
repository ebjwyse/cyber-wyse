// Targeted test for the reported bug: can the player step off the top of a ladder?
const fs=require("fs");
const code=fs.readFileSync("rust.html","utf8").match(/<script>([\s\S]*?)<\/script>/)[1].replace('"use strict";','');
const noop=()=>{};
function ctxStub(){return new Proxy({},{get:(t,p)=>p==="createLinearGradient"?(()=>({addColorStop:noop})):noop,set:()=>true});}
const els={}; const el=id=>els[id]||(els[id]={id,checked:false,style:{},addEventListener:noop,getContext:()=>ctxStub(),width:800,height:500,classList:{contains:()=>false,add:noop,remove:noop,toggle:noop},textContent:""});
global.document={getElementById:el,documentElement:{}}; global.getComputedStyle=()=>({getPropertyValue:()=>"#000"});
global.addEventListener=noop; let raf=null; global.requestAnimationFrame=cb=>{raf=cb;};
const api=new Function(code+`;return{start,get player(){return player;},setKey:(k,v)=>{keys[k]=v;},clearKeys:()=>{for(const k in keys)keys[k]=false;},LADDERS,PLATS};`)();

let pass=0,fail=0; const check=(n,c)=>c?(pass++,console.log("  ok  "+n)):(fail++,console.log("FAIL  "+n));
api.start();
// place player at the bottom of the first ground->lowL ladder (x=100)
const L=api.LADDERS.find(l=>l.x===100&&l.yBottom===470);
api.player.x=100; api.player.y=L.yBottom-api.player.h/2; api.player.climbing=false;
// hold UP and step frames to climb to the top
api.clearKeys(); api.setKey("arrowup",true);
let climbedTo=null;
for(let i=0;i<120;i++){ raf&&raf(); if(api.player.y<=L.yTop-api.player.h/2+2){ climbedTo=api.player.y; break; } }
check("player climbs to the top of the ladder", climbedTo!==null);
const yAtTop=api.player.y;
// now release up, press RIGHT to step off onto lowL platform
api.clearKeys(); api.setKey("arrowright",true);
let movedRight=false, landed=false;
const startX=api.player.x;
for(let i=0;i<14;i++){ raf&&raf();
  if(api.player.x>startX+10) movedRight=true;
  if(!api.player.climbing && api.player.onGround) landed=true;
}
check("pressing RIGHT at the top moves the player horizontally", movedRight);
check("player is no longer stuck climbing", !api.player.climbing);
check("player ends up standing on a platform (not falling)", api.player.onGround);
const lowL=api.PLATS.find(p=>p.id==="lowL");
check("player landed on the upper platform (lowL), didn't fall to ground",
      Math.abs((api.player.y+api.player.h/2)-lowL.y)<4);
console.log("       final: x="+api.player.x.toFixed(0)+" y="+api.player.y.toFixed(0)+" climbing="+api.player.climbing+" onGround="+api.player.onGround);
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail?1:0);

// regression: climbing a stacked ladder must pass THROUGH an intermediate platform
(function(){
  api.start();
  api.player.x=100; api.player.y=370-api.player.h/2; api.player.climbing=true;
  api.clearKeys(); api.setKey("arrowup",true);
  let reachedTop=false;
  for(let i=0;i<160;i++){ raf&&raf(); if(api.player.y<=190-api.player.h/2+3){ reachedTop=true; break; } if(!api.player.climbing) break; }
  console.log((reachedTop?"  ok  ":"FAIL  ")+"climb passes through mid platform to the top (stacked ladders)");
  if(!reachedTop) process.exitCode=1;
})();
