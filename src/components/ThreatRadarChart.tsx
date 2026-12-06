import { useMemo } from 'react';
import {
  PolarAngleAxis,
  PolarGrid,
  PolarRadiusAxis,
  Radar,
  RadarChart,
  ResponsiveContainer,
  Tooltip,
} from 'recharts';
import {
  computeThreatRadarData,
  isSocialPlatform,
  type ThreatRadarPoint,
} from '../utils/accountForensics';
import type { AccountDossier } from '../types/account';

interface ThreatRadarChartProps {
  dossier: AccountDossier;
}

interface CustomTooltipProps {
  active?: boolean;
  payload?: Array<{ payload?: ThreatRadarPoint }>;
}

function RadarTooltip({ active, payload }: CustomTooltipProps) {
  const point = payload?.[0]?.payload;
  if (!active || !point) return null;

  return (
    <div className="px-3 py-2 bg-[#070709] border border-white/60 rounded-lg shadow-xl text-xs max-w-[220px]">
      <div className="flex items-center justify-between gap-4 font-semibold text-white">
        <span>{point.factor}</span>
        <span className="font-mono-tabular text-[var(--kur-accent)]">{point.risk}/100</span>
      </div>
      <div className="mt-1 text-neutral-300">{point.detail}</div>
    </div>
  );
}

export function ThreatRadarChart({ dossier }: ThreatRadarChartProps) {
  const data = useMemo(() => computeThreatRadarData(dossier), [dossier]);

  const strokeColor =
    dossier.forensics.level === 'High Risk'
      ? '#f87171'
      : dossier.forensics.level === 'Watchlist'
        ? '#fbbf24'
        : '#34d399';

  const isSocial = isSocialPlatform(dossier.platform);

  return (
    <div
      data-testid="threat-radar-chart"
      className="mt-4 p-3.5 bg-[#070709] border border-white/25 rounded-xl"
    >
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-xs font-semibold text-white">
          {isSocial ? 'Scam Rate Vector Radar' : 'Threat Vector Radar'}
        </span>
        <span className="text-[11px] text-neutral-400 font-mono-tabular">
          0 = Safe · 100 = Critical
        </span>
      </div>

      <div className="w-full h-[230px] min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <RadarChart cx="50%" cy="50%" outerRadius="72%" data={data}>
            <PolarGrid stroke="rgba(255, 255, 255, 0.16)" />
            <PolarAngleAxis
              dataKey="factor"
              tick={{ fill: '#d4d4d8', fontSize: 11, fontWeight: 500 }}
            />
            <PolarRadiusAxis
              angle={30}
              domain={[0, 100]}
              tick={false}
              axisLine={false}
            />
            <Tooltip content={<RadarTooltip />} />
            <Radar
              name={isSocial ? 'Scam Rate' : 'Threat Exposure'}
              dataKey="risk"
              stroke={strokeColor}
              strokeWidth={2}
              fill={strokeColor}
              fillOpacity={0.28}
              isAnimationActive={false}
            />
          </RadarChart>
        </ResponsiveContainer>
      </div>

      <div className="mt-2 pt-2 border-t border-white/10 grid grid-cols-3 gap-x-3 gap-y-1.5 text-[11px]">
        {data.map((item) => (
          <div key={item.factor} className="flex items-center justify-between gap-1.5 min-w-0">
            <span className="text-neutral-400 truncate">{item.factor}</span>
            <span
              className={`font-mono-tabular font-semibold shrink-0 ${
                item.risk >= 55
                  ? 'text-red-400'
                  : item.risk >= 25
                    ? 'text-amber-400'
                    : 'text-emerald-400'
              }`}
            >
              {item.risk}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
