import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

// 复用 Vite 和 Tailwind 已锁定的编译工具，不在运行时访问网络。
const require = createRequire(import.meta.url);
const { build } = createRequire(require.resolve('vite'))('esbuild');
const compiler = createRequire(require.resolve('tailwindcss')).resolve('sucrase');
const dir = fileURLToPath(new URL('../src/lib/', import.meta.url));
const common = { bundle: true, minify: true, platform: 'browser', legalComments: 'inline', define: { 'process.env.NODE_ENV': '"production"' } };
await build({ ...common, stdin: { contents: `export {transform} from ${JSON.stringify(compiler)}`, resolveDir: process.cwd() }, format: 'esm', outfile: dir+'jsxCompiler.mjs' });
await build({ ...common, stdin: {contents: `import React from 'react';import * as DOM from 'react-dom/client';import * as jsx from 'react/jsx-runtime';window.reactModules={'react':React,'react-dom/client':DOM,'react/jsx-runtime':jsx}`,resolveDir:process.cwd()}, format:'iife',outfile:dir+'reactRuntime.txt' });
