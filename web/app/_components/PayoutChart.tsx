"use client";

import { Bar, BarChart, CartesianGrid, Rectangle, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { BarShapeProps } from "recharts";
import type { PayoutPoint } from "@/core/domain/dividends";
import { chartSummary, payoutMath } from "@/lib/dividendText";
import { formatDayIn, formatMoney } from "@/lib/format";
import { CHROME, SERIES_COLORS, useColorScheme } from "@/lib/palette";
import styles from "./dividends.module.css";

type Props = {
  points: PayoutPoint[];
  today: string;
  hasHoldings: boolean;
  /** Every account added together, not one of them. */
  combined?: boolean;
};

/** Width per bar's slot: below this the chart scrolls sideways rather than squeeze its labels. */
const SLOT_PX = 64;

/** A swatch for the key: a solid bar, or a dashed outline for an estimate. */
function Swatch({ color, estimated }: { color: string; estimated: boolean }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
      <rect
        x="1.5"
        y="1.5"
        width="11"
        height="11"
        rx="2"
        fill={color}
        fillOpacity={estimated ? 0.15 : 1}
        stroke={estimated ? color : "none"}
        strokeWidth={1.5}
        strokeDasharray={estimated ? "3 2" : undefined}
      />
    </svg>
  );
}

/**
 * One bar per holding's next dividend, by pay date: height = shares × the dividend.
 * Announced dividends are solid bars; estimates are dashed outlines (the site's mark
 * for a guess). One series, so one color and no legend; the table has every number.
 */
export default function PayoutChart({ points, today, hasHoldings, combined = false }: Props) {
  const scheme = useColorScheme();
  const chrome = CHROME[scheme];
  const color = SERIES_COLORS[scheme][0];
  const year = today.slice(0, 4);
  const anyEstimated = points.some((p) => p.estimated);
  const anyAnnounced = points.some((p) => !p.estimated);

  return (
    <section className={styles.card} aria-labelledby="payouts-title">
      <h2 id="payouts-title" className={styles.cardTitle}>
        Next dividend payouts
      </h2>
      <p className={styles.cardNote}>
        One bar per holding, by the day it pays: the dividend per share times your shares.
        {anyEstimated && " Dashed bars aren't announced yet: the last payment, one period later."}
      </p>

      {points.length === 0 ? (
        <p className={styles.empty}>
          {hasHoldings
            ? "None of these holdings has a dividend coming."
            : combined
              ? "No holdings yet."
              : "No holdings in this account yet."}
        </p>
      ) : (
        <>
          <ul className={styles.key} aria-label="Key">
            {anyAnnounced && (
              <li>
                <Swatch color={color} estimated={false} />
                Announced
              </li>
            )}
            {anyEstimated && (
              <li>
                <Swatch color={color} estimated />
                Estimated
              </li>
            )}
          </ul>
          <div className={`${styles.chartScroll} ${styles.cardBody}`}>
            <div
              className={styles.chartBox}
              style={{ minWidth: points.length * SLOT_PX }}
              role="img"
              aria-label={chartSummary(points, today)}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={points} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                  <CartesianGrid vertical={false} stroke={chrome.grid} strokeWidth={1} />
                  <XAxis
                    dataKey="ticker"
                    stroke={chrome.axis}
                    tickLine={false}
                    interval={0}
                    height={44}
                    tick={({ x, y, payload, index }) => {
                      const p = points[index];
                      return (
                        <text x={x} y={Number(y) + 14} textAnchor="middle" fontSize={12} fill={chrome.text2}>
                          <tspan x={x} fontWeight={600}>
                            {payload.value}
                          </tspan>
                          <tspan x={x} dy={16}>
                            {p ? formatDayIn(p.payDate, year) : ""}
                          </tspan>
                        </text>
                      );
                    }}
                  />
                  <YAxis
                    tickFormatter={(v: number) => formatMoney(v).replace(/\.00$/, "")}
                    axisLine={false}
                    tickLine={false}
                    tick={{ fill: chrome.text2, fontSize: 12 }}
                    width={64}
                  />
                  <Tooltip
                    cursor={{ fill: chrome.hover }}
                    isAnimationActive={false}
                    content={({ active, payload }) => {
                      const p = active ? (payload?.[0]?.payload as PayoutPoint | undefined) : undefined;
                      if (!p) return null;
                      return (
                        <div className={styles.tooltip}>
                          <div className={styles.tooltipTitle}>
                            <Swatch color={color} estimated={p.estimated} />
                            {p.ticker}
                          </div>
                          <p className={styles.tooltipRow}>
                            {p.estimated ? "Estimated for" : "Pays"} {formatDayIn(p.payDate, year)}
                          </p>
                          <p className={styles.tooltipRow}>{payoutMath(p)}</p>
                          <div className={styles.tooltipHint}>
                            {p.estimated
                              ? `Not announced yet: the ${formatDayIn(p.basedOn!, year)} payment, one period later.`
                              : `Announced${p.declaredOn ? ` ${formatDayIn(p.declaredOn, year)}` : ""}; hold the shares before the ex-dividend date, ${formatDayIn(p.exDate!, year)}.`}
                          </div>
                        </div>
                      );
                    }}
                  />
                  <Bar
                    dataKey="amount"
                    maxBarSize={24}
                    isAnimationActive={false}
                    shape={(props: BarShapeProps) => {
                      const estimated = (props.payload as PayoutPoint).estimated;
                      return (
                        <Rectangle
                          {...props}
                          radius={[4, 4, 0, 0]}
                          fill={color}
                          fillOpacity={estimated ? (props.isActive ? 0.3 : 0.15) : props.isActive ? 0.85 : 1}
                          stroke={estimated ? color : "none"}
                          strokeWidth={estimated ? 1.5 : 0}
                          strokeDasharray={estimated ? "4 3" : undefined}
                        />
                      );
                    }}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
