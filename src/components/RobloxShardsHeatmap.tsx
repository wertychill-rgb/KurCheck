import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import type {
  RobloxExperienceSummary,
  RobloxPublicServerInstance,
  RobloxShardHeatPoint,
} from '../types/roblox';
import { computeServerInstancesStats, toShardHeatPoints } from '../utils/robloxServers';

const HEATMAP_PALETTE = [
  '#16161e',
  '#3f1907',
  '#7c2d12',
  '#c2410c',
  '#ff6b00',
  '#ffb36b',
];

function createFillPctColorScale() {
  return d3
    .scaleLinear<string>()
    .domain([0, 20, 45, 70, 90, 100])
    .range(HEATMAP_PALETTE)
    .clamp(true);
}

interface HoverShardInfo {
  shardId: string;
  players: number;
  maxPlayers: number;
  ping?: number;
  fps?: number;
  experienceName?: string;
}

/**
 * Compact D3 public server shard occupancy strip rendered inside each listed Roblox experience card.
 */
export function RobloxRowHeatmap({
  experience,
}: {
  experience: RobloxExperienceSummary;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<HoverShardInfo | null>(null);
  const shards = experience.shardsPreview;

  useEffect(() => {
    setHovered(null);
    const svgEl = svgRef.current;
    if (!svgEl || !shards || shards.length === 0) return;

    const width = 184;
    const height = 20;
    const colorScale = createFillPctColorScale();
    const xScale = d3
      .scaleBand<number>()
      .domain(shards.map((_, idx) => idx))
      .range([0, width])
      .paddingInner(0.16)
      .paddingOuter(0.02);

    const svg = d3.select(svgEl);
    svg.attr('viewBox', `0 0 ${width} ${height}`);

    svg
      .selectAll<SVGRectElement, RobloxShardHeatPoint>('rect.rbx-heat-cell')
      .data(shards, (d) => d.shardId)
      .join('rect')
      .attr('class', 'rbx-heat-cell')
      .attr('x', (_d, idx) => xScale(idx) ?? 0)
      .attr('y', 1)
      .attr('width', Math.max(2, xScale.bandwidth()))
      .attr('height', height - 2)
      .attr('rx', 1.5)
      .attr('fill', (d) => {
        const pct = Math.min(100, (d.players / Math.max(1, d.maxPlayers)) * 100);
        return d.players <= 0 ? '#14141b' : colorScale(pct);
      })
      .attr('stroke', 'rgba(255,255,255,0.12)')
      .attr('stroke-width', 0.75)
      .on('mouseenter', function (_event, d) {
        d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1.25);
        setHovered({
          shardId: d.shardId,
          players: d.players,
          maxPlayers: d.maxPlayers,
          ping: d.ping,
          fps: d.fps,
        });
      })
      .on('mouseleave', function () {
        d3.select(this).attr('stroke', 'rgba(255,255,255,0.12)').attr('stroke-width', 0.75);
        setHovered(null);
      });
  }, [shards]);

  if (!shards || shards.length === 0) {
    return (
      <div className="w-[184px] space-y-1 shrink-0">
        <div className="flex items-center justify-between text-[11px] font-mono-tabular">
          <span className="text-neutral-400">Live Shards</span>
          <span className="text-white font-semibold">
            {experience.playing.toLocaleString()} playing
          </span>
        </div>
        <div className="h-[20px] rounded border border-white/15 bg-[#070709] flex items-center justify-center text-[10px] text-neutral-500">
          Inspect live shards
        </div>
      </div>
    );
  }

  return (
    <div className="relative w-[184px] space-y-1 shrink-0">
      <div className="flex items-baseline justify-between text-[11px] font-mono-tabular">
        <span className="text-neutral-400 truncate max-w-[92px]">
          {hovered ? `${hovered.ping ?? '—'}ms` : `${shards.length} Shards`}
        </span>
        <span className="font-bold text-white">
          {hovered
            ? `${hovered.players}/${hovered.maxPlayers}`
            : experience.maxPlayers > 0
              ? `${experience.maxPlayers} cap`
              : `${experience.playing.toLocaleString()}`}
        </span>
      </div>

      <svg
        ref={svgRef}
        role="img"
        aria-label={`Live server shard occupancy heatmap for ${experience.name}`}
        className="w-[184px] h-[20px] block overflow-visible"
      />

      <div className="flex items-center justify-between font-mono-tabular text-[10px] text-neutral-500">
        <span>Shard #1</span>
        <span className="text-neutral-400">
          {experience.avgPingMs ? `${experience.avgPingMs}ms avg` : 'Live'}
        </span>
        <span>#{shards.length}</span>
      </div>
    </div>
  );
}

/**
 * Multi-experience 2D D3 Matrix Heatmap across active Roblox public server shards.
 */
export function RobloxMatrixHeatmap({
  experiences,
  onSelectExperience,
}: {
  experiences: RobloxExperienceSummary[];
  onSelectExperience: (exp: RobloxExperienceSummary) => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<HoverShardInfo | null>(null);

  const matrixExperiences = useMemo(
    () => experiences.filter((e) => e.shardsPreview && e.shardsPreview.length >= 2).slice(0, 10),
    [experiences],
  );

  const onSelectRef = useRef(onSelectExperience);
  onSelectRef.current = onSelectExperience;

  useEffect(() => {
    setHovered(null);
    const svgEl = svgRef.current;
    if (!svgEl || matrixExperiences.length === 0) return;

    const colCount = 24;
    const margin = { top: 8, right: 58, bottom: 24, left: 210 };
    const rowHeight = 22;
    const innerWidth = 520;
    const innerHeight = matrixExperiences.length * rowHeight;
    const totalWidth = margin.left + innerWidth + margin.right;
    const totalHeight = margin.top + innerHeight + margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${totalWidth} ${totalHeight}`);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const slots = Array.from({ length: colCount }, (_, i) => i + 1);
    const xScale = d3
      .scaleBand<number>()
      .domain(slots)
      .range([0, innerWidth])
      .paddingInner(0.1)
      .paddingOuter(0.02);

    const yScale = d3
      .scaleBand<string>()
      .domain(matrixExperiences.map((e) => e.id))
      .range([0, innerHeight])
      .paddingInner(0.18);

    g.selectAll<SVGTextElement, RobloxExperienceSummary>('text.rbx-matrix-label')
      .data(matrixExperiences, (e) => e.id)
      .join('text')
      .attr('class', 'rbx-matrix-label')
      .attr('x', -10)
      .attr('y', (e) => (yScale(e.id) ?? 0) + yScale.bandwidth() / 2)
      .attr('dy', '0.34em')
      .attr('text-anchor', 'end')
      .attr('fill', '#e5e5e5')
      .attr('font-size', '11px')
      .attr('font-weight', '600')
      .style('cursor', 'pointer')
      .text((e) => (e.name.length > 28 ? `${e.name.slice(0, 26)}…` : e.name))
      .on('click', (_ev, e) => onSelectRef.current(e))
      .on('mouseenter', function () {
        d3.select(this).attr('fill', '#ff6b00');
      })
      .on('mouseleave', function () {
        d3.select(this).attr('fill', '#e5e5e5');
      });

    g.selectAll<SVGTextElement, RobloxExperienceSummary>('text.rbx-matrix-pop')
      .data(matrixExperiences, (e) => e.id)
      .join('text')
      .attr('class', 'rbx-matrix-pop')
      .attr('x', innerWidth + 8)
      .attr('y', (e) => (yScale(e.id) ?? 0) + yScale.bandwidth() / 2)
      .attr('dy', '0.34em')
      .attr('text-anchor', 'start')
      .attr('fill', '#a3a3a3')
      .attr('font-size', '11px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace')
      .text((e) =>
        e.playing >= 1000 ? `${(e.playing / 1000).toFixed(1)}K` : String(e.playing),
      );

    interface MatrixCell {
      experience: RobloxExperienceSummary;
      shard: RobloxShardHeatPoint;
      slot: number;
      fill: string;
    }

    const colorScale = createFillPctColorScale();
    const cells: MatrixCell[] = [];
    for (const exp of matrixExperiences) {
      for (let i = 0; i < Math.min(colCount, exp.shardsPreview?.length ?? 0); i++) {
        const shard = exp.shardsPreview![i];
        const pct = Math.min(100, (shard.players / Math.max(1, shard.maxPlayers)) * 100);
        cells.push({
          experience: exp,
          shard,
          slot: i + 1,
          fill: shard.players <= 0 ? '#14141b' : colorScale(pct),
        });
      }
    }

    g.selectAll<SVGRectElement, MatrixCell>('rect.rbx-matrix-cell')
      .data(cells)
      .join('rect')
      .attr('class', 'rbx-matrix-cell')
      .attr('x', (d) => xScale(d.slot) ?? 0)
      .attr('y', (d) => yScale(d.experience.id) ?? 0)
      .attr('width', Math.max(4, xScale.bandwidth()))
      .attr('height', Math.max(8, yScale.bandwidth()))
      .attr('rx', 2)
      .attr('fill', (d) => d.fill)
      .attr('stroke', 'rgba(255,255,255,0.08)')
      .attr('stroke-width', 0.6)
      .style('cursor', 'pointer')
      .on('click', (_ev, d) => onSelectRef.current(d.experience))
      .on('mouseenter', function (_ev, d) {
        d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1.4);
        setHovered({
          experienceName: d.experience.name,
          shardId: d.shard.shardId,
          players: d.shard.players,
          maxPlayers: d.shard.maxPlayers,
          ping: d.shard.ping,
          fps: d.shard.fps,
        });
      })
      .on('mouseleave', function () {
        d3.select(this).attr('stroke', 'rgba(255,255,255,0.08)').attr('stroke-width', 0.6);
        setHovered(null);
      });

    const tickValues = [1, 6, 12, 18, 24];
    const xAxis = d3
      .axisBottom(xScale)
      .tickValues(tickValues)
      .tickFormat((val) => `S${val}`);

    const axisG = g
      .append('g')
      .attr('transform', `translate(0,${innerHeight + 2})`)
      .call(xAxis);

    axisG.select('.domain').attr('stroke', 'rgba(255,255,255,0.2)');
    axisG.selectAll('line').attr('stroke', 'rgba(255,255,255,0.25)');
    axisG
      .selectAll('text')
      .attr('fill', '#9ca3af')
      .attr('font-size', '10px')
      .attr('font-family', 'ui-monospace, SFMono-Regular, Menlo, monospace');
  }, [matrixExperiences]);

  if (matrixExperiences.length === 0) return null;

  return (
    <section
      aria-label="Live Roblox public server shards D3 heatmap matrix"
      className="p-4 bg-[#0D0D11] border border-white/30 rounded-xl space-y-3"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-2.5 border-b border-white/15">
        <div className="space-y-0.5">
          <h2 className="font-display text-sm font-bold text-white">
            Live Public Server Shards Matrix (D3 Heatmap)
          </h2>
          <p className="text-xs text-neutral-400">
            {hovered
              ? `${hovered.experienceName} · Shard ${hovered.shardId.slice(0, 8)}… (${hovered.players}/${hovered.maxPlayers} players${
                  hovered.ping ? ` · ${hovered.ping}ms` : ''
                }${hovered.fps ? ` · ${hovered.fps} FPS` : ''})`
              : `Real-time server shard fill intensity across the top ${matrixExperiences.length} Roblox experiences — hover shards or click any row.`}
          </p>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-neutral-400 shrink-0">
          <span>Open</span>
          <div className="flex items-center gap-0.5" aria-hidden="true">
            {HEATMAP_PALETTE.map((hex) => (
              <span
                key={hex}
                className="w-3.5 h-2.5 rounded-[2px] border border-white/15"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
          <span>Full Shard</span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          ref={svgRef}
          role="img"
          aria-label="Multi-experience Roblox live public server shards heatmap matrix"
          className="w-full min-w-[640px] h-auto block"
        />
      </div>
    </section>
  );
}

/**
 * Full-width Live Public Server Shards D3 Heatmap rendered inside Roblox Experience Detail view.
 */
export function RobloxDetailShardsHeatmap({
  experienceName,
  instances,
}: {
  experienceName: string;
  instances: RobloxPublicServerInstance[];
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [hovered, setHovered] = useState<HoverShardInfo | null>(null);

  const shards = useMemo(() => toShardHeatPoints(instances, 50), [instances]);
  const stats = useMemo(() => computeServerInstancesStats(instances), [instances]);

  useEffect(() => {
    setHovered(null);
    const svgEl = svgRef.current;
    if (!svgEl || shards.length === 0) return;

    const margin = { top: 8, right: 28, bottom: 26, left: 28 };
    const innerWidth = 700;
    const innerHeight = 48;
    const totalWidth = margin.left + innerWidth + margin.right;
    const totalHeight = margin.top + innerHeight + margin.bottom;

    const svg = d3.select(svgEl);
    svg.selectAll('*').remove();
    svg.attr('viewBox', `0 0 ${totalWidth} ${totalHeight}`);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const xScale = d3
      .scaleBand<number>()
      .domain(shards.map((_, idx) => idx))
      .range([0, innerWidth])
      .paddingInner(0.14)
      .paddingOuter(0.02);

    const colorScale = createFillPctColorScale();

    g.selectAll<SVGRectElement, RobloxShardHeatPoint>('rect.rbx-detail-cell')
      .data(shards)
      .join('rect')
      .attr('class', 'rbx-detail-cell')
      .attr('x', (_d, idx) => xScale(idx) ?? 0)
      .attr('y', 0)
      .attr('width', Math.max(5, xScale.bandwidth()))
      .attr('height', innerHeight)
      .attr('rx', 3)
      .attr('fill', (d) => {
        const pct = Math.min(100, (d.players / Math.max(1, d.maxPlayers)) * 100);
        return d.players <= 0 ? '#14141b' : colorScale(pct);
      })
      .attr('stroke', (d) =>
        d.players < d.maxPlayers ? 'rgba(52,211,153,0.45)' : 'rgba(255,255,255,0.12)',
      )
      .attr('stroke-width', 0.9)
      .on('mouseenter', function (_ev, d) {
        d3.select(this).attr('stroke', '#ffffff').attr('stroke-width', 1.6);
        setHovered({
          shardId: d.shardId,
          players: d.players,
          maxPlayers: d.maxPlayers,
          ping: d.ping,
          fps: d.fps,
        });
      })
      .on('mouseleave', function (_ev, d) {
        d3.select(this)
          .attr(
            'stroke',
            d.players < d.maxPlayers ? 'rgba(52,211,153,0.45)' : 'rgba(255,255,255,0.12)',
          )
          .attr('stroke-width', 0.9);
        setHovered(null);
      });

    const stepIndices = [0, 9, 19, 29, 39, shards.length - 1].filter(
      (idx, pos, arr) => idx >= 0 && idx < shards.length && arr.indexOf(idx) === pos,
    );
    const xAxis = d3
      .axisBottom(xScale)
      .tickValues(stepIndices)
      .tickFormat((idx) => `Shard #${idx + 1}`);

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
  }, [shards]);

  if (shards.length === 0) return null;

  return (
    <section
      aria-label="Live public server shards D3 heatmap"
      className="p-5 bg-[#0D0D11] border border-white/30 rounded-xl space-y-3"
    >
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-2.5 border-b border-white/15">
        <div className="space-y-0.5">
          <h2 className="font-display text-base font-bold text-white">
            Live Public Server Shards Heatmap (D3)
          </h2>
          <p className="text-xs text-neutral-400">
            {hovered
              ? `Shard ${hovered.shardId.slice(0, 12)}… · ${hovered.players}/${hovered.maxPlayers} players${
                  hovered.ping ? ` · ${hovered.ping}ms ping` : ''
                }${hovered.fps ? ` · ${hovered.fps} FPS` : ''}`
              : `Real-time occupancy across ${shards.length} live running public shards for ${experienceName} (green border = open slots)`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs font-mono-tabular">
          <span className="text-neutral-300">
            Open Shards <strong className="text-emerald-400">{stats.openShards}</strong>
          </span>
          <span className="text-neutral-300">
            Avg Fill <strong className="text-white">{stats.avgFillPct}%</strong>
          </span>
          <span className="text-neutral-300">
            Avg Ping <strong className="text-white">{stats.avgPingMs ? `${stats.avgPingMs}ms` : '—'}</strong>
          </span>
          <span className="text-neutral-300">
            Avg FPS <strong className="text-[var(--kur-accent)]">{stats.avgFps || '—'}</strong>
          </span>
        </div>
      </div>

      <div className="w-full overflow-x-auto">
        <svg
          ref={svgRef}
          role="img"
          aria-label={`Live public server shards D3 heatmap for ${experienceName}`}
          className="w-full min-w-[540px] h-auto block"
        />
      </div>
    </section>
  );
}
