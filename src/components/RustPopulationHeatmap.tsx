import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import type { RustServerHourlyPoint } from '../types/rust';
import { compute24hPopulationStats } from '../utils/rustServers';

export interface PopHeatmapServer {
  id: string;
  name: string;
  players: number;
  maxPlayers: number;
  peak24h?: number;
  hourlyPop24h?: RustServerHourlyPoint[];
}

const HEATMAP_PALETTE = [
  '#16161e',
  '#3f1907',
  '#7c2d12',
  '#c2410c',
  '#ff6b00',
  '#ffb36b',
];

function createHeatColorScale(domainMax: number) {
  const safeMax = Math.max(1, domainMax);
  return d3
    .scaleLinear<string>()
    .domain([0, safeMax * 0.2, safeMax * 0.45, safeMax * 0.7, safeMax * 0.9, safeMax])
    .range(HEATMAP_PALETTE)
    .clamp(true);
}

interface HoverCellInfo {
  label: string;
  players: number;
  maxPlayers: number;
  serverName?: string;
}

/**
 * Compact 24-hour D3 heatmap strip rendered inside each listed server card.
 */
export function RustServerRowHeatmap({
  server,
}: {
  server: PopHeatmapServer;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<HoverCellInfo | null>(null);
  const series = server.hourlyPop24h;

  const scaleMax = useMemo(
    () => Math.max(server.maxPlayers || 0, server.peak24h || 0, server.players || 0, 1),
    [server.maxPlayers, server.peak24h, server.players],
  );

  useEffect(() => {
    setHovered(null);
    const svgEl = svgRef.current;
    if (!svgEl || !series || series.length === 0) return;

    const width = 184;
    const height = 20;
    const colorScale = createHeatColorScale(scaleMax);
    const xScale = d3
      .scaleBand<number>()
      .domain(series.map((_, idx) => idx))
      .range([0, width])
      .paddingInner(0.16)
      .paddingOuter(0.02);

    const svg = d3.select(svgEl);
    svg.attr('viewBox', `0 0 ${width} ${height}`);

    const cells = svg
      .selectAll<SVGRectElement, RustServerHourlyPoint>('rect.heat-cell')
      .data(series, (_, idx) => String(idx));

    cells
      .join('rect')
      .attr('class', 'heat-cell')
      .attr('x', (_, idx) => xScale(idx) ?? 0)
      .attr('y', 1)
      .attr('width', Math.max(2, xScale.bandwidth()))
      .attr('height', height - 2)
      .attr('rx', 1.5)
      .attr('fill', (d) => (d.players <= 0 ? '#14141b' : colorScale(d.players)))
      .attr('stroke', (d, idx) =>
        idx === series.length - 1 ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.08)',
      )
      .attr('stroke-width', 0.75)
      .on('mouseenter', function (_event, d) {
        d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1.25);
        setHovered({
          label: d.label,
          players: d.players,
          maxPlayers: server.maxPlayers,
        });
      })
      .on('mouseleave', function (_event, d) {
        const isLast = d.hourOffset === 0;
        d3.select(this)
          .attr('stroke', isLast ? 'rgba(255,255,255,0.45)' : 'rgba(255,255,255,0.08)')
          .attr('stroke-width', 0.75);
        setHovered(null);
      });
  }, [series, scaleMax, server.maxPlayers]);

  if (!series || series.length === 0) {
    return (
      <div className="w-[184px] space-y-1 shrink-0">
        <div className="flex items-center justify-between text-[11px] font-mono-tabular">
          <span className="text-neutral-400">24h Cycle</span>
          <span className="text-white font-semibold">
            {server.players.toLocaleString()} / {server.maxPlayers.toLocaleString()}
          </span>
        </div>
        <div className="h-[20px] rounded border border-white/15 bg-[#070709] flex items-center justify-center text-[10px] text-neutral-500">
          Inspect for 24h cycle
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-[184px] space-y-1 shrink-0">
      <div className="flex items-baseline justify-between text-[11px] font-mono-tabular">
        <span className="text-neutral-400">
          {hovered ? hovered.label : '24h Heat'}
        </span>
        <span className="font-bold text-white">
          {hovered ? hovered.players.toLocaleString() : server.players.toLocaleString()}
          <span className="font-normal text-neutral-400">
            {' '}
            / {server.maxPlayers.toLocaleString()}
          </span>
        </span>
      </div>

      <svg
        ref={svgRef}
        role="img"
        aria-label={`24-hour population heatmap for ${server.name}`}
        className="w-[184px] h-[20px] block overflow-visible"
      />

      <div className="flex items-center justify-between font-mono-tabular text-[10px] text-neutral-500">
        <span>-24h</span>
        <span className="text-neutral-400">
          {server.peak24h !== undefined ? `Peak ${server.peak24h.toLocaleString()}` : 'Hourly'}
        </span>
        <span>Now</span>
      </div>
    </div>
  );
}

/**
 * Expanded multi-server 2D D3 Heatmap Matrix across the top listed servers in RustServersPanel.
 */
export function RustServerMatrixHeatmap<T extends PopHeatmapServer>({
  servers,
  onSelectServer,
  gameLabel = 'Rust',
}: {
  servers: T[];
  onSelectServer: (srv: T) => void;
  gameLabel?: string;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<HoverCellInfo | null>(null);

  const matrixServers = useMemo(
    () => servers.filter((s) => s.hourlyPop24h && s.hourlyPop24h.length >= 6).slice(0, 10),
    [servers],
  );

  const onSelectRef = useRef(onSelectServer);
  onSelectRef.current = onSelectServer;

  useEffect(() => {
    setHovered(null);
    const svgEl = svgRef.current;
    if (!svgEl || matrixServers.length === 0) return;

    const colCount = 24;
    const margin = { top: 8, right: 48, bottom: 24, left: 210 };
    const rowHeight = 22;
    const innerWidth = 520;
    const innerHeight = matrixServers.length * rowHeight;
    const totalWidth = margin.left + innerWidth + margin.right;
    const totalHeight = margin.top + innerHeight + margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${totalWidth} ${totalHeight}`);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const hours = Array.from({ length: colCount }, (_, i) => i - (colCount - 1)); // -23 .. 0
    const xScale = d3
      .scaleBand<number>()
      .domain(hours)
      .range([0, innerWidth])
      .paddingInner(0.1)
      .paddingOuter(0.02);

    const yScale = d3
      .scaleBand<string>()
      .domain(matrixServers.map((s) => s.id))
      .range([0, innerHeight])
      .paddingInner(0.18);

    // Server labels on left Y-axis (clickable)
    g.selectAll<SVGTextElement, T>('text.matrix-row-label')
      .data(matrixServers, (s) => s.id)
      .join('text')
      .attr('class', 'matrix-row-label')
      .attr('x', -10)
      .attr('y', (s) => (yScale(s.id) ?? 0) + yScale.bandwidth() / 2)
      .attr('dy', '0.34em')
      .attr('text-anchor', 'end')
      .attr('fill', '#e5e5e5')
      .attr('font-size', '11px')
      .attr('font-weight', '600')
      .style('cursor', 'pointer')
      .text((s) => (s.name.length > 29 ? `${s.name.slice(0, 27)}…` : s.name))
      .on('click', (_ev, s) => onSelectRef.current(s))
      .on('mouseenter', function () {
        d3.select(this).attr('fill', '#ff6b00');
      })
      .on('mouseleave', function () {
        d3.select(this).attr('fill', '#e5e5e5');
      });

    // Live pop readout on right Y-axis
    g.selectAll<SVGTextElement, T>('text.matrix-pop-label')
      .data(matrixServers, (s) => s.id)
      .join('text')
      .attr('class', 'matrix-pop-label')
      .attr('x', innerWidth + 8)
      .attr('y', (s) => (yScale(s.id) ?? 0) + yScale.bandwidth() / 2)
      .attr('dy', '0.34em')
      .attr('text-anchor', 'start')
      .attr('fill', '#a3a3a3')
      .attr('font-size', '11px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .text((s) => `${s.players}`);

    // Build flattened cell datum array normalized per-server or relative to each server's cap/peak
    interface MatrixCellDatum {
      server: T;
      point: RustServerHourlyPoint;
      hourOffset: number;
      fill: string;
    }

    const cellsData: MatrixCellDatum[] = [];
    for (const srv of matrixServers) {
      const series = srv.hourlyPop24h ?? [];
      const srvMax = Math.max(srv.maxPlayers || 0, srv.peak24h || 0, srv.players || 0, 1);
      const colorScale = createHeatColorScale(srvMax);

      // Align trailing series points to -23..0
      const paddedStart = colCount - series.length;
      for (let i = 0; i < series.length; i++) {
        const colIdx = paddedStart + i;
        if (colIdx < 0 || colIdx >= colCount) continue;
        const pt = series[i];
        const hourOffset = colIdx - (colCount - 1);
        cellsData.push({
          server: srv,
          point: pt,
          hourOffset,
          fill: pt.players <= 0 ? '#14141b' : colorScale(pt.players),
        });
      }
    }

    g.selectAll<SVGRectElement, MatrixCellDatum>('rect.matrix-cell')
      .data(cellsData)
      .join('rect')
      .attr('class', 'matrix-cell')
      .attr('x', (d) => xScale(d.hourOffset) ?? 0)
      .attr('y', (d) => yScale(d.server.id) ?? 0)
      .attr('width', Math.max(4, xScale.bandwidth()))
      .attr('height', Math.max(8, yScale.bandwidth()))
      .attr('rx', 2)
      .attr('fill', (d) => d.fill)
      .attr('stroke', 'rgba(255,255,255,0.08)')
      .attr('stroke-width', 0.6)
      .style('cursor', 'pointer')
      .on('click', (_ev, d) => onSelectRef.current(d.server))
      .on('mouseenter', function (_ev, d) {
        d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1.4);
        setHovered({
          serverName: d.server.name,
          label: d.point.label,
          players: d.point.players,
          maxPlayers: d.server.maxPlayers,
        });
      })
      .on('mouseleave', function () {
        d3.select(this).attr('stroke', 'rgba(255,255,255,0.08)').attr('stroke-width', 0.6);
        setHovered(null);
      });

    // Bottom X-axis via D3 axisBottom
    const tickValues = [-23, -18, -12, -6, 0];
    const xAxis = d3
      .axisBottom(xScale)
      .tickValues(tickValues)
      .tickFormat((val) => (val === 0 ? 'Now' : `${val}h`));

    const axisGroup = g
      .append('g')
      .attr('transform', `translate(0,${innerHeight + 2})`)
      .call(xAxis);

    axisGroup.select('.domain').attr('stroke', 'rgba(255,255,255,0.2)');
    axisGroup.selectAll('line').attr('stroke', 'rgba(255,255,255,0.25)');
    axisGroup
      .selectAll('text')
      .attr('fill', '#9ca3af')
      .attr('font-size', '10px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
  }, [matrixServers]);

  if (matrixServers.length === 0) return null;

  return (
    <section
      aria-label="24-hour population cycle D3 heatmap matrix"
      className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-white/15">
        <div className="space-y-0.5">
          <h2 className="font-display text-sm font-bold text-white">
            24-Hour Server Population Cycle (D3 Heatmap)
          </h2>
          <p className="text-xs text-neutral-400">
            {hovered
              ? `${hovered.serverName} · ${hovered.label}: ${hovered.players.toLocaleString()} / ${hovered.maxPlayers.toLocaleString()} players`
              : `Comparing hourly activity over the last 24h across the top ${matrixServers.length} listed servers — hover cells or click any server row.`}
          </p>
        </div>

        {/* Heat Intensity Legend */}
        <div className="flex items-center gap-2 text-[11px] text-neutral-400 shrink-0">
          <span>Low</span>
          <div className="flex items-center gap-0.5" aria-hidden="true">
            {HEATMAP_PALETTE.map((hex) => (
              <span
                key={hex}
                className="w-3.5 h-2.5 rounded-[2px] border border-white/15"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <span>Peak / Cap</span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          ref={svgRef}
          role="img"
          aria-label={`Multi-server 24-hour ${gameLabel} population heatmap matrix`}
          className="w-full min-w-[640px] h-auto block"
        />
      </div>
    </section>
  );
}

/**
 * Full-width 24-Hour Population Cycle D3 Heatmap rendered inside Server Detail view.
 */
export function RustServerDetailHeatmap({
  server,
}: {
  server: PopHeatmapServer;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<HoverCellInfo | null>(null);
  const series = server.hourlyPop24h;

  const stats = useMemo(
    () => compute24hPopulationStats(series, server.players, server.peak24h),
    [series, server.players, server.peak24h],
  );

  const scaleMax = useMemo(
    () => Math.max(server.maxPlayers || 0, stats.peak || 0, server.players || 0, 1),
    [server.maxPlayers, stats.peak, server.players],
  );

  useEffect(() => {
    setHovered(null);
    const svgEl = svgRef.current;
    if (!svgEl || !series || series.length === 0) return;

    const margin = { top: 8, right: 12, bottom: 26, left: 12 };
    const innerWidth = 720;
    const innerHeight = 48;
    const totalWidth = margin.left + innerWidth + margin.right;
    const totalHeight = margin.top + innerHeight + margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${totalWidth} ${totalHeight}`);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const xScale = d3
      .scaleBand<number>()
      .domain(series.map((_, idx) => idx))
      .range([0, innerWidth])
      .paddingInner(0.14)
      .paddingOuter(0.02);

    const colorScale = createHeatColorScale(scaleMax);

    g.selectAll<SVGRectElement, RustServerHourlyPoint>('rect.detail-heat-cell')
      .data(series)
      .join('rect')
      .attr('class', 'detail-heat-cell')
      .attr('x', (_d, idx) => xScale(idx) ?? 0)
      .attr('y', 0)
      .attr('width', Math.max(6, xScale.bandwidth()))
      .attr('height', innerHeight)
      .attr('rx', 3)
      .attr('fill', (d) => (d.players <= 0 ? '#14141b' : colorScale(d.players)))
      .attr('stroke', (d) =>
        d.hourOffset === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.12)',
      )
      .attr('stroke-width', 0.9)
      .on('mouseenter', function (_ev, d) {
        d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1.6);
        setHovered({
          label: d.label,
          players: d.players,
          maxPlayers: server.maxPlayers,
        });
      })
      .on('mouseleave', function (_ev, d) {
        d3.select(this)
          .attr('stroke', d.hourOffset === 0 ? 'rgba(255,255,255,0.55)' : 'rgba(255,255,255,0.12)')
          .attr('stroke-width', 0.9);
        setHovered(null);
      });

    // Build D3 bottom axis
    const stepIndices = [0, 5, 11, 17, series.length - 1].filter(
      (idx, pos, arr) => idx >= 0 && idx < series.length && arr.indexOf(idx) === pos,
    );
    const xAxis = d3
      .axisBottom(xScale)
      .tickValues(stepIndices)
      .tickFormat((idx) => {
        const pt = series[idx];
        if (!pt) return '';
        if (pt.hourOffset === 0) return 'Now';
        return pt.label.replace(/\s*\([^)]+\)$/, '');
      });

    const axisG = g
      .append('g')
      .attr('transform', `translate(0,${innerHeight + 3})`)
      .call(xAxis);

    axisG.select('.domain').attr('stroke', 'rgba(255,255,255,0.2)');
    axisG.selectAll('line').attr('stroke', 'rgba(255,255,255,0.25)');
    axisG
      .selectAll('text')
      .attr('fill', '#9ca3af')
      .attr('font-size', '10px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
  }, [series, scaleMax, server.maxPlayers]);

  if (!series || series.length === 0) return null;

  return (
    <section
      aria-label="Server 24-hour population cycle heatmap"
      className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-3"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-2.5 border-b border-white/15">
        <div className="space-y-0.5">
          <h2 className="font-display text-base font-bold text-white">
            24-Hour Population Cycle (D3 Heatmap)
          </h2>
          <p className="text-xs text-neutral-400">
            {hovered
              ? `${hovered.label}: ${hovered.players.toLocaleString()} / ${hovered.maxPlayers.toLocaleString()} players`
              : `Hourly population intensity across the last ${series.length} hours`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono-tabular">
          <span className="text-neutral-300">
            Low <strong className="text-white">{stats.min.toLocaleString()}</strong>
          </span>
          <span className="text-neutral-300">
            24h Avg <strong className="text-white">{stats.avg.toLocaleString()}</strong>
          </span>
          <span className="text-neutral-300">
            24h Peak <strong className="text-[var(--kur-accent)]">{stats.peak.toLocaleString()}</strong>
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          ref={svgRef}
          role="img"
          aria-label={`Detailed 24-hour population heatmap for ${server.name}`}
          className="w-full min-w-[540px] h-auto block"
        />
      </div>
    </section>
  );
}
