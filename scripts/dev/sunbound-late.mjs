// Which models would have to be built in the middle of play? Visits every stage of every mission and
// says. Should print nothing after "late:". Tests only (SPORTLE_TEST=1).
//   node scripts/dev/sunbound-late.mjs [0|1|2]   (a third of the missions each, to run side by side; REENACTED=1 for the second campaign, everything
//   remembered; ONLY=r_drop,ashes for some missions, whatever the third)
import { chromium } from "playwright";
import { spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const R = new URL("../../src/shared/", import.meta.url).href;
const story=await import(R+"sunboundstory.ts");
const all=[...new Set(Object.values(story).filter(Array.isArray).flat().filter(m=>m&&m.id&&m.stages).map(m=>m))];
const half=Number(process.argv[2]||0),port=String(31950+half);
const s=spawn("node",["src/server/index.ts"],{env:{...process.env,PORT:port,HOST:"127.0.0.1",PUBLIC_ORIGIN:"https://sand.example",DATA_DIR:mkdtempSync(join(tmpdir(), "sportle-late-")),SPORTLE_TEST:"1"}});
await new Promise(r=>setTimeout(r,1500));
const b=await chromium.launch({executablePath:process.env.CHROME_PATH||undefined,args:["--enable-gpu","--use-angle=metal","--ignore-gpu-blocklist"]});
const p=await b.newPage({viewport:{width:640,height:360}});p.on("pageerror",e=>console.log(e.stack||String(e)));
await p.goto("http://127.0.0.1:"+port+"/sunbound?debug");await p.waitForFunction(()=>window.sun?.scene.t>.5);
console.log("title",await p.evaluate(()=>window.sun.scene.missed.splice(0)));
const made=p.waitForResponse(r=>r.url().endsWith("/api/create"));await p.click("#training");const {code,credential}=await(await made).json();
await p.waitForFunction(()=>window.sun.scene.view?.stage==="ring");
const act=o=>fetch(`http://127.0.0.1:${port}/api/sunbound/act?room=${code}`,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+credential},body:JSON.stringify({do:"test",...o})});
const ring=new Set(await p.evaluate(()=>window.sun.scene.needs("training"))); // still on show for a moment
const out={},re=!!process.env.REENACTED,list=re?all:all.filter(m=>!m.id.startsWith("r_")),more=re?{campaign:"reenacted",done:all.map(m=>m.id),picks:{witness:"public",market:"ren"}}:{};
const only=process.env.ONLY?.split(",");
for(const m of list.filter((q,i)=>only?only.includes(q.id):i%3===half)){
  // Out of the last mission first: what it still shows would be asked for again.
  await act({mission:"training",stage:"ring"});await p.waitForFunction(()=>window.sun.scene.view?.stage==="ring");await p.waitForTimeout(250);
  await p.evaluate(async m=>{const s=window.sun.scene;for(const [k] of [...s.meshes])if(!s.needs(m).includes(k))s.meshes.delete(k);await s.load(m);s.missed.length=0;},m.id);
  for(const st of m.stages){const id=st.id??st;await act({...more,mission:m.id,stage:id,hp:100});for(const y of [0,2,4]){await act({yaw:y,hp:100});await p.waitForTimeout(260);}await act({st:20,hp:100});await p.waitForTimeout(200);
   let x=await p.evaluate(()=>window.sun.scene.missed.splice(0));x=x.filter(n=>!ring.has(n));if(x.length)(out[m.id]??=[]).push(...x);}
}
console.log("late:",JSON.stringify(out,null,0));await b.close();s.kill();process.exit(0);
