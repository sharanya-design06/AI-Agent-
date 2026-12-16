/** Tiny dependency-free SVG charts for mood trends and admin cards. */

export function LineChart({
  points,
  height = 140,
  label,
  min = 1,
  max = 5,
}: {
  points: { x: string; y: number }[]
  height?: number
  label: string
  min?: number
  max?: number
}) {
  if (points.length === 0) return null
  const w = 600
  const pad = 14
  const stepX = (w - pad * 2) / Math.max(points.length - 1, 1)
  const toY = (v: number) => height - pad - ((v - min) / (max - min)) * (height - pad * 2)
  const d = points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${pad + i * stepX} ${toY(p.y)}`).join(' ')
  const area = `${d} L ${pad + (points.length - 1) * stepX} ${height - pad} L ${pad} ${height - pad} Z`

  return (
    <svg viewBox={`0 0 ${w} ${height}`} role="img" aria-label={label} className="w-full">
      {[1, 2, 3, 4, 5].map((v) => (
        <line
          key={v}
          x1={pad}
          x2={w - pad}
          y1={toY(v)}
          y2={toY(v)}
          stroke="#ebe7ff"
          strokeWidth="1.5"
        />
      ))}
      <path d={area} fill="#ebe7ff" opacity=".6" />
      <path
        d={d}
        fill="none"
        stroke="#6f45dd"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {points.map((p, i) => (
        <circle key={i} cx={pad + i * stepX} cy={toY(p.y)} r="4" fill="#6f45dd">
          <title>{`${p.x}: ${p.y.toFixed(1)}`}</title>
        </circle>
      ))}
    </svg>
  )
}

export function BarChart({
  bars,
  height = 140,
  label,
  color = '#2abfae',
}: {
  bars: { x: string; y: number }[]
  height?: number
  label: string
  color?: string
}) {
  const w = 600
  const pad = 14
  const maxY = Math.max(...bars.map((b) => b.y), 1)
  const bw = (w - pad * 2) / bars.length

  return (
    <svg viewBox={`0 0 ${w} ${height + 22}`} role="img" aria-label={label} className="w-full">
      {bars.map((b, i) => {
        const h = (b.y / maxY) * (height - pad * 2)
        return (
          <g key={i}>
            <rect
              x={pad + i * bw + bw * 0.15}
              y={height - pad - h}
              width={bw * 0.7}
              height={Math.max(h, 2)}
              rx="6"
              fill={color}
            >
              <title>{`${b.x}: ${b.y}`}</title>
            </rect>
            <text
              x={pad + i * bw + bw / 2}
              y={height + 12}
              textAnchor="middle"
              fontSize="13"
              fill="#2d2a3e"
              opacity=".6"
            >
              {b.x}
            </text>
          </g>
        )
      })}
    </svg>
  )
}
