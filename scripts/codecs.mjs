import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
const dest = "public/codecs/libraw-1.6.0",
  src = "node_modules/libraw-wasm/dist";
mkdirSync(dest, { recursive: true });
for (const name of ["index.js", "libraw.wasm"])
  copyFileSync(join(src, name), join(dest, name));
// The pinned Emscripten glue emits two invokers with new Function. Implement
// their calling conventions with closures so files cannot require unsafe-eval.
// The WASM and decoder implementation stay untouched. Fail the build on drift.
const source = readFileSync(join(src, "worker.js"), "utf8");
const invoker = `function li(types,method,returns){
 const dynamic=vt(types), arity=types.length-2
 return (_name,_err,invoke,fn,clean,read,self,...params)=>function(...args){
   const destructors=dynamic?[]:null, wired=[]
   if(method)wired.push(self(destructors,this))
   for(let i=0;i<arity;i++)wired.push(params[i](destructors,args[i]))
   const result=invoke(fn,...wired)
   if(dynamic)clean(destructors)
   else {
     let index=arity,offset=0
     for(let i=method?1:2;i<types.length;i++,offset++)
       if(types[i].destructorFunction!==null)params[index++](wired[offset])
   }
   if(returns)return read(result)
 }
}`;
const caller = `zi=(count,types,kind)=>{
 const [out,...params]=Ni(count,types)
 return xi(function(handle,method,destructors,args){
   const values=params.map((p,i)=>p.readValueFromPointer(args+i*8))
   const target=kind===3?null:P.toValue(handle)
   const result=kind===0?target(...values):kind===1?target[pr(method)](...values):kind===2?new target(...values):values.at(-1)
   if(!out.isVoid)return ji(out.toWireType.bind(out),destructors,result)
 })
}`;
assert.equal((source.match(/new Function\(/g) || []).length, 2);
const worker = source
  .replace(/function li\(e,r,t,n\)\{[\s\S]*?(?=function ht\()/, invoker)
  .replace(/zi=\(e,r,t\)=>\{[\s\S]*?(?=,Hi=e=>)/, caller);
assert(
  worker.includes(invoker) &&
    worker.includes(caller) &&
    !worker.includes("new Function("),
);
writeFileSync(join(dest, "worker.js"), worker);
const noticeDir = join(dest, "..", "notices");
mkdirSync(noticeDir, { recursive: true });
const notices = {
  mediabunny: "mediabunny/LICENSE",
  "aac-encoder": "@mediabunny/aac-encoder/LICENSE",
  "ffmpeg-lgpl": "@mediabunny/aac-encoder/licenses/ffmpeg/COPYING.LGPLv2.1",
  "heic-to": "heic-to/LICENSE",
  exifr: "exifr/LICENSE",
};
for (const [name, file] of Object.entries(notices))
  copyFileSync(join("node_modules", file), join(noticeDir, name + ".txt"));
writeFileSync(
  join(noticeDir, "sources.txt"),
  `AlbumDays media components
Source and build instructions: https://github.com/jash65571/OneAlbum
Mediabunny and AAC encoder 1.66.8 (MPL 2.0): https://github.com/Vanilagy/mediabunny
FFmpeg AAC (LGPL 2.1 or later): https://github.com/Vanilagy/mediabunny/tree/main/packages/aac-encoder
heic-to 1.6.7 (LGPL 3.0): https://github.com/hoppergee/heic-to
libheif (LGPL 3.0): https://github.com/strukturag/libheif
libraw-wasm 1.6.0 (ISC), ybouane and contributors: https://github.com/ybouane/LibRaw-Wasm
The browser bridge is adapted in scripts/codecs.mjs for Content Security Policy compatibility.
LibRaw (LGPL 2.1 or CDDL 1.0): https://github.com/LibRaw/LibRaw
exifr 7.1.3 (MIT): https://github.com/MikeKovarik/exifr
See the companion license texts in this directory. The public project includes the package lockfile and build steps for replacing the media libraries.`,
);
