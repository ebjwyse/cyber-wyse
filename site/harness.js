// harness.js — runs the REAL game (rust.html) headlessly to catch runtime bugs
// and prove the enemy AI plans and follows routes (including ladder climbs).
const fs=require("fs");
const html=fs.readFileSync("rust.html","utf8");
const code=html.match(/<script>([\s\S]*?)<\/script>/)[1].replace('"use strict";','');

const noop=()=>{};
function ctxStub(){ return new Proxy({},{ get:(t,p)=>{
  if(["createLinearGradient"].includes(p)) return ()=>({addColorStop:noop});
  if(typeof p==="string") return noop;
  return undefined;
}, set:()=>true }); }
const els={};
function el(id){ return els[id]||(els[id]={id,checked:false,style:{},value:"",
  textContent:"", addEventListener:noop, getContext:()=>ctxStub(), width:800, height:500,
  classList:{add:noop,remove:noop,toggle:noop,contains:()=>false} }); }
global.document={ getElementById:el, documentElement:{} };
global.getComputedStyle=()=>({getPropertyValue:()=>"#00e5b4"});
const listeners={}; global.addEventListener=(e,f)=>{(listeners[e]=listeners[e]||[]).push(f);};
let raf=null; global.requestAnimationFrame=cb=>{ raf=cb; };

let api;
try{
  api=new Function(code+`; return {
    start, get running(){return running;}, get ended(){return ended;},
    get enemies(){return enemies;}, get player(){return player;},
    get difficulty(){return difficulty;}, NAV, aStar, nearest,
    setKey:(k,v)=>{keys[k]=v;}, spawnEnemy, planFor:(e)=>planFor(e)
  };`)();
}catch(e){ console.log("FAIL: load threw:\n",e.stack); process.exit(1); }
console.log("  ok  game loads without error");

let pass=0,fail=0; const check=(n,c)=>c?(pass++,console.log("  ok  "+n)):(fail++,console.log("FAIL  "+n));

try{
  // --- nav sanity (mirrors nav.test.js but against the in-game graph) ---
  check("in-game nav-graph has nodes", api.NAV.length>8);
  const gnd=api.nearest(api.NAV,40,470), top=api.nearest(api.NAV,380,110);
  const path=api.aStar(api.NAV,gnd.id,top.id);
  check("A* finds a ground->top route in the live graph", !!path && path.length>2);
  if(path){ const moves=[]; for(let i=0;i<path.length-1;i++){ const e=api.NAV[path[i]].edges.find(e=>e.to===path[i+1]); moves.push(e.move);} 
    check("that route climbs ladders", moves.filter(m=>m==="climb").length>=2);
    console.log("       route: "+moves.join(" -> ")); }

  // --- start and run with simulated play ---
  api.start();
  check("game starts running", api.running);
  api.spawnEnemy(); // guarantee at least one drone immediately

  let planned=false, climbed=false, frames=0, maxDrones=0;
  api.setKey("d",true); // hold right
  for(let i=0;i<4000;i++){
    if(i%300===150){ api.setKey("w",true);} else { api.setKey("w",false);} // occasional jump
    if(i%140<10){ api.setKey("f",true);} else { api.setKey("f",false);}    // occasional fire
    raf && raf(); frames++;
    maxDrones=Math.max(maxDrones,api.enemies.length);
    for(const e of api.enemies){ if(e.path && e.path.length>1) planned=true; if(e.move==="climb") climbed=true; }
    if(api.ended){ api.start(); api.setKey("d",true); } // restart to keep simulating
  }
  console.log(`  ok  ran ${frames} frames, peak ${maxDrones} drones, no runtime error`);
  check("enemies planned multi-node routes during play", planned);

  // deterministic climb check: park the player up high with a ground enemy and
  // confirm the drone actually climbs to hunt (emergent play can kill drones on
  // the ground floor before they ever need to climb, so we force the situation)
  api.start();
  api.player.x = 180; api.player.y = 190; api.player.inv = 9e9; // on highL, not the win zone
  api.enemies.length = 0;
  api.spawnEnemy();
  let drobeClimbed = false;
  for (let i = 0; i < 400; i++) { raf && raf(); for (const e of api.enemies) if (e.move === "climb") drobeClimbed = true; if (drobeClimbed) break; }
  check("an enemy climbs a ladder to hunt a player above it", drobeClimbed);
  check("difficulty stayed within tuned bounds", api.difficulty>=0.6 && api.difficulty<=1.8);
  check("drone count respected a cap (didn't explode)", maxDrones<=8);

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail?1:0);
}catch(e){ console.log("FAIL during play:\n",e.stack); process.exit(1); }
