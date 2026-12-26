export function GymLoader({ inline = false }: { inline?: boolean }) {
  return (
    <div
      data-gym-loader=""
      role="status"
      aria-live="polite"
      className={
        inline
          ? "gym-loader min-h-40"
          : "gym-loader fixed inset-0 z-[80] bg-canvas/90"
      }
    >
      <svg width="88" height="88" viewBox="0 0 156 154" aria-hidden="true">
        <path fill="#172C23" d="M57 75h42l-1 61H85l-7-42-7 42H58Z" />
        <path
          fill="#34654A"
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
          fill="#183D2D"
          d="m68 32-13 6-3 13 6 7-2 22q23 6 44 0l-2-22 6-7-3-13-13-6q-9 14-20 0"
        />
        <path fill="#C5A46C" d="M65 73q11 2 27-5l-1 6q-15 4-26-1" />
        <path fill="#ad5e40" d="M71 25v10q7 9 14 0V25Z" />
        <rect x="65" y="9" width="26" height="23" rx="11" fill="#de976a" />
        <path d="M65 24Q56 2 78 3q15 0 13 19l-5-9q-8 5-16 2Z" fill="#172C23" />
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
            <g transform="rotate(-32 48 70)">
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
                  fill="#172C23"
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
                      fill="#183D2D"
                    />
                    <rect
                      x={x + 1}
                      y="-9"
                      width="3"
                      height="16"
                      rx="1"
                      fill="#34654A"
                    />
                  </g>
                ))}
              </g>
            </g>
          </g>
        ))}
      </svg>
      <span>Loading your workspace…</span>
    </div>
  );
}
