import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import assert from "node:assert/strict";
import ts from "typescript";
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
// heic-to/csp normally boots a Blob worker. Our HTML pins scripts by hash
// and only permits workers from this origin. Extract the package's literal
// worker with the TS parser, without evaluating the package or enabling blob
// scripts. Fail on upstream drift instead of shipping a broken codec.
const heicSource = readFileSync(
  "node_modules/heic-to/dist/csp/heic-to.js",
  "utf8",
);
const heicScript = ts.createSourceFile(
  "heic.js",
  heicSource,
  ts.ScriptTarget.ESNext,
  false,
  ts.ScriptKind.JS,
);
const workers = [];
function findWorker(node) {
  if (
    ts.isStringLiteral(node) &&
    node.text.includes("HEIF image not found") &&
    node.text.includes("onmessage=")
  )
    workers.push(node.text);
  ts.forEachChild(node, findWorker);
}
findWorker(heicScript);
assert.equal(workers.length, 1);
const [heic] = workers;
const allocate = "$6=new ImageData(P,a6)";
assert.equal(heic.split(allocate).length, 2);
assert(!heic.includes("new Function("));
const heicDir = join(dest, "..", "heic-1.6.7");
mkdirSync(heicDir, { recursive: true });
// Bound the RGBA allocation before ImageData is created. Larger originals
// can still be stored and downloaded without a locally decoded preview.
writeFileSync(
  join(heicDir, "worker.js"),
  heic.replace(
    allocate,
    "$6;if(!(P>0&&a6>0&&P*a6<=64000000))throw new Error('HEIF dimensions outside preview limit');$6=new ImageData(P,a6)",
  ),
);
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
The HEIF worker is served separately with a pixel limit added by scripts/codecs.mjs.
libheif (LGPL 3.0): https://github.com/strukturag/libheif
libraw-wasm 1.6.0 (ISC), ybouane and contributors: https://github.com/ybouane/LibRaw-Wasm
The browser bridge is adapted in scripts/codecs.mjs for Content Security Policy compatibility.
LibRaw (LGPL 2.1 or CDDL 1.0): https://github.com/LibRaw/LibRaw
exifr 7.1.3 (MIT): https://github.com/MikeKovarik/exifr
See the companion license texts in this directory. The public project includes the package lockfile and build steps for replacing the media libraries.`,
);
