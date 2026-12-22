import { useMemo } from 'react';
import { ChevronRight, FileCode2, Folder, FolderOpen } from 'lucide-react';
import type { SourceFile } from '@/lib/sourceFiles';

interface Node {
  name: string;
  path: string;
  children?: Map<string, Node>;
}

function buildTree(files: SourceFile[]) {
  const root = new Map<string, Node>();
  for (const file of files) {
    const parts = file.path.split('/');
    const name = parts.pop()!;
    let level = root;
    let path = '';
    for (const part of parts) {
      path = path ? `${path}/${part}` : part;
      if (!level.has(part)) level.set(part, { name: part, path, children: new Map() });
      level = level.get(part)!.children!;
    }
    level.set(name, { name, path: file.path });
  }
  return root;
}

interface Props {
  files: SourceFile[];
  selected: string;
  collapsed: Set<string>;
  onToggle: (path: string) => void;
  onSelect: (path: string) => void;
}

export function FileTree({ files, selected, collapsed, onToggle, onSelect }: Props) {
  const root = useMemo(() => buildTree(files), [files]);
  function branch(level: Map<string, Node>) {
    const nodes = [...level.values()].sort((a, b) =>
      Number(!!b.children) - Number(!!a.children) || a.name.localeCompare(b.name, 'zh-CN', { numeric: true }));
    return nodes.map(({ name, path, children }) => {
      const open = !collapsed.has(path);
      const Icon = children ? (open ? FolderOpen : Folder) : FileCode2;
      const active = selected === path;
      return (
        <li key={path}>
          <button type="button" title={path}
            aria-expanded={children ? open : undefined}
            aria-current={active ? 'true' : undefined}
            onClick={() => children ? onToggle(path) : onSelect(path)}
            className={`flex w-full items-center gap-1.5 rounded-md py-2 pl-1 pr-2 text-left text-xs ${active ? 'bg-[var(--teal-soft)] text-[var(--teal-ink)]' : 'hover:bg-[var(--surface-sunken)]'}`}>
            {children && <ChevronRight aria-hidden size={13} className={`shrink-0 transition-transform ${open ? 'rotate-90' : ''}`} />}
            <Icon aria-hidden size={15} className={children ? 'shrink-0 text-[var(--teal)]' : 'ml-[19px] shrink-0'} />
            <span className={children ? 'font-medium' : 'font-mono-ui'}>{name}</span>
          </button>
          {children && open && <ul className="ml-2.5 border-l border-[var(--line)] pl-1">{branch(children)}</ul>}
        </li>
      );
    });
  }
  return <nav aria-label="工程文件" className="scroll-thin w-[37%] max-w-[240px] shrink-0 overflow-auto border-r bg-white px-2 pb-3">
    <h3 className="sticky left-0 top-0 z-10 bg-white px-2 py-3 text-xs font-medium text-[var(--ink-soft)]">项目文件</h3>
    <ul className="w-max min-w-full">{branch(root)}</ul>
  </nav>;
}
