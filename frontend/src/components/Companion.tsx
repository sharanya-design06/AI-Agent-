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

/** Eye + mouth shapes per action to give the blob expression. */
function Face({ action }: { action: CompanionAction }) {
  const sleepy = action === 'rest'
  const happy = ['greet', 'celebrate', 'encourage'].includes(action)
  const soft = ['comfort', 'guide_breathing'].includes(action)

  return (
    <g>
      {sleepy ? (
        <>
          <path d="M70 92 q10 8 20 0" stroke="#41297e" strokeWidth="5" fill="none" strokeLinecap="round" />
          <path d="M110 92 q10 8 20 0" stroke="#41297e" strokeWidth="5" fill="none" strokeLinecap="round" />
        </>
      ) : (
        <>
          <circle cx="80" cy="92" r="7.5" fill="#41297e" />
          <circle cx="120" cy="92" r="7.5" fill="#41297e" />
          <circle cx="82.5" cy="89.5" r="2.5" fill="#fff" />
          <circle cx="122.5" cy="89.5" r="2.5" fill="#fff" />
        </>
      )}
      {/* blush */}
      <ellipse cx="66" cy="106" rx="8" ry="5" fill="#f3a6c0" opacity=".7" />
      <ellipse cx="134" cy="106" rx="8" ry="5" fill="#f3a6c0" opacity=".7" />
      {/* mouth */}
      {happy ? (
        <path d="M86 112 q14 14 28 0" stroke="#41297e" strokeWidth="5" fill="none" strokeLinecap="round" />
      ) : soft ? (
        <path d="M90 114 q10 7 20 0" stroke="#41297e" strokeWidth="5" fill="none" strokeLinecap="round" />
      ) : action === 'think' ? (
        <circle cx="100" cy="116" r="5" fill="#41297e" />
      ) : (
        <path d="M92 114 q8 5 16 0" stroke="#41297e" strokeWidth="5" fill="none" strokeLinecap="round" />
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
      <div className={`maxi-${action}`} style={{ width: size, height: size }}>
        <svg viewBox="0 0 200 200" width={size} height={size} role="img" aria-label={STATUS[action]}>
          <defs>
            <linearGradient id="maxiBody" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#9d85f5" />
              <stop offset="100%" stopColor="#6f45dd" />
            </linearGradient>
          </defs>
          {/* soft shadow */}
          <ellipse cx="100" cy="178" rx="52" ry="10" fill="#41297e" opacity=".12" />
          {/* body blob */}
          <path
            d="M100 22c38 0 66 26 66 64 0 42-26 72-66 72s-66-30-66-72c0-38 28-64 66-64z"
            fill="url(#maxiBody)"
          />
          {/* antenna */}
          <line x1="100" y1="22" x2="100" y2="8" stroke="#6f45dd" strokeWidth="5" strokeLinecap="round" />
          <circle cx="100" cy="6" r="7" fill="#2abfae" />
          {/* belly glow */}
          <ellipse cx="100" cy="128" rx="34" ry="22" fill="#ebe7ff" opacity=".55" />
          <Face action={action} />
          {/* little arms */}
          <path d="M38 110 q-12 6 -8 18" stroke="#6f45dd" strokeWidth="9" fill="none" strokeLinecap="round" />
          <path d="M162 110 q12 6 8 18" stroke="#6f45dd" strokeWidth="9" fill="none" strokeLinecap="round" />
          {action === 'celebrate' && (
            <g fill="#2abfae">
              <circle cx="30" cy="40" r="4" />
              <circle cx="172" cy="34" r="4" fill="#f3a6c0" />
              <circle cx="158" cy="62" r="3" fill="#815fec" />
              <circle cx="42" cy="66" r="3" fill="#f3a6c0" />
            </g>
          )}
          {action === 'rest' && (
            <text x="150" y="40" fontSize="22" fill="#41297e" opacity=".6" fontFamily="inherit">z z</text>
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
