interface BrandLogoProps {
  subtitle?: string;
  size?: 'sm' | 'md';
}

export function BrandLogo({ subtitle = 'PETFINDER.MY', size = 'md' }: BrandLogoProps) {
  const boxSize = size === 'sm' ? 'h-8 w-8' : 'h-9 w-9';
  const titleSize = size === 'sm' ? 'text-sm' : 'text-base';

  return (
    <div className="flex items-center gap-2.5">
      <div
        className={`flex ${boxSize} shrink-0 items-center justify-center rounded-xl shadow-2xs`}
        style={{ backgroundColor: 'var(--brand)' }}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" className="h-5 w-5" fill="none">
          {/* Minimalist shelter roofline */}
          <path
            d="M5 14.5L16 6L27 14.5"
            stroke="#FAF7F2"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          {/* Heart / shelter home silhouette nestled beneath roof */}
          <path
            d="M16 25.5C16 25.5 10 21.6 10 17.4C10 15.6 11.4 14.2 13.1 14.2C14.3 14.2 15.4 14.9 16 15.9C16.6 14.9 17.7 14.2 18.9 14.2C20.6 14.2 22 15.6 22 17.4C22 21.6 16 25.5 16 25.5Z"
            fill="#FAF7F2"
          />
        </svg>
      </div>
      <div>
        <div className={`font-display ${titleSize} font-bold leading-none tracking-tight`}>
          Until<span className="text-brand">Home</span>
        </div>
        <div
          className="mt-0.5 text-[9.5px] font-semibold uppercase tracking-[0.14em]"
          style={{ color: 'var(--text-muted)' }}
        >
          {subtitle}
        </div>
      </div>
    </div>
  );
}
