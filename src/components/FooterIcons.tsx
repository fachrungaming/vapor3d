import React from 'react';

export interface FooterIconProps {
  className?: string;
  active?: boolean;
}

const getPalette = (active?: boolean) => ({
  base: active ? '#FFFFFF' : '#E0E7FF',
  accent: active ? '#C4B5FD' : '#7DD3FC',
  accentSoft: active ? 'rgba(139, 92, 246, 0.34)' : 'rgba(56, 189, 248, 0.20)',
  cutout: '#161B36',
});

/** 1. Dancers — two side-by-side walking figures (white + pink) */
export const DancersFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {/* Left figure (neutral white) */}
      <circle cx="11.2" cy="7.5" r="2.2" stroke={base} strokeWidth="1.6" />
      <path
        d="M8 14.5l2.6-2.4 2.4 1.2 1.8 2.2M10.9 12.6L9.7 19l-2.1 6.5M10.3 19l3.3 2.5 1.1 4"
        stroke={base}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Right figure (coral pink) */}
      <circle cx="21" cy="7.5" r="2.2" stroke={accent} strokeWidth="1.6" />
      <path
        d="M17.2 15.2l2.7-2.6 2.3.9 2.3 2.5M20.3 13l-1.1 6-2 6.5M19.8 19l3.4 2.1 1.4 4.4"
        stroke={accent}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/** 2. Positions — 4-way directional arrows around pink map pin */
export const PositionsFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent, accentSoft } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {/* 4-way arrows */}
      <path
        d="M16 4.2v4.3M14 6.1l2-2 2 2M16 27.8v-3.5M14 25.9l2 2 2-2M4.5 16h5M6.4 14l-2 2 2 2M27.5 16h-5M25.6 14l2 2-2 2"
        stroke={base}
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Center location pin */}
      <path
        d="M16 22.8s4.5-4.1 4.5-7.4a4.5 4.5 0 1 0-9 0c0 3.3 4.5 7.4 4.5 7.4Z"
        fill={accentSoft}
        stroke={accent}
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="15.2" r="1.65" fill={accent} />
    </svg>
  );
};

/** 3. Formations — curved dashed S-path connecting pink start & end markers */
export const FormationsFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent, accentSoft } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {/* Curved dashed trail */}
      <path
        d="M13 8.2h4.2c3.2 0 4.6 1.8 4.6 4s-1.6 3.8-4.8 3.8h-2c-3.1 0-4.8 1.6-4.8 3.9s1.6 4 4.8 4h3"
        stroke={base}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray="2.4 2.4"
      />
      {/* Start hollow ring (top-left) */}
      <circle cx="9.6" cy="8.2" r="2.7" fill={accentSoft} stroke={accent} strokeWidth="1.65" />
      {/* End target ring (bottom-right) */}
      <circle cx="21.8" cy="23.9" r="3" fill={accentSoft} stroke={accent} strokeWidth="1.65" />
      <circle cx="21.8" cy="23.9" r="1" fill={accent} />
      {/* Tiny corner waypoint dots */}
      <circle cx="24" cy="10.2" r="1" fill={accent} opacity="0.7" />
      <circle cx="8" cy="21.8" r="1" fill={accent} opacity="0.7" />
    </svg>
  );
};

/** 4. Comment — rounded speech bubble with text lines and pink notification dot */
export const CommentFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent, cutout } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M8.5 8h15A2.5 2.5 0 0 1 26 10.5v9.8a2.5 2.5 0 0 1-2.5 2.5H14l-4.5 3.6a.6.6 0 0 1-1-.47V22.8h0A2.5 2.5 0 0 1 6 20.3v-9.8A2.5 2.5 0 0 1 8.5 8Z"
        stroke={base}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M11 13.4h9.5M11 17.4h6.5"
        stroke={base}
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      {/* Notification dot on top-right */}
      <circle cx="25.2" cy="8.2" r="3.6" fill={cutout} />
      <circle cx="25.2" cy="8.2" r="2.5" fill={accent} />
    </svg>
  );
};

/** 5. 3D View — isometric cube with pink faces inside elliptical orbit ring */
export const View3DFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent, accentSoft } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {/* Orbital base ring */}
      <path
        d="M8.4 18.6c-2.2 1-3.4 2.2-3.4 3.4 0 2.5 4.9 4.5 11 4.5s11-2 11-4.5c0-1.2-1.2-2.4-3.4-3.4"
        stroke={base}
        strokeWidth="1.45"
        strokeLinecap="round"
        opacity="0.85"
      />
      {/* Cube shaded front faces */}
      <path d="M16 14.3v8.4l-6.6-3.8v-8.4L16 14.3Z" fill={accentSoft} />
      <path d="M16 14.3v8.4l6.6-3.8v-8.4L16 14.3Z" fill={accent} opacity="0.32" />
      {/* Cube crisp outer wireframe */}
      <path
        d="M16 6.6l6.6 3.9v8.4L16 22.7l-6.6-3.8v-8.4L16 6.6Z"
        stroke={base}
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      {/* Inner cube edges */}
      <path
        d="M9.4 10.5L16 14.3l6.6-3.8M16 14.3v8.4"
        stroke={accent}
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

/** 6. Props — flagpole with waving pennant flag */
export const PropsFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent, accentSoft } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {/* Ground notch + pole */}
      <path d="M8.5 26.2h5M10.5 6.8v19.4" stroke={base} strokeWidth="1.65" strokeLinecap="round" />
      <circle cx="10.5" cy="5.9" r="1" fill={base} />
      {/* Flag banner */}
      <path
        d="M10.5 8.5c2.4-1.3 4.8-1.1 7.1.3 2.2 1.3 4.1 1.4 6.1.3v9.2c-2 1.1-3.9 1-6.1-.3-2.3-1.4-4.7-1.6-7.1-.3V8.5Z"
        fill={accentSoft}
        stroke={accent}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Subtle fold line */}
      <path d="M16.8 9.2v8.2" stroke={base} strokeWidth="1.2" strokeOpacity="0.65" strokeLinecap="round" />
    </svg>
  );
};

/** 7. Navigation — compass circle with pink diamond needle */
export const NavigationFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent, accentSoft } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <circle cx="16" cy="16" r="9.6" stroke={base} strokeWidth="1.6" />
      {/* Cardinal subtle ticks */}
      <path
        d="M16 7.8v1.4M16 22.8v1.4M7.8 16h1.4M22.8 16h1.4"
        stroke={base}
        strokeWidth="1.35"
        strokeLinecap="round"
        opacity="0.7"
      />
      {/* Compass diamond needle */}
      <path
        d="M20.6 11.4l-2.6 6.6-6.6 2.6 2.6-6.6 6.6-2.6Z"
        fill={accentSoft}
        stroke={accent}
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      {/* Highlighted north-east half */}
      <path d="M20.6 11.4l-2.6 6.6-4-4 6.6-2.6Z" fill={accent} opacity="0.55" />
      <circle cx="16" cy="16" r="1.25" fill={base} />
    </svg>
  );
};

/** 8. Settings — 8-tooth gear with inner pink ring */
export const SettingsFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent, accentSoft } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <path
        d="M14.3 5.5h3.4l.7 2.4a7.7 7.7 0 0 1 1.9.8l2.2-1.2 2.4 2.4-1.2 2.2c.3.6.6 1.2.8 1.9l2.4.7v3.4l-2.4.7a7.7 7.7 0 0 1-.8 1.9l1.2 2.2-2.4 2.4-2.2-1.2c-.6.3-1.2.6-1.9.8l-.7 2.4h-3.4l-.7-2.4a7.7 7.7 0 0 1-1.9-.8l-2.2 1.2-2.4-2.4 1.2-2.2a7.7 7.7 0 0 1-.8-1.9l-2.4-.7v-3.4l2.4-.7a7.7 7.7 0 0 1 .8-1.9l-1.2-2.2 2.4-2.4 2.2 1.2c.6-.3 1.2-.6 1.9-.8l.7-2.4Z"
        stroke={base}
        strokeWidth="1.55"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="4.1" fill={accentSoft} stroke={accent} strokeWidth="1.65" />
    </svg>
  );
};

/** 9. Dancer Settings — person silhouette with 3 pink slider controls */
export const DancerSettingsFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {/* Person head & shoulders */}
      <circle cx="12.2" cy="10.4" r="3.4" stroke={base} strokeWidth="1.6" />
      <path
        d="M6.4 23.4c.3-3.8 2.8-6.4 5.8-6.4 1.4 0 2.7.5 3.7 1.4M6.4 23.4h9.8"
        stroke={base}
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* 3 slider bars */}
      <path d="M18.2 15.6h8.3M18.2 19.6h8.3M18.2 23.6h8.3" stroke={accent} strokeWidth="1.45" strokeLinecap="round" />
      {/* Slider knobs */}
      <circle cx="21.4" cy="15.6" r="1.55" fill={accent} />
      <circle cx="24.2" cy="19.6" r="1.55" fill={accent} />
      <circle cx="20" cy="23.6" r="1.55" fill={accent} />
    </svg>
  );
};

/** 10. Stage Settings — isometric stage grid with overlapping pink gear */
export const StageSettingsFooterIcon: React.FC<FooterIconProps> = ({ className, active }) => {
  const { base, accent, cutout, accentSoft } = getPalette(active);
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      {/* Isometric stage grid */}
      <path
        d="M14.8 7L26.2 13.4 14.8 19.8 3.4 13.4 14.8 7Z"
        stroke={base}
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Inner grid lines */}
      <path
        d="M7.2 11.3l11.4 6.4M11 9.1l11.4 6.4M18.6 9.1L7.2 15.5M22.4 11.3L11 17.7"
        stroke={base}
        strokeWidth="1.1"
        strokeLinecap="round"
        opacity="0.72"
      />
      {/* Backplate cutout + small gear bottom-right */}
      <circle cx="22.4" cy="21.2" r="5.6" fill={cutout} />
      <path
        d="M21.4 16.5h2l.4 1.3a3.8 3.8 0 0 1 1 .4l1.1-.6 1.4 1.4-.6 1.1c.2.3.3.6.4 1l1.3.4v2l-1.3.4a3.8 3.8 0 0 1-.4 1l.6 1.1-1.4 1.4-1.1-.6a3.8 3.8 0 0 1-1 .4l-.4 1.3h-2l-.4-1.3a3.8 3.8 0 0 1-1-.4l-1.1.6-1.4-1.4.6-1.1a3.8 3.8 0 0 1-.4-1l-1.3-.4v-2l1.3-.4a3.8 3.8 0 0 1 .4-1l-.6-1.1 1.4-1.4 1.1.6c.3-.2.6-.3 1-.4l.4-1.3Z"
        fill={accentSoft}
        stroke={accent}
        strokeWidth="1.35"
        strokeLinejoin="round"
      />
      <circle cx="22.4" cy="21.2" r="1.75" fill={cutout} stroke={accent} strokeWidth="1.35" />
    </svg>
  );
};
