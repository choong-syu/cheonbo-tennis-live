import { useEffect, useRef } from 'react';

interface Ball {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  a: number; // 회전 각
  w: number; // 각속도
  sq: number; // 찌그러짐 정도
  sqDir: number; // 찌그러짐 방향 (rad)
  born: number;
  trail: { x: number; y: number }[];
  grabbed: boolean;
  hue: number;
}

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  max: number;
  size: number;
  color: string;
}

interface Props {
  className?: string;
  initial?: number;
  max?: number;
  /** 공이 튕겨 나갈 HTML 요소 선택자 (부모 기준) */
  colliderSelector?: string;
  onHit?: (count: number) => void;
}

const G = 1500; // 중력 px/s²
const FLOOR_E = 0.74;
const WALL_E = 0.82;

const spriteCache = new Map<string, HTMLCanvasElement>();
const shadeCache = new Map<number, HTMLCanvasElement>();

function makeSprite(r: number, dpr: number, hue: number) {
  const k = `${Math.round(r)}-${hue}-${dpr}`;
  const cached = spriteCache.get(k);
  if (cached) return cached;
  const s = Math.ceil(r * 2 * dpr) + 4;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const R = r * dpr;
  g.translate(s / 2, s / 2);
  g.save();
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.clip();
  // 펠트 바탕
  const base = g.createRadialGradient(-R * 0.2, -R * 0.2, R * 0.1, 0, 0, R);
  base.addColorStop(0, `hsl(${hue} 92% 66%)`);
  base.addColorStop(1, `hsl(${hue - 4} 80% 50%)`);
  g.fillStyle = base;
  g.fillRect(-R, -R, R * 2, R * 2);
  // 보풀 질감
  const n = Math.floor(R * R * 0.9);
  for (let i = 0; i < n; i++) {
    const x = (Math.random() * 2 - 1) * R;
    const y = (Math.random() * 2 - 1) * R;
    g.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,220,0.10)' : 'rgba(60,80,0,0.08)';
    g.fillRect(x, y, dpr * (0.6 + Math.random()), dpr * (0.6 + Math.random()));
  }
  // 심(seam): 양쪽 C 곡선
  g.lineCap = 'round';
  const seam = (cx: number, start: number, end: number) => {
    g.beginPath();
    g.arc(cx, 0, R * 0.98, start, end);
    g.strokeStyle = 'rgba(60,70,0,0.25)';
    g.lineWidth = R * 0.15;
    g.stroke();
    g.strokeStyle = 'rgba(255,255,248,0.96)';
    g.lineWidth = R * 0.085;
    g.stroke();
  };
  seam(-R * 1.32, -Math.PI / 2.6, Math.PI / 2.6);
  seam(R * 1.32, Math.PI - Math.PI / 2.6, Math.PI + Math.PI / 2.6);
  g.restore();
  spriteCache.set(k, c);
  return c;
}

function makeShade(r: number, dpr: number) {
  const k = Math.round(r * 10) * 10 + dpr;
  const cached = shadeCache.get(k);
  if (cached) return cached;
  const s = Math.ceil(r * 2 * dpr) + 4;
  const c = document.createElement('canvas');
  c.width = c.height = s;
  const g = c.getContext('2d')!;
  const R = r * dpr;
  g.translate(s / 2, s / 2);
  // 하이라이트
  const hl = g.createRadialGradient(-R * 0.38, -R * 0.42, 0, -R * 0.38, -R * 0.42, R * 0.9);
  hl.addColorStop(0, 'rgba(255,255,255,0.55)');
  hl.addColorStop(0.35, 'rgba(255,255,255,0.12)');
  hl.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = hl;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  // 가장자리 음영
  const rim = g.createRadialGradient(0, 0, R * 0.55, R * 0.15, R * 0.2, R * 1.05);
  rim.addColorStop(0, 'rgba(0,0,0,0)');
  rim.addColorStop(1, 'rgba(20,40,0,0.45)');
  g.fillStyle = rim;
  g.beginPath();
  g.arc(0, 0, R, 0, Math.PI * 2);
  g.fill();
  shadeCache.set(k, c);
  return c;
}


export default function TennisCanvas({ className, initial = 7, max = 16, colliderSelector, onHit }: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const hitRef = useRef(onHit);
  hitRef.current = onHit;

  useEffect(() => {
    const canvas = ref.current!;
    const ctx = canvas.getContext('2d')!;
    const parent = canvas.parentElement!;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);
    let W = 0;
    let H = 0;
    const balls: Ball[] = [];
    const parts: Particle[] = [];
    let hits = 0;
    let raf = 0;
    let last = performance.now();
    let idle = 0;
    let visible = true;

    const pointer = {
      x: -999,
      y: -999,
      vx: 0,
      vy: 0,
      down: false,
      lastT: 0,
      grabbed: null as Ball | null,
      offX: 0,
      offY: 0,
      moved: 0,
    };

    const resize = () => {
      const r = parent.getBoundingClientRect();
      W = r.width;
      H = r.height;
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      canvas.style.width = W + 'px';
      canvas.style.height = H + 'px';
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(parent);

    const sizeFor = () => {
      const base = Math.min(W, 900);
      return base * (0.028 + Math.random() * 0.03) + 14;
    };

    const spawn = (x: number, y: number, vx = 0, vy = 0, r = sizeFor()) => {
      if (balls.length >= max) {
        const old = balls.findIndex((b) => !b.grabbed);
        if (old >= 0) balls.splice(old, 1);
      }
      balls.push({
        x,
        y,
        vx,
        vy,
        r,
        a: Math.random() * Math.PI * 2,
        w: (Math.random() - 0.5) * 8,
        sq: 0,
        sqDir: 0,
        born: performance.now(),
        trail: [],
        grabbed: false,
        hue: 66 + Math.round(Math.random() * 6),
      });
    };

    for (let i = 0; i < (reduce ? 3 : initial); i++) {
      setTimeout(() => {
        spawn(W * (0.1 + Math.random() * 0.8), -60 - Math.random() * 200, (Math.random() - 0.5) * 300, Math.random() * 200);
      }, i * 180);
    }

    const burst = (x: number, y: number, power: number, color = 'rgba(240,255,200,') => {
      const n = Math.min(18, Math.floor(power / 120));
      for (let i = 0; i < n; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9;
        const sp = 60 + Math.random() * power * 0.18;
        parts.push({
          x,
          y,
          vx: Math.cos(ang) * sp,
          vy: Math.sin(ang) * sp,
          life: 0,
          max: 0.4 + Math.random() * 0.5,
          size: 1 + Math.random() * 2.4,
          color,
        });
      }
    };

    const colliders = (): DOMRect[] => {
      if (!colliderSelector) return [];
      const pr = canvas.getBoundingClientRect();
      return Array.from(parent.querySelectorAll(colliderSelector)).map((el) => {
        const r = (el as HTMLElement).getBoundingClientRect();
        return new DOMRect(r.left - pr.left, r.top - pr.top, r.width, r.height);
      });
    };
    let rects: DOMRect[] = [];
    let rectTimer = 0;

    const step = (dt: number) => {
      const floor = H - 8;
      for (const b of balls) {
        if (b.grabbed) {
          const tx = pointer.x - pointer.offX;
          const ty = pointer.y - pointer.offY;
          b.vx = (tx - b.x) / Math.max(dt, 1 / 120);
          b.vy = (ty - b.y) / Math.max(dt, 1 / 120);
          b.x = tx;
          b.y = ty;
          b.w += (b.vx / b.r) * 0.02;
        } else {
          b.vy += G * dt;
          b.vx *= 1 - 0.12 * dt;
          b.x += b.vx * dt;
          b.y += b.vy * dt;
        }
        b.a += b.w * dt;
        b.w *= 1 - 0.4 * dt;
        b.sq *= Math.pow(0.0008, dt);

        // 바닥
        if (b.y + b.r > floor) {
          b.y = floor - b.r;
          if (b.vy > 0) {
            const impact = b.vy;
            if (impact > 260) {
              b.sq = Math.min(0.32, impact / 4200);
              b.sqDir = Math.PI / 2;
              if (impact > 900) burst(b.x, floor, impact);
            }
            b.vy = -b.vy * FLOOR_E;
            if (Math.abs(b.vy) < 60) b.vy = 0;
            // 바닥 마찰 → 회전
            b.w = b.vx / b.r;
            b.vx *= 0.985;
          }
        }
        // 벽
        if (b.x - b.r < 0) {
          b.x = b.r;
          if (b.vx < 0) {
            if (-b.vx > 400) {
              b.sq = Math.min(0.25, -b.vx / 5000);
              b.sqDir = 0;
            }
            b.vx = -b.vx * WALL_E;
          }
        } else if (b.x + b.r > W) {
          b.x = W - b.r;
          if (b.vx > 0) {
            if (b.vx > 400) {
              b.sq = Math.min(0.25, b.vx / 5000);
              b.sqDir = 0;
            }
            b.vx = -b.vx * WALL_E;
          }
        }
        // HTML 장애물 (헤드라인 카드)
        for (const R of rects) {
          const cx = Math.max(R.left, Math.min(b.x, R.right));
          const cy = Math.max(R.top, Math.min(b.y, R.bottom));
          const dx = b.x - cx;
          const dy = b.y - cy;
          const d2 = dx * dx + dy * dy;
          if (d2 < b.r * b.r && d2 > 0.0001) {
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            b.x = cx + nx * b.r;
            b.y = cy + ny * b.r;
            const vn = b.vx * nx + b.vy * ny;
            if (vn < 0) {
              b.vx -= 1.8 * vn * nx;
              b.vy -= 1.8 * vn * ny;
              if (-vn > 300) {
                b.sq = Math.min(0.28, -vn / 4500);
                b.sqDir = Math.atan2(ny, nx);
              }
            }
          }
        }
        // 트레일
        b.trail.push({ x: b.x, y: b.y });
        if (b.trail.length > 10) b.trail.shift();
      }

      // 공끼리 충돌
      for (let i = 0; i < balls.length; i++)
        for (let j = i + 1; j < balls.length; j++) {
          const p = balls[i];
          const q = balls[j];
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          const rr = p.r + q.r;
          const d2 = dx * dx + dy * dy;
          if (d2 < rr * rr && d2 > 0.0001) {
            const d = Math.sqrt(d2);
            const nx = dx / d;
            const ny = dy / d;
            const overlap = rr - d;
            const mp = p.grabbed ? 0 : p.r * p.r;
            const mq = q.grabbed ? 0 : q.r * q.r;
            const tot = mp + mq || 1;
            p.x -= nx * overlap * (mp / tot);
            p.y -= ny * overlap * (mp / tot);
            q.x += nx * overlap * (mq / tot);
            q.y += ny * overlap * (mq / tot);
            const rv = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
            if (rv < 0) {
              const e = 0.88;
              const im = (mp ? 1 / mp : 0) + (mq ? 1 / mq : 0) || 1;
              const jimp = (-(1 + e) * rv) / im;
              if (mp) {
                p.vx -= (jimp / mp) * nx;
                p.vy -= (jimp / mp) * ny;
              }
              if (mq) {
                q.vx += (jimp / mq) * nx;
                q.vy += (jimp / mq) * ny;
              }
              const tang = (q.vx - p.vx) * -ny + (q.vy - p.vy) * nx;
              p.w += tang / p.r * 0.3;
              q.w -= tang / q.r * 0.3;
              if (-rv > 500) {
                p.sq = Math.min(0.2, -rv / 6000);
                p.sqDir = Math.atan2(ny, nx);
                q.sq = p.sq;
                q.sqDir = p.sqDir;
              }
            }
          }
        }

      // 라켓 스윙: 빠르게 움직이는 포인터가 공을 친다
      const pv = Math.hypot(pointer.vx, pointer.vy);
      if (!pointer.grabbed && pv > 350) {
        for (const b of balls) {
          const dx = b.x - pointer.x;
          const dy = b.y - pointer.y;
          const d = Math.hypot(dx, dy);
          if (d < b.r + 26 && performance.now() - (b as Ball & { hitAt?: number }).born > 120) {
            const tag = b as Ball & { hitAt?: number };
            if (tag.hitAt && performance.now() - tag.hitAt < 180) continue;
            tag.hitAt = performance.now();
            const power = Math.min(2600, pv * 1.4);
            const nx = dx / (d || 1);
            const ny = dy / (d || 1);
            b.vx = pointer.vx / pv * power * 0.75 + nx * power * 0.35;
            b.vy = pointer.vy / pv * power * 0.75 + ny * power * 0.35 - 200;
            b.w += (pointer.vx * -ny + pointer.vy * nx) / b.r * 0.05;
            b.sq = 0.3;
            b.sqDir = Math.atan2(ny, nx);
            burst(b.x, b.y, power, 'rgba(212,242,58,');
            hits++;
            hitRef.current?.(hits);
          }
        }
      }

      // 파티클
      for (let i = parts.length - 1; i >= 0; i--) {
        const p = parts[i];
        p.life += dt;
        p.vy += 900 * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.life > p.max) parts.splice(i, 1);
      }
    };

    const draw = () => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      const floor = H - 8;
      const now = performance.now();

      // 그림자
      for (const b of balls) {
        const h = Math.max(0, floor - (b.y + b.r));
        const s = Math.max(0.25, 1 - h / 520);
        ctx.fillStyle = `rgba(0,0,0,${0.32 * s})`;
        ctx.beginPath();
        ctx.ellipse(b.x + h * 0.04, floor + 2, b.r * 1.05 * s, b.r * 0.22 * s, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 모션 트레일 (혜성 꼬리)
      for (const b of balls) {
        const sp = Math.hypot(b.vx, b.vy);
        if (sp < 500 || b.trail.length < 3) continue;
        const t0 = b.trail[0];
        const grad = ctx.createLinearGradient(t0.x, t0.y, b.x, b.y);
        grad.addColorStop(0, 'rgba(212,242,58,0)');
        grad.addColorStop(1, `rgba(212,242,58,${Math.min(0.45, sp / 5000)})`);
        ctx.strokeStyle = grad;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = b.r * 1.5;
        ctx.beginPath();
        ctx.moveTo(t0.x, t0.y);
        for (const p of b.trail) ctx.lineTo(p.x, p.y);
        ctx.stroke();
      }

      // 공
      for (const b of balls) {
        const age = (now - b.born) / 1000;
        const pop = age < 0.35 ? easeOutBack(age / 0.35) : 1;
        const sprite = makeSprite(Math.round(b.r), dpr, b.hue);
        const shade = makeShade(Math.round(b.r), dpr);
        const size = sprite.width / dpr;
        const sizeS = shade.width / dpr;
        ctx.save();
        ctx.translate(b.x, b.y);
        // 찌그러짐: 충돌 방향으로 압축
        if (b.sq > 0.005) {
          ctx.rotate(b.sqDir);
          ctx.scale(1 - b.sq, 1 + b.sq * 0.8);
          ctx.rotate(-b.sqDir);
        }
        ctx.scale(pop, pop);
        ctx.save();
        ctx.rotate(b.a);
        ctx.drawImage(sprite, -size / 2, -size / 2, size, size);
        ctx.restore();
        ctx.drawImage(shade, -sizeS / 2, -sizeS / 2, sizeS, sizeS);
        if (b.grabbed) {
          ctx.strokeStyle = 'rgba(255,255,255,0.7)';
          ctx.lineWidth = 2;
          ctx.setLineDash([4, 5]);
          ctx.beginPath();
          ctx.arc(0, 0, b.r + 7, now / 300, now / 300 + Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        ctx.restore();
      }

      // 파티클
      for (const p of parts) {
        const a = 1 - p.life / p.max;
        ctx.fillStyle = p.color + (a * 0.9).toFixed(3) + ')';
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
    };

    const loop = (t: number) => {
      raf = requestAnimationFrame(loop);
      if (!visible) {
        last = t;
        return;
      }
      let dt = (t - last) / 1000;
      last = t;
      if (dt > 0.05) dt = 0.05;
      rectTimer -= dt;
      if (rectTimer <= 0) {
        rects = colliders();
        rectTimer = 0.5;
      }
      // 서브스텝으로 안정성 확보
      const sub = 3;
      for (let i = 0; i < sub; i++) step(dt / sub);
      pointer.vx *= 0.8;
      pointer.vy *= 0.8;
      // 정지 상태가 오래되면 자동 서브
      const moving = balls.some((b) => Math.abs(b.vx) + Math.abs(b.vy) > 40);
      idle = moving ? 0 : idle + dt;
      if (!reduce && idle > 3.5 && balls.length) {
        idle = 0;
        const b = balls[Math.floor(Math.random() * balls.length)];
        const dir = b.x < W / 2 ? 1 : -1;
        b.vx = dir * (500 + Math.random() * 600);
        b.vy = -(900 + Math.random() * 500);
        b.w = dir * 14;
        b.sq = 0.25;
        b.sqDir = Math.PI / 2;
        burst(b.x, b.y + b.r, 1200);
      }
      draw();
    };
    raf = requestAnimationFrame(loop);

    const io = new IntersectionObserver(([e]) => (visible = e.isIntersecting));
    io.observe(canvas);

    // 포인터
    const pos = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const hitBall = (x: number, y: number) => {
      for (let i = balls.length - 1; i >= 0; i--) {
        const b = balls[i];
        if (Math.hypot(b.x - x, b.y - y) < b.r + 10) return b;
      }
      return null;
    };
    const onMove = (e: PointerEvent) => {
      const p = pos(e);
      const now = performance.now();
      const dt = Math.max(1, now - pointer.lastT) / 1000;
      if (pointer.x > -900) {
        pointer.vx = pointer.vx * 0.3 + ((p.x - pointer.x) / dt) * 0.7;
        pointer.vy = pointer.vy * 0.3 + ((p.y - pointer.y) / dt) * 0.7;
      }
      pointer.moved += Math.hypot(p.x - pointer.x, p.y - pointer.y);
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.lastT = now;
      canvas.style.cursor = pointer.grabbed ? 'grabbing' : hitBall(p.x, p.y) ? 'grab' : 'crosshair';
    };
    const onDown = (e: PointerEvent) => {
      const p = pos(e);
      pointer.x = p.x;
      pointer.y = p.y;
      pointer.vx = pointer.vy = 0;
      pointer.lastT = performance.now();
      pointer.down = true;
      pointer.moved = 0;
      const b = hitBall(p.x, p.y);
      if (b) {
        b.grabbed = true;
        pointer.grabbed = b;
        pointer.offX = p.x - b.x;
        pointer.offY = p.y - b.y;
        canvas.setPointerCapture(e.pointerId);
        e.preventDefault();
      }
    };
    const onUp = (e: PointerEvent) => {
      const p = pos(e);
      if (pointer.grabbed) {
        const b = pointer.grabbed;
        b.grabbed = false;
        // 던지기
        b.vx = Math.max(-3200, Math.min(3200, pointer.vx));
        b.vy = Math.max(-3200, Math.min(3200, pointer.vy));
        b.w = b.vx / b.r * 0.6;
        pointer.grabbed = null;
      } else if (pointer.down && pointer.moved < 8) {
        spawn(p.x, p.y, (Math.random() - 0.5) * 200, -300);
      }
      pointer.down = false;
      if (e.pointerType !== 'mouse') {
        pointer.x = pointer.y = -999;
      }
    };
    const onLeave = () => {
      if (!pointer.grabbed) pointer.x = pointer.y = -999;
    };
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    canvas.addEventListener('pointerleave', onLeave);

    // 외부에서 서브 이벤트
    const onServe = () => {
      const dir = Math.random() < 0.5 ? 1 : -1;
      spawn(dir > 0 ? 30 : W - 30, H * 0.35, dir * (1300 + Math.random() * 700), -700);
    };
    window.addEventListener('tennis:serve', onServe);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onUp);
      canvas.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('tennis:serve', onServe);
    };
  }, [initial, max, colliderSelector]);

  return <canvas ref={ref} className={className} style={{ touchAction: 'pan-y' }} />;
}

function easeOutBack(x: number) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}
