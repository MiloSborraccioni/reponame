import { useId, useMemo } from 'react'
import { historyTrace, type MacroSeries } from './macroHistory'
import './bceRelief.css'

type Dot = ReturnType<typeof historyTrace>['dots'][number]
const pigments = ['#69ffda', '#51e0ff', '#70acff', '#b0a3ff', '#60c9ed', '#7f9dff']

function code({ key, unit, name }: MacroSeries) {
  if (key.startsWith('FM/')) return 'BCE'
  if (key.startsWith('YC/')) return 'AAA'
  if (key.startsWith('HICP/')) return 'IPCA'
  return unit === '%' ? name : unit
}

export function reliefLayers(items: MacroSeries[], selected: MacroSeries) {
  // Each ridge has its own observation cadence and range. Only the front
  // ridge uses the date cursor; shifting the viewpoint never shifts its x.
  return [selected, ...items.filter((item) => item !== selected)].map((item, i) => {
    const depth = i / Math.max(1, items.length - 1)
    return {
      item,
      label: code(item),
      color: pigments[i % pigments.length],
      depth,
      labelY: 91 - 82 * depth,
      top: 54 * (1 - depth),
      width: 1 - 0.32 * depth,
      height: 0.42 - 0.15 * depth,
      ...historyTrace(item),
    }
  })
}

type Layers = ReturnType<typeof reliefLayers>

export function RidgeKeys({ layers, choose }: { layers: Layers; choose: (key: string) => void }) {
  return (
    <div className="bce-keys" role="group" aria-label="Porta una serie in primo piano">
      {layers
        .slice()
        .reverse()
        .map(({ item, label, color, labelY, depth }) => (
          <button
            key={item.key}
            title={item.name}
            aria-label={`${label} · ${item.name}`}
            aria-pressed={!depth}
            style={{ top: `${labelY}%`, color }}
            onClick={() => choose(item.key)}
          >
            {label}
          </button>
        ))}
    </div>
  )
}

export function Relief({ layers, current, anchor }: { layers: Layers; current: Dot; anchor: Dot | null }) {
  const id = useId()
  const front = layers[0]
  const y = (dot: Dot) => `${front.top + dot.y * front.height}%`
  // Keep the ridges static during playback. Only their depth-dependent
  // parallax and the needle move as the user travels through the series.
  const ridges = useMemo(
    () =>
      layers
        .slice()
        .reverse()
        .map(({ color, depth, item, path, dots, width, height, top, labelY }, i) => {
          const key = `${id}-${i}`
          const tip = dots.at(-1)!
          const tipY = top + height * tip.y
          const tipX = width * tip.x
          return (
            <g key={item.key} className="bce-ridge" style={{ translate: `calc(var(--pan) * ${depth}) 0` }}>
              <defs>
                <linearGradient id={key} gradientUnits="userSpaceOnUse" x2="0" y2="100">
                  <stop stopColor={color} stopOpacity=".8" />
                  <stop offset=".55" stopColor={color} stopOpacity=".27" />
                  <stop offset="1" stopColor="#0c5780" stopOpacity=".04" />
                </linearGradient>
                <path id={`${key}-edge`} d={path} vectorEffect="non-scaling-stroke" />
              </defs>
              <g transform={`translate(0 ${top}) scale(${width} ${height})`}>
                {dots.length > 1 && (
                  <>
                    <path d={`${path}V100H0Z`} fill="#061622" fillOpacity=".86" />
                    <path d={`${path}V100H0Z`} fill={`url(#${key})`} />
                    <g fill="none" stroke={color} opacity=".23" strokeWidth=".65">
                      {[0.07, 0.16, 0.28, 0.44, 0.64, 0.86].map((t) => (
                        <use
                          key={t}
                          href={`#${key}-edge`}
                          transform={`translate(0 ${t * 100}) scale(1 ${1 - t})`}
                        />
                      ))}
                    </g>
                  </>
                )}
                <path
                  d={dots.map(({ x, y }) => `M${x} ${y}V100`).join('')}
                  stroke={color}
                  strokeWidth=".6"
                  opacity=".24"
                  vectorEffect="non-scaling-stroke"
                />
                <g stroke={color} fill="none">
                  <use href={`#${key}-edge`} strokeWidth={depth ? 4 : 7} opacity=".14" />
                  <use href={`#${key}-edge`} strokeWidth={depth ? 1.3 : 2.3} />
                </g>
              </g>
              <path
                d={`M${tipX} ${tipY}h2L${104 - 26 * depth} ${labelY}H104`}
                fill="none"
                stroke={color}
                strokeWidth="1"
                strokeDasharray="2 3"
                vectorEffect="non-scaling-stroke"
                opacity=".64"
              />
              <path
                d={`M${tipX} ${tipY}h0`}
                stroke={color}
                strokeLinecap="round"
                strokeWidth="4.5"
                vectorEffect="non-scaling-stroke"
              />
            </g>
          )
        }),
    [id, layers],
  )
  return (
    <>
      <svg
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        aria-hidden="true"
        style={{ '--pan': `${26 - 0.19 * current.x}%` } as React.CSSProperties}
      >
        <path
          d="M0 96H100L78 25H20ZM10 96L26 25M20 96L32 25M30 96L38 25M40 96L44 25M50 96L50 25M60 96L56 25M70 96L62 25M80 96L68 25M90 96L74 25"
          fill="none"
          stroke="#4a98be"
          strokeWidth="1"
          vectorEffect="non-scaling-stroke"
          opacity=".36"
        />
        {ridges}
      </svg>
      {anchor && (
        <div className="ms-anchor" style={{ left: `${anchor.x}%` }}>
          <i style={{ top: y(anchor) }} />
        </div>
      )}
      <div className="ms-needle" style={{ left: `${current.x}%` }} />
      <div className="ms-target" style={{ left: `${current.x}%`, top: y(current) }} />
    </>
  )
}
