import { transform } from './jsxCompiler.mjs';
import runtime from './reactRuntime.txt?raw';
import type { SourceFile } from './sourceFiles';

const scaffold: SourceFile[] = [
  { path: 'package.json', content: JSON.stringify({
    name: 'react-project', private: true, type: 'module',
    scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
    dependencies: { react: '18.3.1', 'react-dom': '18.3.1' }, devDependencies: { vite: '^5.4.21' },
  }, null, 2) },
  { path: 'index.html', content: `<!doctype html>
<html lang="zh-CN">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>React 应用</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.jsx"></script>
  </body>
</html>` },
  { path: 'src/main.jsx', content: `import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import './styles.css';

createRoot(document.getElementById('root')).render(<App />);` },
];

export function reactFiles(files: SourceFile[]) {
  const styles = files.filter(file => file.path.endsWith('.css'));
  if (!styles.length) throw new Error('缺少 React 工程样式表。');
  const fixedFiles = scaffold.map(file => ({ ...file }));
  fixedFiles[2].content = fixedFiles[2].content.replace("import './styles.css';",
    styles.map(file => `import './${file.path.slice(4)}';`).join('\n'));
  for (const file of files) {
    const fixed = fixedFiles.find(item => item.path === file.path);
    if (fixed && file.content !== fixed.content) throw new Error('请保留 React 工程入口与依赖配置。');
    if (!fixed && !/^src\/(?:[\w-]+\/)*[\w-]+\.(?:jsx?|css)$/.test(file.path)) {
      throw new Error(`不支持的 React 文件：${file.path}`);
    }
  }
  const result = [...fixedFiles, ...files.filter(file => !scaffold.some(s => s.path === file.path))];
  compile(result);
  return result;
}

function resolve(from: string, spec: string, paths: Set<string>) {
  if (['react', 'react-dom/client', 'react/jsx-runtime'].includes(spec)) return spec;
  if (!/^\.\.?\//.test(spec)) throw new Error(`${from} 使用了不支持的依赖 ${spec}`);
  const parts = from.split('/').slice(0, -1);
  for (const part of spec.split('/')) {
    if (part === '..') {
      if (!parts.pop()) throw new Error('模块路径超出工程目录');
    } else if (part !== '.') parts.push(part);
  }
  const base = parts.join('/');
  const target = ['', '.js', '.jsx', '/index.js', '/index.jsx'].map(ext => base + ext).find(path => paths.has(path));
  if (!target) throw new Error(`${from} 找不到模块 ${spec}`);
  return target;
}

// 只转换源码和检查依赖；生成的业务代码仅在沙箱内执行。
function compile(files: SourceFile[]) {
  const paths = new Set(files.map(file => file.path));
  const graph = new Map<string, Record<string, string>>();
  const modules: string[] = [];
  for (const { path, content } of files) {
    if (!/\.jsx?$/.test(path)) continue;
    let code: string;
    try {
      code = transform(content, { transforms: ['jsx', 'imports'], production: true, jsxRuntime: 'classic', filePath: path }).code;
    } catch (error) {
      throw new Error(`${path} 编译失败：${error instanceof Error ? error.message : '请检查 JSX'}`);
    }
    const deps: Record<string, string> = {};
    for (const match of code.matchAll(/\brequire\(\s*(['"])([^'"]+)\1\s*\)/g)) {
      deps[match[2]] = resolve(path, match[2], paths);
    }
    graph.set(path, deps);
    modules.push(`${JSON.stringify(path)}: function(require, exports, module){\n${code}\n}`);
  }
  const used = new Set(['src/main.jsx']);
  for (const path of used) for (const dep of Object.values(graph.get(path) ?? {})) used.add(dep);
  if (paths.has('src/records.js') && !used.has('src/records.js')) throw new Error('请在 App 中导入并使用数据接口。');
  if (![...used].some(path => /^src\/components\/.+\.jsx$/.test(path))) throw new Error('App 必须引用独立的 React 组件。');
  return `const modules = {${modules.join(',\n')}};
const imports = ${JSON.stringify(Object.fromEntries(graph))};
const cache = new Map(Object.entries(window.reactModules));
${files.filter(file => file.path.endsWith('.css')).map(file => `cache.set(${JSON.stringify(file.path)}, {});`).join('\n')}
function load(id) {
  if (cache.has(id)) return cache.get(id);
  if (!Object.hasOwn(modules,id)) throw Error('模块未找到：'+id);
  const m = {exports:{}};
  cache.set(id,m.exports);
  modules[id](name=>load(imports[id][name]),m.exports,m);
  cache.set(id,m.exports);
  return m.exports;
}
load('src/main.jsx');`;
}

export function reactPreview(files: SourceFile[]) {
  const css = files.filter(file => file.path.endsWith('.css')).map(file => file.content).join('\n');
  const script = `${runtime}\n;(()=>{${compile(files)}})();`;
  return scaffold[1].content.replace('</head>', () => `<style>${css.replace(/<\/style/gi, '<\\/style')}</style></head>`)
    .replace('<script type="module" src="/src/main.jsx"></script>', () => `<script>window.addEventListener('error',e=>{document.body.textContent='预览运行错误：'+e.message})</script><script>${script.replace(/<\/script/gi, '<\\/script')}</script>`);
}
