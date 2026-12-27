interface TitleOverlayProps {
  onStart: () => void;
}

export function TitleOverlay({ onStart }: TitleOverlayProps) {
  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none"
      style={{
        background:
          'linear-gradient(180deg, rgba(16,28,38,0.42) 0%, rgba(16,28,38,0.06) 40%, rgba(12,20,26,0.48) 100%)',
      }}
    >
      {/* Top quiet emblem spacer */}
      <div className="pt-10 [@media(max-height:500px)]:pt-4 px-6 flex justify-center">
        <div
          className="flex items-center gap-3 text-white/90"
          style={{ textShadow: '0 2px 12px rgba(0,0,0,0.45)' }}
        >
          {/* Minimal bespoke Swiss cross + mountain crest SVG */}
          <svg
            width="28"
            height="28"
            viewBox="0 0 32 32"
            fill="none"
            aria-hidden="true"
          >
            <path
              d="M4 24L13.5 8L18.5 16L22 11L28 24H4Z"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinejoin="round"
            />
            <path
              d="M11 12.2L13.5 8L16 12.2L13.5 10.8L11 12.2Z"
              fill="currentColor"
            />
            <rect x="24" y="4" width="6" height="6" rx="1" fill="#c9312e" />
            <path d="M27 5.2V8.8M25.2 7H28.8" stroke="#f8f6f0" strokeWidth="1.2" />
          </svg>
          <span className="text-xs tracking-[0.28em] uppercase text-white/90">
            Swiss Alps · Bernese Oberland
          </span>
        </div>
      </div>

      {/* Center-lower lockup anchored cleanly so sweeping peaks & lake fill upper canvas */}
      <div className="flex flex-col items-center text-center px-6 pb-8 [@media(max-height:500px)]:pb-5 pointer-events-auto">
        <h1
          className="font-display font-semibold text-white tracking-[0.16em]"
          style={{
            fontSize: 'clamp(2.8rem, 8.2vw, 6.2rem)',
            lineHeight: 0.96,
            textShadow: '0 4px 28px rgba(8,16,24,0.55)',
          }}
        >
          HELVETIA
        </h1>

        <p
          className="mt-3 text-sm sm:text-base text-white/90 max-w-md"
          style={{ textShadow: '0 2px 12px rgba(8,16,24,0.65)' }}
        >
          Explore open alpine meadows, crystal glacial lakes, timber chalets, and towering snow peaks.
        </p>

        <div className="mt-8 [@media(max-height:500px)]:mt-4 flex items-center gap-4">
          <button
            type="button"
            data-start="true"
            onClick={onStart}
            className="px-10 py-3.5 [@media(max-height:500px)]:py-2.5 text-sm font-medium tracking-[0.18em] uppercase text-[#142028] bg-[#f4efe4] hover:bg-white active:scale-[0.98] transition-all cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e5b869]"
            style={{
              borderRadius: '2px',
              boxShadow: '0 10px 30px rgba(0,0,0,0.35)',
            }}
          >
            Explore
          </button>
        </div>

        <p
          className="mt-10 [@media(max-height:500px)]:hidden text-xs text-white/85 tracking-wide"
          style={{ textShadow: '0 1px 8px rgba(0,0,0,0.65)' }}
        >
          WASD Move · Shift Sprint · Space Jump · Mouse Look · Scroll Zoom · Esc Pause
        </p>
      </div>
    </div>
  );
}
