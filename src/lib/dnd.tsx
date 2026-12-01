import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * 마우스·터치 공용 드래그 앤 드롭
 * - 마우스: 6px 이상 움직이면 드래그 시작 (짧은 클릭은 그대로 클릭)
 * - 터치: 길게 눌러(약 0.25초) 드래그 시작, 그 전에 움직이면 평소처럼 스크롤
 */
export interface DragItem {
  type: string;
  id: string;
  [k: string]: unknown;
}

interface DropSpec {
  accept: (item: DragItem) => boolean;
  onDrop: (item: DragItem) => void;
}

interface Ctx {
  item: DragItem | null;
  over: string | null;
  start: (e: React.PointerEvent, item: DragItem, label: ReactNode) => void;
  register: (key: string, spec: DropSpec) => () => void;
}

const DndCtx = createContext<Ctx | null>(null);

export function DndProvider({ children }: { children: ReactNode }) {
  const [item, setItem] = useState<DragItem | null>(null);
  const [label, setLabel] = useState<ReactNode>(null);
  const [over, setOver] = useState<string | null>(null);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const drops = useRef(new Map<string, DropSpec>());
  const active = useRef<DragItem | null>(null);
  const overRef = useRef<string | null>(null);

  const register = useCallback((key: string, spec: DropSpec) => {
    drops.current.set(key, spec);
    return () => {
      if (drops.current.get(key) === spec) drops.current.delete(key);
    };
  }, []);

  const hitTest = (x: number, y: number) => {
    const el = document.elementFromPoint(x, y)?.closest('[data-drop]') as HTMLElement | null;
    const key = el?.dataset.drop ?? null;
    const spec = key ? drops.current.get(key) : null;
    const ok = key && spec && active.current && spec.accept(active.current) ? key : null;
    overRef.current = ok;
    setOver(ok);
  };

  const finish = (drop: boolean) => {
    const it = active.current;
    const key = overRef.current;
    active.current = null;
    overRef.current = null;
    setItem(null);
    setOver(null);
    document.body.classList.remove('dnd-active');
    if (drop && it && key) {
      const spec = drops.current.get(key);
      if (spec && spec.accept(it)) spec.onDrop(it);
    }
    // 드래그 직후 발생하는 클릭 무시
    const stop = (ev: Event) => {
      ev.stopPropagation();
      ev.preventDefault();
    };
    window.addEventListener('click', stop, { capture: true, once: true });
    setTimeout(() => window.removeEventListener('click', stop, { capture: true }), 50);
  };

  const begin = (it: DragItem, lbl: ReactNode, x: number, y: number) => {
    active.current = it;
    setItem(it);
    setLabel(lbl);
    setPos({ x, y });
    document.body.classList.add('dnd-active');
    navigator.vibrate?.(25);
    hitTest(x, y);
  };

  const start = useCallback((e: React.PointerEvent, it: DragItem, lbl: ReactNode) => {
    if (e.button !== 0) return;
    const sx = e.clientX;
    const sy = e.clientY;

    if (e.pointerType === 'mouse') {
      let started = false;
      const move = (ev: PointerEvent) => {
        if (!started && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 6) {
          started = true;
          begin(it, lbl, ev.clientX, ev.clientY);
        }
        if (started) {
          setPos({ x: ev.clientX, y: ev.clientY });
          hitTest(ev.clientX, ev.clientY);
        }
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        if (started) finish(true);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      return;
    }

    // 터치: 길게 누르기
    let started = false;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (!cancelled) {
        started = true;
        begin(it, lbl, sx, sy);
      }
    }, 250);
    const tmove = (ev: TouchEvent) => {
      const t = ev.touches[0];
      if (!t) return;
      if (!started) {
        if (Math.hypot(t.clientX - sx, t.clientY - sy) > 10) {
          cancelled = true;
          clearTimeout(timer);
          cleanup();
        }
        return;
      }
      ev.preventDefault();
      setPos({ x: t.clientX, y: t.clientY });
      hitTest(t.clientX, t.clientY);
    };
    const tend = () => {
      clearTimeout(timer);
      cleanup();
      if (started) finish(true);
    };
    const cleanup = () => {
      window.removeEventListener('touchmove', tmove);
      window.removeEventListener('touchend', tend);
      window.removeEventListener('touchcancel', tend);
    };
    window.addEventListener('touchmove', tmove, { passive: false });
    window.addEventListener('touchend', tend);
    window.addEventListener('touchcancel', tend);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <DndCtx.Provider value={{ item, over, start, register }}>
      {children}
      {item &&
        createPortal(
          <div className="dnd-ghost" style={{ left: pos.x, top: pos.y }}>
            {label}
          </div>,
          document.body,
        )}
    </DndCtx.Provider>
  );
}

function useDnd() {
  const c = useContext(DndCtx);
  if (!c) throw new Error('DndProvider missing');
  return c;
}

/** 끌 수 있는 요소로 감싸기 */
export function Draggable({ item, enabled = true, children, label, className }: { item: DragItem; enabled?: boolean; children: ReactNode; label?: ReactNode; className?: string }) {
  const { start, item: cur } = useDnd();
  if (!enabled) return <>{children}</>;
  const dragging = cur?.type === item.type && cur.id === item.id;
  return (
    <span
      className={'dnd-item' + (dragging ? ' dragging' : '') + (className ? ' ' + className : '')}
      onPointerDown={(e) => start(e, item, label ?? children)}
      onContextMenu={(e) => e.preventDefault()}
    >
      {children}
    </span>
  );
}

/** 놓을 수 있는 영역 */
export function useDrop(key: string, accept: (item: DragItem) => boolean, onDrop: (item: DragItem) => void) {
  const { register, over, item } = useDnd();
  const spec = useRef<DropSpec>({ accept, onDrop });
  spec.current.accept = accept;
  spec.current.onDrop = onDrop;
  useEffect(() => register(key, { accept: (i) => spec.current.accept(i), onDrop: (i) => spec.current.onDrop(i) }), [key, register]);
  const canAccept = !!item && accept(item);
  return {
    props: { 'data-drop': key } as Record<string, string>,
    isOver: over === key,
    canAccept,
    cls: (canAccept ? ' drop-ok' : '') + (over === key ? ' drop-over' : ''),
  };
}

/** 영역 컴포넌트 버전 */
export function DropZone({
  id,
  accept,
  onDrop,
  className = '',
  children,
  as = 'div',
}: {
  id: string;
  accept: (item: DragItem) => boolean;
  onDrop: (item: DragItem) => void;
  className?: string;
  children: ReactNode;
  as?: 'div' | 'span';
}) {
  const d = useDrop(id, accept, onDrop);
  const Tag = as;
  return (
    <Tag {...d.props} className={className + d.cls}>
      {children}
    </Tag>
  );
}

export function useDragging() {
  return useDnd().item;
}
