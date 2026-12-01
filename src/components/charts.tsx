"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAppData } from "@/contexts/AppDataContext";
import type { MonthPoint } from "@/lib/finance";
import { formatCompactFromCents, formatMonthLabel, formatMonthShort } from "@/lib/format";

/** Largura real do contêiner, para o texto do SVG não escalar. */
function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Topo "redondo" do eixo e marcas em números limpos. */
export function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = ([1, 2, 2.5, 5, 10].find((m) => m * power >= raw) ?? 10) * power;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

function Legend({ items }: { items: Array<{ label: string; mark: ReactNode }> }) {
  return (
    <ul className="mb-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-ink-2">
      {items.map((item) => (
        <li key={item.label} className="flex items-center gap-2">
          {item.mark}
          {item.label}
        </li>
      ))}
    </ul>
  );
}

const Swatch = ({ color }: { color: string }) => (
  <span aria-hidden className="h-3 w-3 rounded-[3px]" style={{ background: color }} />
);
const LineKey = ({ color }: { color: string }) => (
  <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ background: color }} />
);

function Tooltip({
  x,
  width,
  title,
  rows,
}: {
  x: number;
  width: number;
  title: string;
  rows: Array<{ label: string; value: string; color?: string }>;
}) {
  const half = 88;
  const left = Math.min(Math.max(x, half), Math.max(half, width - half));
  return (
    <div
      className="pointer-events-none absolute top-0 z-10 w-44 -translate-x-1/2 rounded-xl border-2 border-line bg-surface px-3 py-2 text-xs"
      style={{ left }}
    >
      <p className="mb-1 text-ink-2">{title}</p>
      {rows.map((row) => (
        <p key={row.label} className="flex items-center gap-2">
          {row.color ? <LineKey color={row.color} /> : null}
          <strong className="tabular-nums">{row.value}</strong>
          <span className="text-ink-2">{row.label}</span>
        </p>
      ))}
    </div>
  );
}

function DataTable({ head, rows }: { head: string[]; rows: string[][] }) {
  return (
    <details className="mt-3 text-xs">
      <summary className="inline-flex min-h-9 items-center text-ink-2 hover:text-ink">
        Ver em tabela
      </summary>
      <div className="overflow-x-auto">
        <table className="mt-1 w-full text-left tabular-nums">
          <thead>
            <tr>
              {head.map((h, i) => (
                <th key={h} scope="col" className={`py-1.5 pr-3 ${i ? "text-right" : ""}`}>
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0]} className="border-t border-hair">
                {row.map((cell, i) => (
                  <td key={i} className={`py-1.5 pr-3 ${i ? "text-right" : ""}`}>
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

const IN = "var(--viz-in)";
const OUT = "var(--viz-out)";
const H = 220;
const PAD = { top: 10, right: 8, bottom: 26, left: 56 };

/** Coluna com topo arredondado e base reta. */
function columnPath(x: number, y: number, w: number, h: number): string {
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

function YAxis({ ticks, y, width, hidden }: { ticks: number[]; y: (v: number) => number; width: number; hidden: boolean }) {
  return (
    <g aria-hidden>
      {ticks.map((t) => (
        <g key={t}>
          <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="var(--hair)" strokeWidth={1} />
          <text x={PAD.left - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="var(--ink-2)">
            {hidden ? "••" : formatCompactFromCents(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

export function IncomeExpenseChart({ points }: { points: MonthPoint[] }) {
  const { money, hideValues } = useAppData();
  const [ref, width] = useWidth();
  const [active, setActive] = useState<number | null>(null);

  const max = Math.max(...points.map((p) => Math.max(p.incomeCents, p.expenseCents)), 1);
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const innerH = H - PAD.top - PAD.bottom;
  const y = (v: number) => PAD.top + innerH * (1 - v / top);
  const band = Math.max(0, width - PAD.left - PAD.right) / points.length;
  const bar = Math.min(24, Math.max(6, band * 0.28));

  return (
    <figure>
      <Legend
        items={[
          { label: "Entrou", mark: <Swatch color={IN} /> },
          { label: "Saiu", mark: <Swatch color={OUT} /> },
        ]}
      />
      <div ref={ref} className="relative" onPointerLeave={() => setActive(null)}>
        <svg width={width} height={H} role="group" aria-label="Entradas e saídas por mês" className="block">
          {width > 0 ? (
            <>
              <YAxis ticks={ticks} y={y} width={width} hidden={hideValues} />
              {points.map((p, i) => {
                const center = PAD.left + band * (i + 0.5);
                const lit = active === null || active === i;
                return (
                  <g
                    key={p.monthKey}
                    role="img"
                    tabIndex={0}
                    aria-label={`${formatMonthLabel(p.monthKey)}: entrou ${money(p.incomeCents)}, saiu ${money(p.expenseCents)}`}
                    onPointerEnter={() => setActive(i)}
                    onFocus={() => setActive(i)}
                    onBlur={() => setActive(null)}
                    opacity={lit ? 1 : 0.45}
                  >
                    <rect x={PAD.left + band * i} y={0} width={band} height={H} fill="transparent" />
                    {p.incomeCents > 0 ? (
                      <path d={columnPath(center - bar - 1, y(p.incomeCents), bar, y(0) - y(p.incomeCents))} fill={IN} />
                    ) : null}
                    {p.expenseCents > 0 ? (
                      <path d={columnPath(center + 1, y(p.expenseCents), bar, y(0) - y(p.expenseCents))} fill={OUT} />
                    ) : null}
                    <text x={center} y={H - 8} textAnchor="middle" fontSize={11} fill="var(--ink-2)">
                      {formatMonthShort(p.monthKey)}
                    </text>
                  </g>
                );
              })}
            </>
          ) : null}
        </svg>
        {active !== null ? (
          <Tooltip
            x={PAD.left + band * (active + 0.5)}
            width={width}
            title={formatMonthLabel(points[active].monthKey)}
            rows={[
              { label: "entrou", value: money(points[active].incomeCents), color: IN },
              { label: "saiu", value: money(points[active].expenseCents), color: OUT },
            ]}
          />
        ) : null}
      </div>
      <DataTable
        head={["Mês", "Entrou", "Saiu", "Sobrou"]}
        rows={points.map((p) => [
          formatMonthLabel(p.monthKey),
          money(p.incomeCents),
          money(p.expenseCents),
          money(p.incomeCents - p.expenseCents),
        ])}
      />
    </figure>
  );
}

export function PaceChart({
  current,
  previous,
  days,
  currentLabel,
  previousLabel,
}: {
  current: number[];
  previous: number[];
  days: number;
  currentLabel: string;
  previousLabel: string;
}) {
  const { money, hideValues } = useAppData();
  const [ref, width] = useWidth();
  const [day, setDay] = useState<number | null>(null);

  const max = Math.max(...current, ...previous, 1);
  const ticks = niceTicks(max);
  const top = ticks[ticks.length - 1] || 1;
  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = H - PAD.top - PAD.bottom;
  const x = (d: number) => PAD.left + (innerW * (d - 1)) / Math.max(1, days - 1);
  const y = (v: number) => PAD.top + innerH * (1 - v / top);
  const path = (values: number[]) =>
    values.map((v, i) => `${i ? "L" : "M"}${x(i + 1)},${y(v)}`).join("");
  const at = (values: number[], d: number) => values[d - 1];
  const last = current.length;

  const pick = (clientX: number, box: DOMRect) => {
    const d = Math.round(((clientX - box.left - PAD.left) / Math.max(1, innerW)) * (days - 1)) + 1;
    setDay(Math.min(days, Math.max(1, d)));
  };

  const PREV = "var(--viz-muted)";
  const rows =
    day === null
      ? []
      : [
          { label: currentLabel, value: at(current, day) !== undefined ? money(at(current, day)) : "–", color: OUT },
          { label: previousLabel, value: at(previous, day) !== undefined ? money(at(previous, day)) : "–", color: PREV },
        ];

  return (
    <figure>
      <Legend
        items={[
          { label: currentLabel, mark: <LineKey color={OUT} /> },
          { label: previousLabel, mark: <LineKey color={PREV} /> },
        ]}
      />
      <div
        ref={ref}
        className="relative touch-pan-y"
        tabIndex={0}
        role="group"
        aria-label={`Gasto acumulado por dia. Use as setas para percorrer. ${
          day ? `Dia ${day}: ${rows.map((r) => `${r.label} ${r.value}`).join(", ")}` : ""
        }`}
        onPointerMove={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerDown={(e) => pick(e.clientX, e.currentTarget.getBoundingClientRect())}
        onPointerLeave={() => setDay(null)}
        onFocus={() => setDay((d) => d ?? Math.max(1, last))}
        onBlur={() => setDay(null)}
        onKeyDown={(e) => {
          const delta = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
          if (!delta) return;
          e.preventDefault();
          setDay((d) => Math.min(days, Math.max(1, (d ?? last) + delta)));
        }}
      >
        <svg width={width} height={H} className="block" aria-hidden>
          {width > 0 ? (
            <>
              <YAxis ticks={ticks} y={y} width={width} hidden={hideValues} />
              {[1, 8, 15, 22, days].map((d) => (
                <text key={d} x={x(d)} y={H - 8} textAnchor={d === days ? "end" : "middle"} fontSize={11} fill="var(--ink-2)">
                  {d}
                </text>
              ))}
              {day !== null ? (
                <line x1={x(day)} x2={x(day)} y1={PAD.top} y2={y(0)} stroke="var(--ink-2)" strokeWidth={1} />
              ) : null}
              <path d={path(previous)} fill="none" stroke={PREV} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              <path d={path(current)} fill="none" stroke={OUT} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
              {last > 0 ? (
                <circle cx={x(last)} cy={y(current[last - 1])} r={5} fill={OUT} stroke="var(--surface)" strokeWidth={2} />
              ) : null}
              {day !== null && at(current, day) !== undefined ? (
                <circle cx={x(day)} cy={y(at(current, day))} r={5} fill={OUT} stroke="var(--surface)" strokeWidth={2} />
              ) : null}
              {day !== null && at(previous, day) !== undefined ? (
                <circle cx={x(day)} cy={y(at(previous, day))} r={5} fill={PREV} stroke="var(--surface)" strokeWidth={2} />
              ) : null}
            </>
          ) : null}
        </svg>
        {day !== null ? <Tooltip x={x(day)} width={width} title={`Até o dia ${day}`} rows={rows} /> : null}
      </div>
      <DataTable
        head={["Dia", currentLabel, previousLabel]}
        rows={Array.from({ length: days }, (_, i) => [
          String(i + 1),
          current[i] !== undefined ? money(current[i]) : "–",
          previous[i] !== undefined ? money(previous[i]) : "–",
        ])}
      />
    </figure>
  );
}
