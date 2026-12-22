/** All motion is local to the elbow joints and the shadow. */
export function GymLoader({ inline = false }: { inline?: boolean }) {
  return (
    <div
      data-gym-loader=""
      role="status"
      aria-live="polite"
      className={
        inline
          ? "gym-loader min-h-64"
          : "gym-loader fixed inset-0 z-[80] bg-canvas/85 backdrop-blur-sm"
      }
    >
      <svg width="154" height="152" viewBox="0 0 156 154" aria-hidden="true">
        <ellipse
          className="lift-shadow"
          cx="78"
          cy="143"
          rx="45"
          ry="4"
          fill="#1b4332"
          opacity=".14"
        />
        <path fill="#14181F" d="M57 75h42l-1 61H85l-7-42-7 42H58Z" />
        <path
          fill="#2d6a4f"
          d="M58 132h13l1 10H48q-2-5 10-10m27 0h13q12 5 10 10H84Z"
        />
        <path
          d="M59 43Q50 44 48 70M97 43q9 1 11 27"
          fill="none"
          stroke="#C67A50"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <path
          fill="#1B4332"
          d="m68 32-13 6-3 13 6 7-2 22q23 6 44 0l-2-22 6-7-3-13-13-6q-9 14-20 0"
        />
        <path fill="#9fd2ab" d="M65 73q11 2 27-5l-1 6q-15 4-26-1" />
        <path fill="#ad5e40" d="M71 25v10q7 9 14 0V25Z" />
        <rect x="65" y="9" width="26" height="23" rx="11" fill="#de976a" />
        <path d="M65 24Q56 2 78 3q15 0 13 19l-5-9q-8 5-16 2Z" fill="#14181f" />
        <path
          d="M72 21h1m10 0h1m-9 5q3 2 6 0"
          stroke="#40261f"
          strokeLinecap="round"
          strokeWidth="1.7"
          fill="none"
        />
        {[false, true].map((mirror) => (
          <g
            key={String(mirror)}
            transform={mirror ? "translate(156 0) scale(-1 1)" : undefined}
          >
            <g className="lift-arm">
              <path
                d="M48 70 23 53"
                stroke="#de976a"
                strokeWidth="11"
                strokeLinecap="round"
              />
              <g transform="translate(23 53) rotate(-16)">
                <rect
                  x="-15"
                  y="-2"
                  width="30"
                  height="5"
                  rx="2"
                  fill="#14181f"
                />
                <rect
                  x="-6"
                  y="-6"
                  width="12"
                  height="12"
                  rx="5"
                  fill="#de976a"
                />
                {[-16, 8].map((x) => (
                  <g key={x}>
                    <rect
                      x={x}
                      y="-11"
                      width="8"
                      height="22"
                      rx="3"
                      fill="#1b4332"
                    />
                    <rect
                      x={x + 1}
                      y="-9"
                      width="3"
                      height="16"
                      rx="1"
                      fill="#2d6a4f"
                    />
                  </g>
                ))}
              </g>
            </g>
          </g>
        ))}
      </svg>
      <span>Getting your workspace ready...</span>
    </div>
  );
}
