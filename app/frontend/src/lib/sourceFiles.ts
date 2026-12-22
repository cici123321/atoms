import { reactFiles, reactPreview } from './reactProject';
import { clientModule, frontendOnly, isSplit, splitProject } from './dataProject';
import { projectZip } from './projectZip';

export interface SourceFile { path: string; content: string }

const required = ['index.html', 'styles.css', 'app.js'];
const styleLink = /<link\s+(?:rel\s*=\s*["']stylesheet["']\s+href\s*=\s*["'](?:\.\/)?styles\.css["']|href\s*=\s*["'](?:\.\/)?styles\.css["']\s+rel\s*=\s*["']stylesheet["'])\s*\/?>/i;
const scriptLink = /<script\s+src\s*=\s*["'](?:\.\/)?app\.js["']\s*>\s*<\/script\s*>/i;

export function assemblePreview(files: SourceFile[]): string {
  if (isSplit(files)) return reactPreview(frontendOnly(files));
  if (files.some(file => file.path === 'src/App.jsx')) return reactPreview(files);
  const sources = new Map(files.map(file => [file.path, file.content]));
  const html = sources.get('index.html') ?? '';
  const css = sources.get('styles.css')?.replace(/<\/style/gi, tag => '<\\/' + tag.slice(2));
  const js = sources.get('app.js')?.replace(/<\/script/gi, tag => '<\\/' + tag.slice(2));
  return html.replace(scriptLink, () => `<script>${js}\n</script>`)
    .replace(styleLink, () => `<style>${css}</style>`);
}

export function applyEdits(files: SourceFile[], edits: unknown): SourceFile[] {
  if (!Array.isArray(edits) || !edits.length) throw new Error('补丁为空或格式错误');
  const next = files.map(file => ({ ...file }));
  for (const edit of edits) {
    const { path, search, replace } = edit ?? {};
    const file = next.find(item => item.path === path);
    if (!file || typeof search !== 'string' || !search.length || typeof replace !== 'string') {
      throw new Error('补丁文件或字段无效');
    }
    const at = file.content.indexOf(search);
    if (at < 0 || at !== file.content.lastIndexOf(search)) throw new Error(`${path} 中未找到唯一匹配`);
    file.content = file.content.slice(0, at) + replace + file.content.slice(at + search.length);
  }
  if (!next.some(file => file.path === (isSplit(next) ? 'frontend/index.html' : 'index.html') && file.content.trim())) throw new Error('缺少入口页面');
  return next;
}

export class ManifestSyntaxError extends Error {}

// 只提取完整对象，不猜测被截断的源码，也不改变文件内的转义字符。
function decodeManifest(raw: string) {
  const text = raw.trim();
  try {
    return JSON.parse(text);
  } catch {
    const start = text.search(/\{\s*"files"\s*:/);
    const end = text.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch {
        // 不接受未闭合的字符串或残缺的对象。
      }
    }
    throw new ManifestSyntaxError('生成的工程内容被截断或格式不正确，请简化需求后重试。');
  }
}

export function parseManifest(raw: string, generated = false): SourceFile[] {
  let files: SourceFile[] = decodeManifest(raw)?.files;
  if (!Array.isArray(files) || !files.length) throw new Error('文件清单为空，请重试。');
  for (const file of files) {
    if (typeof file?.path === 'string') file.path = file.path.replace(/^(?:\.\/)+/, '');
  }
  const split = isSplit(files);
  if (split) files = frontendOnly(files);
  const react = files.some(file => file?.path === 'src/App.jsx');
  const connected = react && files.some(file => file.path === 'src/App.jsx' && /\buseRecords\s*\(/.test(file.content));
  if (split && !connected) throw new Error('请保留应用的数据接口');
  if (connected) files = [...files.filter(file => file.path !== clientModule.path), { ...clientModule }];
  if (generated && react) {
    files = files.filter(file => !['index.html', 'package.json', 'src/main.jsx'].includes(file?.path));
  }
  const paths = new Set<string>();
  for (const file of files) {
    if (typeof file?.path !== 'string' || !/^(?:[\w-]+\/)*[\w-]+\.(?:html|css|jsx?|txt|md|json)$/.test(file.path) || paths.has(file.path) || typeof file.content !== 'string' || !file.content.trim()) {
      throw new Error('文件名重复、格式不正确或文件内容为空，请重试。');
    }
    paths.add(file.path);
    if (/\blocalStorage\b|(?:src|href)\s*=\s*['"](?:https?:)?\/\/|(?:url\(|@import\s+)\s*['"]?(?:https?:)?\/\//i.test(file.content)) {
      throw new Error('文件使用了外部资源或本地存储，请重试。');
    }
  }
  if (react) {
    const prepared = reactFiles(files);
    return connected ? splitProject(prepared) : prepared;
  }
  if (!required.every(name => paths.has(name))) throw new Error('缺少入口、样式或脚本文件，请重试。');
  const html = files.find(file => file.path === 'index.html')!.content;
  if (!styleLink.test(html) || !scriptLink.test(html) || !/<\/html\s*>/i.test(html)) {
    throw new Error('入口页面不完整或未正确引用样式和脚本，请重试。');
  }
  return [...required.map(name => files.find(file => file.path === name)!), ...files.filter(file => !required.includes(file.path))];
}

export function readProject(code: string | null) {
  if (!code) return { files: [], html: '' };
  try {
    const files = parseManifest(code);
    return { files, html: assemblePreview(files) };
  } catch {
    // 仅历史记录允许直接展示原始单页。
    return { files: [{ path: 'index.html', content: code }], html: code };
  }
}

export function downloadSources(files: SourceFile[]) {
  const downloads = isSplit(files) || files.some(file => file.path === 'src/App.jsx')
    ? [{ path: 'react-project.zip', blob: projectZip(files) }]
    : files.map(file => ({ path: file.path, blob: new Blob([file.content], { type: 'application/octet-stream' }) }));
  for (const file of downloads) {
    const url = URL.createObjectURL(file.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = file.path;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}
