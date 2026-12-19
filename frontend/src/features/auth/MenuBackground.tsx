import React, { useEffect, useRef, useState } from 'react';
import './MainMenuScreen.css';

interface MenuNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
  accent: boolean;
}

export const MenuBackground: React.FC<{ subtitle?: string }> = ({
  subtitle = 'Vértice Sistemas · Red Corporativa',
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [clock, setClock] = useState<string>(() => new Date().toTimeString().split(' ')[0] ?? '00:00:00');

  useEffect(() => {
    const id = setInterval(() => {
      setClock(new Date().toTimeString().split(' ')[0] ?? '00:00:00');
    }, 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let nodes: MenuNode[] = [];
    let rafId = 0;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
      const count = Math.min(Math.floor((canvas.width * canvas.height) / 28000), 42);
      nodes = Array.from({ length: count }, () => ({
        x: Math.random() * canvas.width,
        y: Math.random() * canvas.height,
        vx: (Math.random() - 0.5) * 0.35,
        vy: (Math.random() - 0.5) * 0.35,
        accent: Math.random() > 0.78,
      }));
    };

    const draw = () => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(255,255,255,0.025)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= w; x += 48) {
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
      }
      for (let y = 0; y <= h; y += 48) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
      }
      ctx.stroke();

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i]!;
        a.x += a.vx;
        a.y += a.vy;
        if (a.x < 0 || a.x > w) a.vx *= -1;
        if (a.y < 0 || a.y > h) a.vy *= -1;

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j]!;
          const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < 140) {
            const alpha = (1 - d / 140) * 0.14;
            ctx.strokeStyle =
              a.accent || b.accent
                ? `rgba(255,42,77,${alpha})`
                : `rgba(243,139,168,${alpha * 0.6})`;
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.stroke();
          }
        }

        ctx.fillStyle = a.accent ? 'rgba(255,42,77,0.55)' : 'rgba(180,190,185,0.3)';
        ctx.beginPath();
        ctx.arc(a.x, a.y, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }

      rafId = requestAnimationFrame(draw);
    };

    resize();
    draw();
    window.addEventListener('resize', resize);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} className="mm-canvas" />
      <div className="mm-scanlines" />
      <header className="mm-topbar mm-mono">
        <div className="mm-topbar-left">
          <span className="mm-dot" />
          <span className="mm-topbar-sys">SYS_ADMIN::OS</span>
          <span className="mm-topbar-sep">|</span>
          <span>{subtitle}</span>
        </div>
        <span className="mm-clock">{clock}</span>
      </header>
    </>
  );
};
