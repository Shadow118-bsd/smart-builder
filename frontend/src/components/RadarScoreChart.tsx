import type { ScoreBreakdown } from '../lib/types';

export interface RadarSeries {
  label: string;
  color: string;
  fill: string;
  scores: ScoreBreakdown;
}

const AXES: Array<{ key: keyof ScoreBreakdown; label: string }> = [
  { key: 'sPerf', label: 'Hiệu năng' },
  { key: 'sFit', label: 'Phù hợp' },
  { key: 'sValue', label: 'Giá trị P/P' },
  { key: 'sQuiet', label: 'Êm ái' },
  { key: 'sUpgrade', label: 'Nâng cấp' },
];

function computePoint(index: number, value: number, radius = 84): [number, number] {
  const angle = -Math.PI / 2 + (index * 2 * Math.PI) / AXES.length;
  const r = (Math.max(0, Math.min(100, value)) / 100) * radius;
  return [Math.round(Math.cos(angle) * r * 10) / 10, Math.round(Math.sin(angle) * r * 10) / 10];
}

function polygonString(scores: ScoreBreakdown): string {
  return AXES.map((a, idx) => {
    const raw = Number(scores[a.key] ?? 0);
    const [x, y] = computePoint(idx, raw);
    return `${x},${y}`;
  }).join(' ');
}

function ringString(percent: number): string {
  return AXES.map((_, idx) => {
    const [x, y] = computePoint(idx, percent);
    return `${x},${y}`;
  }).join(' ');
}

export function RadarScoreChart({ series }: { series: RadarSeries[] }) {
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-3 text-xs text-muted-foreground">
        {series.map((s) => (
          <span key={s.label} className="inline-flex items-center gap-1.5">
            <span
              className="inline-block h-2.5 w-2.5 rounded-xs"
              style={{ background: s.color }}
              aria-hidden="true"
            />
            <span>{s.label}</span>
          </span>
        ))}
      </div>
      <svg
        viewBox="0 0 320 250"
        width="100%"
        height="230"
        role="img"
        aria-label="Biểu đồ radar so sánh 5 chỉ số cấu hình PC"
      >
        <g transform="translate(160,125)">
          {[100, 66, 33].map((pct) => (
            <polygon
              key={pct}
              points={ringString(pct)}
              fill="none"
              stroke="var(--input)"
              strokeOpacity={pct === 100 ? 0.9 : 0.45}
              strokeWidth="1"
            />
          ))}
          {AXES.map((axis, idx) => {
            const [x, y] = computePoint(idx, 100);
            const [lx, ly] = computePoint(idx, 118);
            const anchor = Math.abs(lx) < 10 ? 'middle' : lx > 0 ? 'start' : 'end';
            const firstVal = series[0] ? Math.round(Number(series[0].scores[axis.key] ?? 0)) : 0;
            return (
              <g key={axis.key}>
                <line x1={0} y1={0} x2={x} y2={y} stroke="var(--input)" strokeOpacity="0.65" strokeWidth="1" />
                <text
                  x={lx}
                  y={ly + 4}
                  textAnchor={anchor}
                  fontSize="11"
                  fontWeight="500"
                  fill="var(--foreground)"
                >
                  {axis.label} ({firstVal})
                </text>
              </g>
            );
          })}
          {series.map((s) => (
            <polygon
              key={s.label}
              points={polygonString(s.scores)}
              fill={s.fill}
              stroke={s.color}
              strokeWidth="2"
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
