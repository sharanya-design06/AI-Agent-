import type { CompanionAction } from '../types'

const STATUS: Record<CompanionAction, string> = {
  idle: 'Maxi is here with you',
  greet: 'Maxi says hi!',
  listen: 'Maxi is listening',
  think: 'Maxi is thinking…',
  comfort: 'Maxi is here for you',
  encourage: 'Maxi is cheering you on',
  celebrate: 'Maxi is celebrating with you!',
  guide_breathing: 'Maxi is breathing with you',
  rest: 'Maxi is resting nearby',
}

/** Expressive face that changes with the action. */
function Face({ action }: { action: CompanionAction }) {
  const sleepy = action === 'rest'
  const happy = ['greet', 'celebrate', 'encourage'].includes(action)
  const soft = ['comfort', 'guide_breathing'].includes(action)

  return (
    <g>
      {sleepy ? (
        <>
          <path d="M80 56 q7 6 14 0" stroke="#4b4660" strokeWidth="4" fill="none" strokeLinecap="round" />
          <path d="M106 56 q7 6 14 0" stroke="#4b4660" strokeWidth="4" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <ellipse cx="87" cy="56" rx="5.5" ry="7.5" fill="#3b3650" />
          <ellipse cx="113" cy="56" rx="5.5" ry="7.5" fill="#3b3650" />
          <circle cx="89" cy="53" r="2.2" fill="#fff" />
          <circle cx="115" cy="53" r="2.2" fill="#fff" />
        </>
      )}
      {/* blush */}
      <ellipse cx="74" cy="66" rx="7" ry="4.5" fill="#f6b8cb" opacity=".8" />
      <ellipse cx="126" cy="66" rx="7" ry="4.5" fill="#f6b8cb" opacity=".8" />
      {/* mouth */}
      {happy ? (
        <path d="M89 70 q11 11 22 0" stroke="#4b4660" strokeWidth="4" fill="none" strokeLinecap="round" />
      ) : soft ? (
        <path d="M92 72 q8 6 16 0" stroke="#4b4660" strokeWidth="4" fill="none" strokeLinecap="round" />
      ) : action === 'think' ? (
        <circle cx="100" cy="73" r="4" fill="#4b4660" />
      ) : (
        <path d="M94 72 q6 4 12 0" stroke="#4b4660" strokeWidth="4" fill="none" strokeLinecap="round" />
      )}
    </g>
  )
}

export default function Companion({
  action = 'idle',
  size = 160,
  showStatus = true,
}: {
  action?: CompanionAction
  size?: number
  showStatus?: boolean
}) {
  return (
    <figure className="flex flex-col items-center gap-2">
      <div className={`maxi-${action}`} style={{ width: size, height: size * 1.15 }}>
        <svg viewBox="0 0 200 230" width={size} height={size * 1.15} role="img" aria-label={STATUS[action]}>
          <defs>
            {/* soft vinyl body lighting – highlight upper-left, shaded edges */}
            <radialGradient id="mxBody" cx="36%" cy="24%" r="85%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="55%" stopColor="#f7f5fc" />
              <stop offset="85%" stopColor="#e7e3f3" />
              <stop offset="100%" stopColor="#d6d0e9" />
            </radialGradient>
            <radialGradient id="mxLimb" cx="35%" cy="25%" r="90%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="70%" stopColor="#efecf8" />
              <stop offset="100%" stopColor="#d9d3eb" />
            </radialGradient>
            <radialGradient id="mxGlow" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#7de8da" />
              <stop offset="60%" stopColor="#2abfae" />
              <stop offset="100%" stopColor="#11a294" />
            </radialGradient>
            <filter id="mxBlur" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur stdDeviation="4" />
            </filter>
          </defs>

          {/* ground shadow */}
          <ellipse cx="100" cy="219" rx="54" ry="9" fill="#41297e" opacity=".14" filter="url(#mxBlur)" />

          {/* feet */}
          <ellipse cx="78" cy="204" rx="17" ry="13" fill="url(#mxLimb)" stroke="#d9d3eb" strokeWidth="1.5" />
          <ellipse cx="122" cy="204" rx="17" ry="13" fill="url(#mxLimb)" stroke="#d9d3eb" strokeWidth="1.5" />

          {/* arms */}
          <g className="maxi-arm-left">
            <rect x="30" y="116" width="26" height="62" rx="13" fill="url(#mxLimb)" stroke="#d9d3eb" strokeWidth="1.5" transform="rotate(7 43 147)" />
          </g>
          <g className="maxi-arm-right">
            <rect x="144" y="116" width="26" height="62" rx="13" fill="url(#mxLimb)" stroke="#d9d3eb" strokeWidth="1.5" transform="rotate(-7 157 147)" />
          </g>

          {/* body */}
          <path
            d="M100 90 c35 0 56 25 56 60 0 37 -23 61 -56 61 s-56 -24 -56 -61 c0 -35 21 -60 56 -60 z"
            fill="url(#mxBody)"
            stroke="#d9d3eb"
            strokeWidth="1.5"
          />
          {/* glossy highlight on the belly */}
          <ellipse cx="80" cy="124" rx="24" ry="16" fill="#ffffff" opacity=".55" filter="url(#mxBlur)" />

          {/* glowing heart-light */}
          <circle cx="100" cy="142" r="11" fill="#fff" opacity=".9" />
          <circle cx="100" cy="142" r="8" fill="url(#mxGlow)" className="maxi-heart" />

          {/* head */}
          <ellipse cx="100" cy="59" rx="36" ry="34" fill="url(#mxBody)" stroke="#d9d3eb" strokeWidth="1.5" />
          <ellipse cx="86" cy="42" rx="14" ry="9" fill="#ffffff" opacity=".65" filter="url(#mxBlur)" />

          {/* antenna – Maxi's signature */}
          <line x1="100" y1="27" x2="100" y2="13" stroke="#c9c2e2" strokeWidth="4.5" strokeLinecap="round" />
          <circle cx="100" cy="10" r="6.5" fill="url(#mxGlow)" className="maxi-heart" />

          <Face action={action} />

          {action === 'celebrate' && (
            <g>
              <circle cx="28" cy="38" r="4" fill="#2abfae" />
              <circle cx="174" cy="30" r="4" fill="#f6b8cb" />
              <circle cx="160" cy="64" r="3" fill="#815fec" />
              <circle cx="38" cy="70" r="3" fill="#f6b8cb" />
              <circle cx="146" cy="14" r="3" fill="#2abfae" />
            </g>
          )}
          {action === 'rest' && (
            <text x="146" y="34" fontSize="20" fill="#41297e" opacity=".5" fontFamily="inherit">z z</text>
          )}
        </svg>
      </div>
      {showStatus && (
        <figcaption aria-live="polite" className="text-sm font-bold text-maxi-700">
          {STATUS[action]}
        </figcaption>
      )}
    </figure>
  )
}
