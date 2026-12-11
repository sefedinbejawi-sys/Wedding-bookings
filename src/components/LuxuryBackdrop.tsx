export function LuxuryBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="no-print pointer-events-none fixed inset-0 z-0 overflow-hidden"
    >
      {/* Royal Midnight Navy to Obsidian Base */}
      <div
        className="absolute inset-0"
        style={{
          background:
            'linear-gradient(155deg, #070B14 0%, #0B1222 48%, #111827 100%)',
        }}
      />

      {/* Warm Champagne-Gold Radial Glow */}
      <div
        className="absolute inset-x-0 top-0 h-[520px]"
        style={{
          background:
            'radial-gradient(ellipse 75% 55% at 50% 0%, rgba(212, 175, 55, 0.08), transparent 72%)',
        }}
      />

      {/* Subtle Geometric Architectural Lattice Pattern (opacity: 0.04) */}
      <svg
        className="absolute inset-0 h-full w-full opacity-[0.04]"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <pattern
            id="royal-arch-lattice"
            width="72"
            height="72"
            patternUnits="userSpaceOnUse"
          >
            <path
              d="M36 0 L72 36 L36 72 L0 36 Z"
              fill="none"
              stroke="#D4AF37"
              strokeWidth="0.9"
            />
            <circle
              cx="36"
              cy="36"
              r="14"
              fill="none"
              stroke="#F3E5AB"
              strokeWidth="0.6"
            />
            <path
              d="M0 0 L72 72 M72 0 L0 72"
              stroke="#D4AF37"
              strokeWidth="0.4"
            />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill="url(#royal-arch-lattice)" />
      </svg>
    </div>
  );
}
