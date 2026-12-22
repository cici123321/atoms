import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {build} from 'vite';
import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
const req=createRequire(import.meta.url);
const es=createRequire(req.resolve('vite'))('esbuild');
const bundle=await es.build({stdin:{contents:`export * from "./src/lib/sourceFiles";export * from "./src/lib/projectZip";`,resolveDir:process.cwd()},bundle:true,write:false,format:'esm',loader:{'.txt':'text'}});
const {parseManifest,applyEdits,readProject,projectZip}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].contents).toString('base64'));
const raw=JSON.stringify({files:[
  {path:'src/App.jsx',content:`import React from "react";import Counter from "./components/Counter.jsx";export default function App(){return <Counter/>}`},
  {path:'src/components/Counter.jsx',content:`import React,{useState} from "react";export default function Counter(){const [n,set]=useState(0);return <button onClick={()=>set(n+1)}>计数 {n}</button>}`},
  {path:'src/styles.css',content:'button{color:orange}'}
]});
const variant = JSON.parse(raw).files.map(file => ({...file, path:'./'+file.path.replace('styles.css','index.css')}));
variant[1].content = `import './Counter.css';` + variant[1].content;
variant.push({path:'./src/components/Counter.css',content:'button{padding:8px}'}, {path:'index.html',content:'<div id="root"></div>'});
const compatible = parseManifest(JSON.stringify({files:variant}), true);
const saved = readProject(JSON.stringify({files:compatible}));
assert.equal(saved.files.length,7);
assert(saved.html.includes('padding:8px') && saved.html.includes('color:orange'));
assert(compatible.find(file=>file.path==='src/main.jsx').content.includes('./index.css'));
assert.throws(()=>parseManifest(JSON.stringify({files:variant.concat({path:'src/App.jsx',content:'duplicate'})}),true));
assert.throws(()=>parseManifest(JSON.stringify({files:variant.concat({path:'../invalid.jsx',content:'invalid'})}),true));
const files=parseManifest(raw);
assert.equal(files.length,6);
const next=applyEdits(files,[{path:'src/styles.css',search:'orange',replace:'green'}]);
const {html}=readProject(JSON.stringify({files:next}));
assert(html.includes('color:green') && html.includes('window.reactModules'));
const script=[...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].at(-1)[1];
es.transformSync(script);
let result;
const reactModules={react:React,'react-dom/client':{createRoot:()=>({render:element=>{result=renderToStaticMarkup(element)}})}};
vm.runInNewContext(script.slice(script.indexOf(';(()=>{const modules =')), {window:{reactModules},document:{getElementById:()=>null}});
assert.equal(result,'<button>计数 0</button>');
assert.equal(readProject('<html>旧版</html>').html,'<html>旧版</html>');
assert(readProject(JSON.stringify({files:[{path:'index.html',content:`<html><link rel="stylesheet" href="styles.css"><script src="app.js"></script></html>`},{path:'styles.css',content:'body{}'},{path:'app.js',content:'let a=1'}]})).html.includes('<script>let a=1'));
assert.throws(()=>parseManifest(raw.replace('Counter.jsx','Missing.jsx')));
const dir=fs.mkdtempSync('./sample-');
try {
  fs.writeFileSync(dir+'/project.zip',Buffer.from(await projectZip(next).arrayBuffer()));
  execFileSync('unzip',['-q',dir+'/project.zip','-d',dir]);
  for(const f of next)assert.equal(fs.readFileSync(dir+'/'+f.path,'utf8'),f.content);
  await build({root:dir,configFile:false,logLevel:'error',build:{write:false}});
  console.log('React 组件渲染、预览组装、补丁、旧版兼容、ZIP 解压及独立构建通过');
} finally {fs.rmSync(dir,{recursive:true})}
