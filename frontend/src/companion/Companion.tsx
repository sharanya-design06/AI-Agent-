import type { CompanionAction } from '../types'
import { useEffect } from 'react'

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

/** Minimal clay-style face: dot eyes that blink, subtle mouth/blush only when emoting. */
function Face({ action }: { action: CompanionAction }) {
  const sleepy = action === 'rest'
  const happy = ['greet', 'celebrate', 'encourage'].includes(action)
  const soft = ['comfort', 'guide_breathing'].includes(action)
  const emoting = happy || soft

  return (
    <g>
      {sleepy ? (
        <>
          <path
            d="M86 47 q5 4.5 10 0"
            stroke="#3b3650"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
          <path
            d="M104 47 q5 4.5 10 0"
            stroke="#3b3650"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
        </>
      ) : (
        <g className="mx-eyes">
          <g className="mx-pupils">
            <circle cx="91" cy="47" r="3.6" fill="#2e2a3d" />
            <circle cx="109" cy="47" r="3.6" fill="#2e2a3d" />
            <circle cx="92.3" cy="45.7" r="1.1" fill="#fff" opacity=".9" />
            <circle cx="110.3" cy="45.7" r="1.1" fill="#fff" opacity=".9" />
          </g>
        </g>
      )}
      {emoting && (
        <>
          <ellipse cx="81" cy="54" rx="4.5" ry="2.8" fill="#f2bccb" opacity=".55" />
          <ellipse cx="119" cy="54" rx="4.5" ry="2.8" fill="#f2bccb" opacity=".55" />
        </>
      )}
      {happy ? (
        <path
          d="M94 55 q6 5.5 12 0"
          stroke="#3b3650"
          strokeWidth="2.8"
          fill="none"
          strokeLinecap="round"
        />
      ) : soft ? (
        <path
          d="M96 56 q4 3 8 0"
          stroke="#3b3650"
          strokeWidth="2.6"
          fill="none"
          strokeLinecap="round"
        />
      ) : action === 'think' ? (
        <circle cx="100" cy="57" r="2.4" fill="#3b3650" opacity=".85" />
      ) : null}
    </g>
  )
}

export default function Companion({
  action = 'idle',
  size = 160,
  showStatus = true,
  muted = false,
}: {
  action?: CompanionAction
  size?: number
  showStatus?: boolean
  muted?: boolean
}) {
  useEffect(() => {
    if (muted || action === 'idle' || !('speechSynthesis' in window)) return
    const utterance = new SpeechSynthesisUtterance(STATUS[action])
    utterance.rate = 0.95
    utterance.pitch = 1.05
    utterance.volume = 0.65
    window.speechSynthesis.cancel()
    window.speechSynthesis.speak(utterance)
    return () => window.speechSynthesis.cancel()
  }, [action, muted])

  return (
    <figure className="flex flex-col items-center gap-2">
      <div className={`mx-stage maxi-${action}`} style={{ width: size, height: size * 1.2 }}>
        <svg
          viewBox="0 0 200 240"
          width={size}
          height={size * 1.2}
          role="img"
          aria-label={STATUS[action]}
        >
          <defs>
            {/* matte clay lighting: bright top-left, cool grey falloff */}
            <radialGradient id="mxBody" cx="38%" cy="22%" r="88%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="45%" stopColor="#f8f6f8" />
              <stop offset="78%" stopColor="#eae6ec" />
              <stop offset="100%" stopColor="#d8d2dc" />
            </radialGradient>
            <radialGradient id="mxHead" cx="40%" cy="25%" r="85%">
              <stop offset="0%" stopColor="#ffffff" />
              <stop offset="60%" stopColor="#f5f2f6" />
              <stop offset="100%" stopColor="#ddd7e0" />
            </radialGradient>
            <radialGradient id="mxLimb" cx="35%" cy="20%" r="95%">
              <stop offset="0%" stopColor="#fdfcfd" />
              <stop offset="65%" stopColor="#f0edf2" />
              <stop offset="100%" stopColor="#d5cfd9" />
            </radialGradient>
            {/* ambient-occlusion style contact shading */}
            <linearGradient id="mxFloor" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#efebf1" stopOpacity="0" />
              <stop offset="100%" stopColor="#b9b2c0" stopOpacity=".55" />
            </linearGradient>
            <radialGradient id="mxGlow" cx="50%" cy="42%" r="60%">
              <stop offset="0%" stopColor="#8aeadd" />
              <stop offset="65%" stopColor="#2abfae" />
              <stop offset="100%" stopColor="#0d9a8b" />
            </radialGradient>
            <filter id="mxSoft" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="5" />
            </filter>
            <filter id="mxSoft2" x="-60%" y="-60%" width="220%" height="220%">
              <feGaussianBlur stdDeviation="2.2" />
            </filter>
          </defs>

          {/* ground shadow */}
          <ellipse
            className="mx-shadow"
            cx="100"
            cy="227"
            rx="56"
            ry="9"
            fill="#5a4b7a"
            opacity=".22"
            filter="url(#mxSoft)"
          />

          {/* arms – soft capsules hugging the body */}
          <g className="mx-armL">
            <path
              d="M48 96 c-14 6 -22 26 -20 52 2 24 10 36 20 34 10 -2 14 -16 13 -44 -1 -26 -4 -46 -13 -42 z"
              fill="url(#mxLimb)"
            />
          </g>
          <g className="mx-armR">
            <path
              d="M152 96 c14 6 22 26 20 52 -2 24 -10 36 -20 34 -10 -2 -14 -16 -13 -44 1 -26 4 -46 13 -42 z"
              fill="url(#mxLimb)"
            />
          </g>

          {/* body – wide pear */}
          <g className="mx-body">
            <path
              d="M100 62 c-30 0 -56 28 -61 76 -4.5 44 24 80 61 80 s65.5 -36 61 -80 c-5 -48 -31 -76 -61 -76 z"
              fill="url(#mxBody)"
            />
            {/* bottom contact occlusion */}
            <path
              d="M46 170 c4 32 26 48 54 48 s50 -16 54 -48 c-8 30 -28 42 -54 42 s-46 -12 -54 -42 z"
              fill="url(#mxFloor)"
              opacity=".5"
              filter="url(#mxSoft2)"
            />
            {/* glossy highlight */}
            <ellipse
              cx="76"
              cy="104"
              rx="22"
              ry="26"
              fill="#ffffff"
              opacity=".5"
              filter="url(#mxSoft)"
            />
            {/* heart-light */}
            <circle cx="100" cy="98" r="7.5" fill="url(#mxGlow)" className="mx-heart" />
            <circle
              cx="100"
              cy="98"
              r="11"
              fill="none"
              stroke="#2abfae"
              strokeWidth="1"
              opacity=".25"
              className="mx-heart"
            />
          </g>

          {/* feet – stubby, peeking out in front of the body */}
          <g className="mx-feet">
            <ellipse
              cx="80"
              cy="222"
              rx="13"
              ry="4.5"
              fill="#b9b2c0"
              opacity=".45"
              filter="url(#mxSoft2)"
            />
            <ellipse
              cx="120"
              cy="222"
              rx="13"
              ry="4.5"
              fill="#b9b2c0"
              opacity=".45"
              filter="url(#mxSoft2)"
            />
            <ellipse cx="80" cy="212" rx="15" ry="11" fill="url(#mxLimb)" />
            <ellipse cx="120" cy="212" rx="15" ry="11" fill="url(#mxLimb)" />
          </g>

          {/* head – small, sitting flush on the body */}
          <g className="mx-head">
            <ellipse cx="100" cy="46" rx="27" ry="21" fill="url(#mxHead)" />
            <ellipse
              cx="90"
              cy="36"
              rx="11"
              ry="6"
              fill="#ffffff"
              opacity=".6"
              filter="url(#mxSoft2)"
            />
            {/* neck crease shadow */}
            <path
              d="M76 60 q24 10 48 0"
              stroke="#c9c2d2"
              strokeWidth="2"
              fill="none"
              opacity=".5"
              filter="url(#mxSoft2)"
            />
            <Face action={action} />
          </g>

          {action === 'celebrate' && (
            <g className="mx-confetti">
              <circle cx="30" cy="34" r="4" fill="#2abfae" />
              <circle cx="172" cy="26" r="4" fill="#f2bccb" />
              <circle cx="158" cy="58" r="3" fill="#815fec" />
              <circle cx="40" cy="64" r="3" fill="#f2bccb" />
              <circle cx="142" cy="12" r="3" fill="#2abfae" />
            </g>
          )}
          {action === 'rest' && (
            <text x="140" y="26" fontSize="18" fill="#41297e" opacity=".45" fontFamily="inherit">
              z z
            </text>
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
