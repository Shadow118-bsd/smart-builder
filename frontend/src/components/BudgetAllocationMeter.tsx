/* Lucian UX/UI Prompt #472 · MIT License (c) 2026 Seokwoooo · https://lucianlabs.dev/uxui-prompt/#472 */
import { useEffect, useRef, useState } from 'react';
import { formatVnd } from '../lib/format';
import './lucian-472.css';

export interface BudgetSegment {
  key: 'cpu' | 'gpu' | 'platform' | 'peripherals';
  label: string;
  percent: number;
  amountVnd?: number;
}

interface BudgetAllocationMeterProps {
  totalPriceVnd?: number;
  segments: BudgetSegment[];
}

const DOT_COLORS: Record<BudgetSegment['key'], string> = {
  cpu: 'var(--primary)',
  gpu: '#60a5fa',
  platform: '#34d399',
  peripherals: '#c084fc',
};

export function BudgetAllocationMeter({ totalPriceVnd, segments }: BudgetAllocationMeterProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [isIn, setIsIn] = useState(false);
  const [activeIndex, setActiveIndex] = useState<number>(-1);

  const visibleSegments = segments.filter((s) => s.percent > 0);
  const activeSeg = activeIndex >= 0 ? visibleSegments[activeIndex] ?? null : null;

  useEffect(() => {
    const node = rootRef.current;
    if (!node) return;
    if (typeof IntersectionObserver === 'undefined') {
      setIsIn(true);
      return;
    }
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setIsIn(true);
          io.disconnect();
        }
      },
      { threshold: 0.2 },
    );
    io.observe(node);
    return () => io.disconnect();
  }, []);

  return (
    <div
      ref={rootRef}
      className={`ux u472${isIn ? ' is-in' : ''}${activeIndex >= 0 ? ' is-hl' : ''}`}
    >
      <section className="u472-c" aria-label="Phân bổ ngân sách theo nhóm linh kiện">
        <div className="u472-hd">
          <h4>Phân bổ ngân sách</h4>
          <div className="u472-sw">
            <p className="u472-us">
              {totalPriceVnd ? (
                <>
                  Tổng <b>{formatVnd(totalPriceVnd)}</b>
                </>
              ) : (
                <>Di chuột vào từng thanh để xem tỉ lệ</>
              )}
            </p>
            <p className="u472-si" aria-hidden={!activeSeg}>
              {activeSeg && (
                <>
                  <i style={{ backgroundColor: DOT_COLORS[activeSeg.key] }} />
                  <span>{activeSeg.label}</span>
                  <b>{activeSeg.percent}%</b>
                  {activeSeg.amountVnd ? <em>· {formatVnd(activeSeg.amountVnd)}</em> : null}
                </>
              )}
            </p>
          </div>
        </div>

        <div
          className="u472-bar"
          aria-hidden="true"
          onPointerLeave={() => setActiveIndex(-1)}
        >
          {visibleSegments.map((seg, idx) => (
            <span
              key={seg.key}
              className={`u472-s${activeIndex === idx ? ' is-on' : ''}`}
              data-k={seg.key}
              style={
                {
                  '--u472-i': idx,
                  '--u472-w': `${seg.percent}%`,
                } as React.CSSProperties
              }
              onPointerEnter={() => setActiveIndex(idx)}
            />
          ))}
        </div>

        <ul className="u472-lg">
          {visibleSegments.map((seg, idx) => (
            <li key={seg.key}>
              <button
                type="button"
                data-k={seg.key}
                className={activeIndex === idx ? 'is-on' : ''}
                onPointerEnter={() => setActiveIndex(idx)}
                onPointerLeave={() => setActiveIndex(-1)}
                onFocus={() => setActiveIndex(idx)}
                onBlur={() => setActiveIndex(-1)}
                onClick={() => setActiveIndex((prev) => (prev === idx ? -1 : idx))}
              >
                <i />
                <span>{seg.label}</span>
                <span className="mono text-[11px] opacity-80">{seg.percent}%</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
