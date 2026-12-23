import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import {
  MODULATIONS,
  type ModulationId,
  detectNearestSymbol,
} from '../lib/modulations';
import type { ScatterSample } from '../lib/simulation';

interface ConstellationCanvasProps {
  modId: ModulationId;
  scatter: ScatterSample | null;
  showNoisy: boolean;
  showDecisionRegions: boolean;
  showLabels: boolean;
  compact?: boolean;
  title?: string;
}

const REGION_PALETTE = [
  'rgba(29, 78, 216, 0.045)',
  'rgba(8, 145, 178, 0.055)',
  'rgba(4, 120, 87, 0.045)',
  'rgba(180, 83, 9, 0.045)',
  'rgba(109, 40, 217, 0.045)',
  'rgba(51, 65, 85, 0.045)',
];

export const ConstellationCanvas: React.FC<ConstellationCanvasProps> = ({
  modId,
  scatter,
  showNoisy,
  showDecisionRegions,
  showLabels,
  compact = false,
  title,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [hoverInfo, setHoverInfo] = useState<{
    i: number;
    q: number;
    nearestLabel: string;
  } | null>(null);

  const mod = MODULATIONS[modId];

  // Expand plot bound slightly if noisy points spread far at low Eb/N0
  const bound = useMemo(() => {
    if (!showNoisy || !scatter || scatter.count === 0) return mod.plotBound;
    return mod.realOnly ? 2.15 : Math.max(mod.plotBound, 1.95);
  }, [mod, showNoisy, scatter]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const width = Math.max(260, Math.floor(container.clientWidth));
    const height = compact ? Math.min(340, width) : Math.min(430, Math.max(320, width));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    canvas.width = width * dpr;
    canvas.height = height * dpr;
    canvas.style.width = `${width}px`;
    canvas.style.height = `${height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Clean clinical lab backdrop
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);

    const padL = 44;
    const padR = 20;
    const padT = 20;
    const padB = 38;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const size = Math.min(plotW, plotH);
    const ox = padL + (plotW - size) / 2;
    const oy = padT + (plotH - size) / 2;

    const toX = (valI: number) => ox + ((valI + bound) / (2 * bound)) * size;
    const toY = (valQ: number) => oy + ((bound - valQ) / (2 * bound)) * size;

    // 1. Decision regions shading & boundaries
    if (showDecisionRegions) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, size, size);
      ctx.clip();

      if (mod.id === 'BPSK') {
        ctx.fillStyle = REGION_PALETTE[0];
        ctx.fillRect(ox, oy, size / 2, size);
        ctx.fillStyle = REGION_PALETTE[1];
        ctx.fillRect(ox + size / 2, oy, size / 2, size);
        ctx.strokeStyle = '#94a3b8';
        ctx.setLineDash([5, 4]);
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(toX(0), oy);
        ctx.lineTo(toX(0), oy + size);
        ctx.stroke();
      } else if (mod.id === '4-PAM' && mod.pamLevels) {
        const edges = [-bound];
        for (let i = 0; i < mod.pamLevels.length - 1; i++) {
          edges.push(0.5 * (mod.pamLevels[i] + mod.pamLevels[i + 1]));
        }
        edges.push(bound);
        for (let i = 0; i < edges.length - 1; i++) {
          const x0 = toX(edges[i]);
          const x1 = toX(edges[i + 1]);
          ctx.fillStyle = REGION_PALETTE[i % 2];
          ctx.fillRect(x0, oy, x1 - x0, size);
          if (i > 0) {
            ctx.strokeStyle = '#94a3b8';
            ctx.setLineDash([5, 4]);
            ctx.lineWidth = 1.2;
            ctx.beginPath();
            ctx.moveTo(x0, oy);
            ctx.lineTo(x0, oy + size);
            ctx.stroke();
          }
        }
      } else if (mod.family === 'QAM' && mod.qamAxisLevels) {
        const lvls = mod.qamAxisLevels;
        const edges = [-bound];
        for (let i = 0; i < lvls.length - 1; i++) {
          edges.push(0.5 * (lvls[i] + lvls[i + 1]));
        }
        edges.push(bound);

        // Checkerboard subtle decision cells
        for (let r = 0; r < edges.length - 1; r++) {
          for (let c = 0; c < edges.length - 1; c++) {
            const x0 = toX(edges[r]);
            const x1 = toX(edges[r + 1]);
            const y0 = toY(edges[c + 1]);
            const y1 = toY(edges[c]);
            ctx.fillStyle =
              (r + c) % 2 === 0
                ? 'rgba(29, 78, 216, 0.032)'
                : 'rgba(148, 163, 184, 0.045)';
            ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
          }
        }

        ctx.strokeStyle = '#cbd5e1';
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1;
        for (let i = 1; i < edges.length - 1; i++) {
          const bx = toX(edges[i]);
          const by = toY(edges[i]);
          ctx.beginPath();
          ctx.moveTo(bx, oy);
          ctx.lineTo(bx, oy + size);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(ox, by);
          ctx.lineTo(ox + size, by);
          ctx.stroke();
        }
      } else if (mod.family === 'PSK') {
        const cx = toX(0);
        const cy = toY(0);
        const maxR = size * 1.1;
        const angles = mod.points
          .map((p) => Math.atan2(p.q, p.i))
          .sort((a, b) => a - b);
        for (let i = 0; i < angles.length; i++) {
          const a1 = angles[i];
          const a2 = i + 1 < angles.length ? angles[i + 1] : angles[0] + 2 * Math.PI;
          const prevA = i === 0 ? angles[angles.length - 1] - 2 * Math.PI : angles[i - 1];
          const startBound = 0.5 * (prevA + a1);
          const endBound = 0.5 * (a1 + a2);

          ctx.fillStyle = REGION_PALETTE[i % 2];
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          // Canvas Y axis is inverted relative to math Q axis
          ctx.arc(cx, cy, maxR, -endBound, -startBound, false);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = '#94a3b8';
          ctx.setLineDash([4, 4]);
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(cx, cy);
          ctx.lineTo(cx + maxR * Math.cos(endBound), cy - maxR * Math.sin(endBound));
          ctx.stroke();
        }
      }

      ctx.restore();
    }

    // 2. Unit energy circle (Es = 1) for PSK constellations
    if (mod.family === 'PSK' && mod.M >= 4) {
      ctx.save();
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1;
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.arc(toX(0), toY(0), (1 / (2 * bound)) * size, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 3. Coordinate grid & axes
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 1;
    ctx.setLineDash([]);
    const tickStep = 0.5;
    for (let v = -Math.floor(bound * 2) / 2; v <= bound; v += tickStep) {
      const px = toX(v);
      const py = toY(v);
      if (px >= ox - 1 && px <= ox + size + 1) {
        ctx.beginPath();
        ctx.moveTo(px, oy);
        ctx.lineTo(px, oy + size);
        ctx.stroke();
      }
      if (py >= oy - 1 && py <= oy + size + 1) {
        ctx.beginPath();
        ctx.moveTo(ox, py);
        ctx.lineTo(ox + size, py);
        ctx.stroke();
      }
    }

    // Principal I and Q axes
    ctx.strokeStyle = '#64748b';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(ox, toY(0));
    ctx.lineTo(ox + size, toY(0));
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(toX(0), oy);
    ctx.lineTo(toX(0), oy + size);
    ctx.stroke();

    // Outer frame
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    ctx.strokeRect(ox, oy, size, size);

    // Axis ticks and labels
    ctx.fillStyle = '#475569';
    ctx.font = '10px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let v = -1.5; v <= 1.5; v += 0.5) {
      if (Math.abs(v) > bound) continue;
      if (Math.abs(v * 2 - Math.round(v * 2)) > 0.01) continue;
      if (v % 1 !== 0 && bound > 1.8) continue;
      ctx.fillText(v.toFixed(1), toX(v), oy + size + 6);
    }
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    for (let v = -1.5; v <= 1.5; v += 0.5) {
      if (Math.abs(v) > bound) continue;
      if (v % 1 !== 0 && bound > 1.8) continue;
      ctx.fillText(v.toFixed(1), ox - 6, toY(v));
    }

    ctx.fillStyle = '#334155';
    ctx.font = '500 11px "IBM Plex Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('In-phase (I)', ox + size / 2, height - 4);

    ctx.save();
    ctx.translate(14, oy + size / 2);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(
      mod.realOnly ? 'Quadrature (Q = 0, real-only)' : 'Quadrature (Q)',
      0,
      -4
    );
    ctx.restore();

    // 4. Noisy received scatter points (draw correct first, errors on top)
    if (showNoisy && scatter && scatter.count > 0) {
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, size, size);
      ctx.clip();

      const ptRadius = scatter.count > 2500 ? 1.8 : 2.2;
      // For 4-PAM, add subtle vertical jitter ONLY if user wants separation? No! Keep exact Q = 0 line as required.
      ctx.fillStyle = 'rgba(29, 78, 216, 0.32)';
      for (let idx = 0; idx < scatter.count; idx++) {
        if (scatter.isError[idx] !== 0) continue;
        const px = toX(scatter.rxI[idx]);
        const py = toY(scatter.rxQ[idx]);
        ctx.fillRect(px - ptRadius * 0.5, py - ptRadius * 0.5, ptRadius, ptRadius);
      }

      // Draw symbol errors vividly on top
      ctx.fillStyle = 'rgba(220, 38, 38, 0.85)';
      const errR = mod.realOnly ? 3.2 : 2.6;
      for (let idx = 0; idx < scatter.count; idx++) {
        if (scatter.isError[idx] === 0) continue;
        const px = toX(scatter.rxI[idx]);
        const py = toY(scatter.rxQ[idx]);
        ctx.beginPath();
        ctx.arc(px, py, errR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // 5. Clean ideal constellation points & Gray bit labels
    const idealRadius = mod.M >= 64 ? 3.6 : mod.M >= 16 ? 4.4 : 5.5;
    const labelFontSize = mod.M >= 64 ? 8.5 : mod.M >= 16 ? 9.5 : 10.5;
    ctx.font = `600 ${labelFontSize}px "IBM Plex Mono", monospace`;

    for (const pt of mod.points) {
      const px = toX(pt.i);
      const py = toY(pt.q);

      // White halo for contrast over scatter points
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(px, py, idealRadius + 2.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.strokeStyle = mod.color;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px, py, idealRadius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      if (showLabels) {
        const dy = mod.M >= 64 ? -9 : mod.realOnly ? -14 : -11;
        const text = pt.label;
        const tw = ctx.measureText(text).width;
        const lx = px;
        const ly = py + dy;
        ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
        ctx.fillRect(lx - tw / 2 - 2, ly - labelFontSize / 2 - 1, tw + 4, labelFontSize + 2);
        ctx.fillStyle = '#0f172a';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, lx, ly);
      }
    }
  }, [mod, scatter, showNoisy, showDecisionRegions, showLabels, bound, compact]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const width = rect.width;
    const height = rect.height;
    const padL = 44;
    const padR = 20;
    const padT = 20;
    const padB = 38;
    const plotW = width - padL - padR;
    const plotH = height - padT - padB;
    const size = Math.min(plotW, plotH);
    const ox = padL + (plotW - size) / 2;
    const oy = padT + (plotH - size) / 2;
    if (x < ox || x > ox + size || y < oy || y > oy + size) {
      setHoverInfo(null);
      return;
    }
    const valI = ((x - ox) / size) * (2 * bound) - bound;
    const valQ = bound - ((y - oy) / size) * (2 * bound);
    const nearest = detectNearestSymbol(mod, valI, mod.realOnly ? 0 : valQ);
    setHoverInfo({ i: valI, q: mod.realOnly ? 0 : valQ, nearestLabel: nearest.label });
  };

  const handleExportPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const link = document.createElement('a');
    link.download = `constellation-${modId}-${showNoisy ? 'noisy' : 'clean'}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();
  };

  return (
    <div ref={containerRef} className="w-full">
      <div className="flex items-center justify-between gap-2 mb-2 min-h-[24px]">
        <div className="text-xs font-mono text-slate-600 tabular-nums truncate">
          {hoverInfo ? (
            <span>
              I = {hoverInfo.i >= 0 ? '+' : ''}
              {hoverInfo.i.toFixed(2)}, Q = {hoverInfo.q >= 0 ? '+' : ''}
              {hoverInfo.q.toFixed(2)} · Nearest: <strong className="text-slate-900">{hoverInfo.nearestLabel}</strong>
            </span>
          ) : (
            <span>
              {title ?? `${mod.name} (${showNoisy ? `Noisy · ${scatter?.count.toLocaleString() ?? 0} rx pts` : 'Clean Es = 1'})`}
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={handleExportPng}
          aria-label={`Export ${mod.name} constellation PNG`}
          className="inline-flex items-center gap-1 px-2 py-1 text-xs text-slate-600 hover:text-slate-900 hover:bg-slate-100 rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Download className="w-3.5 h-3.5" />
          PNG
        </button>
      </div>
      <canvas
        ref={canvasRef}
        data-testid={`constellation-canvas-${showNoisy ? 'noisy' : 'clean'}`}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setHoverInfo(null)}
        className="w-full block border border-slate-200 rounded bg-white cursor-crosshair"
      />
    </div>
  );
};
