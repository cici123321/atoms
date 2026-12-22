import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Code2, Copy, Monitor, RotateCw, Smartphone, Tablet } from 'lucide-react';
import { Download } from 'lucide-react';
import { FileTree } from './FileTree';
import { highlightSource } from '@/lib/highlight';
import { readProject, downloadSources } from '@/lib/sourceFiles';

import { useRecordBridge } from '@/lib/recordBridge';

interface PreviewPanelProps {
  projectId: number;
  code: string | null;
  isGenerating: boolean;
}

type Tab = 'preview' | 'code';

type DeviceKind = 'desktop' | 'phone' | 'tablet';

interface DevicePreset {
  id: string;
  label: string;
  /** Real CSS pixel size. Zero for the responsive preset. */
  width: number;
  height: number;
  dpr: number;
  kind: DeviceKind;
}

const DEVICES: DevicePreset[] = [
  { id: 'responsive', label: '响应式', width: 0, height: 0, dpr: 0, kind: 'desktop' },
  { id: 'iphone-se', label: 'iPhone SE', width: 375, height: 667, dpr: 2, kind: 'phone' },
  { id: 'iphone-14-pro-max', label: 'iPhone 14 Pro Max', width: 430, height: 932, dpr: 3, kind: 'phone' },
  { id: 'pixel-7', label: 'Pixel 7', width: 412, height: 915, dpr: 2.625, kind: 'phone' },
  { id: 'ipad-mini', label: 'iPad Mini', width: 744, height: 1133, dpr: 2, kind: 'tablet' },
  { id: 'ipad-pro', label: 'iPad Pro', width: 1024, height: 1366, dpr: 2, kind: 'tablet' },
];

const PREFS_KEY = 'atomsdemo.preview_device';
const RULER_HEIGHT = 22;
const MIN_RESPONSIVE_WIDTH = 320;

interface DevicePrefs {
  deviceId: string;
  landscape: boolean;
  responsiveWidth: number;
}

const DEFAULT_PREFS: DevicePrefs = { deviceId: 'responsive', landscape: false, responsiveWidth: 390 };

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

function readPrefs(): DevicePrefs {
  try {
    const raw = window.localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<DevicePrefs>;
    return {
      deviceId: DEVICES.some((device) => device.id === parsed.deviceId) ? String(parsed.deviceId) : 'responsive',
      landscape: Boolean(parsed.landscape),
      responsiveWidth:
        typeof parsed.responsiveWidth === 'number' && Number.isFinite(parsed.responsiveWidth)
          ? clamp(Math.round(parsed.responsiveWidth), MIN_RESPONSIVE_WIDTH, 2400)
          : DEFAULT_PREFS.responsiveWidth,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function DeviceIcon({ kind, className }: { kind: DeviceKind; className?: string }) {
  if (kind === 'phone') return <Smartphone className={className} strokeWidth={1.9} />;
  if (kind === 'tablet') return <Tablet className={className} strokeWidth={1.9} />;
  return <Monitor className={className} strokeWidth={1.9} />;
}

function PixelRuler({ width }: { width: number }) {
  const ticks = useMemo(() => {
    const marks: number[] = [];
    for (let x = 0; x <= width; x += 50) marks.push(x);
    return marks;
  }, [width]);

  return (
    <div
      className="relative select-none"
      style={{ width, height: RULER_HEIGHT, borderBottom: '1px solid var(--line-strong)' }}
      aria-hidden
    >
      {ticks.map((x) => {
        const major = x % 100 === 0;
        return (
          <span
            key={x}
            className="absolute bottom-0"
            style={{
              left: x,
              width: 1,
              height: major ? 9 : 5,
              backgroundColor: major ? 'var(--line-strong)' : 'var(--line)',
            }}
          />
        );
      })}
      {ticks
        .filter((x) => x % 100 === 0 && x > 0 && x < width - 16)
        .map((x) => (
          <span
            key={`label-${x}`}
            className="font-mono-ui absolute top-0 text-[9px] leading-[10px]"
            style={{ left: x + 4, color: 'var(--ink-muted)' }}
          >
            {x}
          </span>
        ))}
    </div>
  );
}

export function PreviewPanel({ projectId, code, isGenerating }: PreviewPanelProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  useRecordBridge(frame, projectId);
  const [tab, setTab] = useState<Tab>('preview');
  const [copied, setCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [prefs, setPrefs] = useState<DevicePrefs>(() => readPrefs());
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [dragging, setDragging] = useState(false);

  const copyTimer = useRef<number | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startWidth: number } | null>(null);

  const preset = DEVICES.find((device) => device.id === prefs.deviceId) ?? DEVICES[0];
  const isResponsive = preset.id === 'responsive';

  useEffect(() => {
    return () => {
      if (copyTimer.current) window.clearTimeout(copyTimer.current);
    };
  }, []);

  // Track the exact area available for the device frame.
  useEffect(() => {
    const node = viewportRef.current;
    if (!node) return;

    const measure = () => {
      const rect = node.getBoundingClientRect();
      setViewport({ width: Math.round(rect.width), height: Math.round(rect.height) });
    };

    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    window.addEventListener('resize', measure);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [code]);

  // Persist the last chosen preset, orientation, and responsive width.
  useEffect(() => {
    if (dragging) return;
    try {
      window.localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // Storage can be blocked; selection still works for this session.
    }
  }, [prefs, dragging]);

  useEffect(() => {
    if (!menuOpen) return;
    const handlePointer = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', handlePointer);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handlePointer);
      document.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  const { realWidth, realHeight, scale, displayWidth, displayHeight } = useMemo(() => {
    const availableWidth = viewport.width || 0;
    const availableHeight = Math.max(0, (viewport.height || 0) - (isResponsive ? RULER_HEIGHT : 0));

    if (isResponsive) {
      const maxWidth = Math.max(MIN_RESPONSIVE_WIDTH, availableWidth || MIN_RESPONSIVE_WIDTH);
      const width = Math.min(Math.max(prefs.responsiveWidth, MIN_RESPONSIVE_WIDTH), maxWidth);
      const height = availableHeight || 600;
      return {
        realWidth: width,
        realHeight: height,
        scale: 1,
        displayWidth: width,
        displayHeight: height,
      };
    }

    const width = prefs.landscape ? preset.height : preset.width;
    const height = prefs.landscape ? preset.width : preset.height;
    const fitWidth = availableWidth > 0 ? availableWidth / width : 1;
    const fitHeight = availableHeight > 0 ? availableHeight / height : 1;
    const nextScale = Math.min(1, fitWidth, fitHeight);

    return {
      realWidth: width,
      realHeight: height,
      scale: nextScale,
      displayWidth: Math.round(width * nextScale),
      displayHeight: Math.round(height * nextScale),
    };
  }, [isResponsive, prefs.landscape, prefs.responsiveWidth, preset.height, preset.width, viewport.height, viewport.width]);

  const { files, html } = useMemo(() => readProject(code), [code]);
  const isReactProject = files.some(file => file.path.endsWith('src/App.jsx'));
  const [path, setPath] = useState('src/App.jsx');
  const [collapsed, setCollapsed] = useState(() => new Set<string>());
  function toggleFolder(folder: string) {
    setCollapsed(previous => {
      const next = new Set(previous);
      if (next.has(folder)) next.delete(folder);
      else next.add(folder);
      return next;
    });
  }
  const current = files.find(file => file.path === path) ?? files.find(file => file.path === 'frontend/src/App.jsx') ?? files[0];
  const handleCopy = async () => {
    if (!current) return;
    try {
      await navigator.clipboard.writeText(current.content);
    } catch {
      const area = document.createElement('textarea');
      area.value = current.content;
      document.body.appendChild(area);
      area.select();
      document.execCommand('copy');
      document.body.removeChild(area);
    }
    setCopied(true);
    if (copyTimer.current) window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1500);
  };

  const selectDevice = (id: string) => {
    setPrefs((prev) => ({ ...prev, deviceId: id }));
    setMenuOpen(false);
  };

  const toggleOrientation = () => {
    if (isResponsive) return;
    setPrefs((prev) => ({ ...prev, landscape: !prev.landscape }));
  };

  const startDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { startX: event.clientX, startWidth: realWidth };
    setDragging(true);
  };

  const onDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const start = dragRef.current;
    if (!start) return;
    // The frame is centered, so growing by 2px moves the right edge by 1px under the cursor.
    const nextWidth = start.startWidth + (event.clientX - start.startX) * 2;
    setPrefs((prev) => ({ ...prev, responsiveWidth: Math.round(nextWidth) }));
  };

  const endDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return;
    dragRef.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const resizeWithKeyboard = useCallback((event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const delta = event.key === 'ArrowLeft' ? -8 : 8;
    setPrefs((prev) => ({ ...prev, responsiveWidth: Math.round(prev.responsiveWidth + delta) }));
  }, []);

  const highlighted = useMemo(() => current && tab === 'code' ? highlightSource(current.path, current.content) : '', [current, tab]);

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label="预览面板">
      <div className="flex items-center justify-between gap-3 border-b px-4" style={{ borderColor: 'var(--line)' }}>
        <div className="flex items-center gap-1" role="tablist" aria-label="预览与代码">
          {(['preview', 'code'] as Tab[]).map((key) => {
            const active = tab === key;
            return (
              <button
                key={key}
                role="tab"
                aria-selected={active}
                onClick={() => setTab(key)}
                className="relative px-3 py-3 text-[13px] font-medium transition-colors"
                style={{ color: active ? 'var(--ink)' : 'var(--ink-muted)' }}
              >
                {key === 'preview' ? '预览' : '代码'}
                <span
                  aria-hidden
                  className="absolute inset-x-2 -bottom-px h-[2px] rounded-full transition-opacity"
                  style={{ backgroundColor: 'var(--teal)', opacity: active ? 1 : 0 }}
                />
              </button>
            );
          })}
        </div>

        {tab === 'code' && (
          <button type="button" disabled={!files.length} onClick={() => downloadSources(files)}
            title={isReactProject ? '下载包含组件目录和依赖清单的 React 工程 ZIP' : '请允许多个文件下载，并将文件保存到同一目录'}
            className="ml-auto inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-[var(--teal)] px-3 py-1.5 text-xs text-white disabled:opacity-50">
            <Download size={14} />{isReactProject ? '下载 ZIP' : '下载源码'}
          </button>
        )}
        {tab === 'code' ? (
          <button
            type="button"
            onClick={handleCopy}
            disabled={!code}
            className="inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
            style={{ borderColor: 'var(--line-strong)', color: 'var(--ink-soft)' }}
            aria-label="复制代码"
          >
            {copied ? <Check className="h-3.5 w-3.5" strokeWidth={2.4} /> : <Copy className="h-3.5 w-3.5" strokeWidth={1.9} />}
            {copied ? '已复制' : '复制'}
          </button>
        ) : null}
      </div>

      {tab === 'preview' ? (
        <div
          className="flex shrink-0 flex-wrap items-center gap-2 border-b px-3 py-2"
          style={{ borderColor: 'var(--line)', backgroundColor: 'var(--surface)' }}
          aria-label="设备工具栏"
        >
          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setMenuOpen((value) => !value)}
              aria-haspopup="listbox"
              aria-expanded={menuOpen}
              aria-label="选择预览设备"
              className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--surface-sunken)]"
              style={{ borderColor: 'var(--line-strong)', color: 'var(--ink-soft)' }}
            >
              <DeviceIcon kind={preset.kind} className="h-3.5 w-3.5" />
              <span className="max-w-[132px] truncate">{preset.label}</span>
              <ChevronDown
                className={`h-3 w-3 transition-transform duration-150 ${menuOpen ? 'rotate-180' : ''}`}
                strokeWidth={2}
              />
            </button>

            {menuOpen ? (
              <div
                role="listbox"
                aria-label="设备预设"
                className="absolute left-0 top-[calc(100%+6px)] z-40 w-[248px] overflow-hidden rounded-xl border bg-white py-1"
                style={{
                  borderColor: 'var(--line)',
                  boxShadow: '0 12px 32px -18px rgba(28,31,29,.3)',
                }}
              >
                {DEVICES.map((device) => {
                  const active = device.id === prefs.deviceId;
                  const meta =
                    device.id === 'responsive'
                      ? '跟随面板宽度'
                      : `${device.width} × ${device.height} · DPR ${device.dpr}`;
                  return (
                    <button
                      key={device.id}
                      type="button"
                      role="option"
                      aria-selected={active}
                      onClick={() => selectDevice(device.id)}
                      className="flex w-full items-center gap-2 px-2.5 py-2 text-left transition-colors hover:bg-[var(--surface-sunken)]"
                    >
                      <DeviceIcon kind={device.kind} className="h-3.5 w-3.5 shrink-0" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium" style={{ color: 'var(--ink)' }}>
                          {device.label}
                        </span>
                        <span className="font-mono-ui block text-[10.5px]" style={{ color: 'var(--ink-muted)' }}>
                          {meta}
                        </span>
                      </span>
                      {active ? <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.4} style={{ color: 'var(--teal)' }} /> : null}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <span
            className="font-mono-ui rounded-md px-2 py-1 text-[11px]"
            style={{ backgroundColor: 'var(--surface-sunken)', color: 'var(--ink-soft)' }}
            aria-live="polite"
          >
            {Math.round(realWidth)} × {Math.round(realHeight)}
          </span>

          {!isResponsive ? (
            <span
              className="font-mono-ui rounded-md border px-1.5 py-1 text-[11px]"
              style={{ borderColor: 'var(--line)', color: scale < 1 ? 'var(--teal-ink)' : 'var(--ink-muted)' }}
              title="为适配面板高度等比缩放，真实 CSS 宽度保持不变"
            >
              {Math.round(scale * 100)}%
            </span>
          ) : (
            <span className="text-[10.5px]" style={{ color: 'var(--ink-muted)' }}>
              拖拽右侧边缘调整宽度
            </span>
          )}

          <button
            type="button"
            onClick={toggleOrientation}
            disabled={isResponsive}
            aria-label={prefs.landscape ? '切换为竖屏' : '切换为横屏'}
            aria-pressed={prefs.landscape}
            className="ml-auto inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors hover:bg-[var(--surface-sunken)] disabled:cursor-not-allowed disabled:opacity-40"
            style={{ borderColor: 'var(--line-strong)', color: 'var(--ink-soft)' }}
            title={isResponsive ? '选择具体设备后可旋转' : prefs.landscape ? '当前横屏' : '当前竖屏'}
          >
            <RotateCw className="h-3.5 w-3.5" strokeWidth={1.9} />
            {prefs.landscape ? '横屏' : '竖屏'}
          </button>
        </div>
      ) : null}

      <div className="relative flex min-h-0 flex-1 flex-col" style={{ backgroundColor: 'var(--surface-sunken)' }}>
        {/* The stage stays mounted across device and tab changes so the app keeps its state. */}
        <div className={`flex min-h-0 flex-1 flex-col px-3 pb-3 ${tab === 'code' ? 'invisible' : ''}`}>
          {isGenerating ? (
            <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex justify-center pt-3">
              <span
                className="inline-flex items-center gap-2 rounded-full border bg-white/95 px-3 py-1.5 text-[11.5px]"
                style={{ borderColor: 'var(--line)', color: 'var(--ink-soft)' }}
              >
                <span className="animate-dot h-[5px] w-[5px] rounded-full" style={{ backgroundColor: 'var(--run)' }} />
                新一轮生成中，先保留上次结果
              </span>
            </div>
          ) : null}

          {code ? (
            <div ref={viewportRef} className="relative min-h-0 flex-1 overflow-hidden">
              <div className="absolute left-1/2 top-0 -translate-x-1/2" style={{ width: displayWidth }}>
                {isResponsive ? <PixelRuler width={displayWidth} /> : null}

                <div
                  className="relative rounded-xl border bg-white"
                  style={{
                    width: displayWidth,
                    height: displayHeight,
                    borderColor: dragging ? 'var(--teal)' : 'var(--line)',
                    boxShadow: dragging ? '0 0 0 3px rgba(14,92,85,0.12)' : undefined,
                  }}
                >
                  <div
                    className="overflow-hidden rounded-xl"
                    style={{
                      width: realWidth,
                      height: realHeight,
                      transform: `scale(${scale})`,
                      transformOrigin: 'top left',
                    }}
                  >
                    <iframe
                      ref={frame}
                      title="应用预览"
                      srcDoc={html}
                      sandbox="allow-scripts allow-forms allow-modals"
                      className="block h-full w-full border-0 bg-white"
                    />
                  </div>

                  {isResponsive ? (
                    <div
                      role="separator"
                      aria-orientation="vertical"
                      aria-label="拖拽调整预览宽度"
                      aria-valuenow={Math.round(realWidth)}
                      aria-valuemin={MIN_RESPONSIVE_WIDTH}
                      aria-valuemax={Math.max(MIN_RESPONSIVE_WIDTH, viewport.width)}
                      tabIndex={0}
                      onPointerDown={startDrag}
                      onPointerMove={onDrag}
                      onPointerUp={endDrag}
                      onPointerCancel={endDrag}
                      onKeyDown={resizeWithKeyboard}
                      className="group absolute top-1/2 flex h-20 w-4 -translate-y-1/2 cursor-ew-resize touch-none items-center justify-center rounded-full"
                      style={{ right: 0 }}
                    >
                      <span
                        className="flex h-10 w-[6px] items-center justify-center rounded-full transition-colors"
                        style={{ backgroundColor: dragging ? 'var(--teal)' : 'var(--line-strong)' }}
                      >
                        <span className="flex flex-col gap-[3px]">
                          <span className="block h-[1px] w-[2px] rounded bg-white/90" />
                          <span className="block h-[1px] w-[2px] rounded bg-white/90" />
                          <span className="block h-[1px] w-[2px] rounded bg-white/90" />
                        </span>
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
              {isGenerating ? (
                <>
                  <span className="animate-dot h-2 w-2 rounded-full" style={{ backgroundColor: 'var(--run)' }} />
                  <p className="text-[13px]" style={{ color: 'var(--ink-soft)' }}>
                    正在生成第一个版本…
                  </p>
                </>
              ) : (
                <>
                  <Code2 className="h-8 w-8" strokeWidth={1.4} style={{ color: 'var(--line-strong)' }} />
                  <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                    等待智能体生成…
                  </p>
                </>
              )}
            </div>
          )}
        </div>

        {tab === 'code' ? (
          <div className="absolute inset-0 flex min-h-0" style={{ backgroundColor: 'var(--surface-sunken)' }}>
            {files.length > 1 && (
              <FileTree files={files} selected={current.path} collapsed={collapsed}
                onToggle={toggleFolder} onSelect={next => { setPath(next); setCopied(false); }} />
            )}
            {code ? (
              <div key={current?.path} className="scroll-thin min-h-0 min-w-0 flex-1 overflow-auto">
                <pre className="font-mono-ui min-w-full p-4 text-[12.5px] leading-[1.7]" aria-readonly>
                  <code
                    className="block whitespace-pre [&_.tok-comment]:text-[#8b9189] [&_.tok-string]:text-[#8a5a2b] [&_.tok-tag]:text-[#0e5c55] [&_.tok-attr]:text-[#5a6b8c] [&_.tok-keyword]:text-[#8c3b6b] [&_.tok-punct]:text-[#8b9189] [&_.tok-doctype]:text-[#8b9189]"
                    style={{ color: 'var(--ink)' }}
                    dangerouslySetInnerHTML={{ __html: highlighted }}
                  />
                </pre>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 px-6 text-center">
                <Code2 className="h-7 w-7" strokeWidth={1.4} style={{ color: 'var(--line-strong)' }} />
                <p className="text-[13px]" style={{ color: 'var(--ink-muted)' }}>
                  还没有代码
                </p>
              </div>
            )}
          </div>
        ) : null}
      </div>
    </section>
  );
}
