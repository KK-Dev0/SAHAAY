import React from 'react';

interface BrandMarkProps {
  size?: number;
  /** Activates signature stroke-draw, travelling specular glint & breathing compass ring */
  animated?: boolean;
  /** Disables decorative animation when safety/calm mode is active */
  calmMode?: boolean;
  decorative?: boolean;
}

/**
 * Custom SAHAAY geometric vector logo mark:
 * Fluid geometric "S" navigation path with uniform 1.75px stroke,
 * precision forward compass step, and luminous apex node.
 */
export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 26,
  animated = false,
  calmMode = false,
  decorative = true,
}) => {
  const playAnim = animated && !calmMode;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={`brand-mark-svg${playAnim ? ' brand-mark-svg--loading' : ''}`}
      aria-hidden={decorative ? 'true' : undefined}
      role={decorative ? undefined : 'img'}
      aria-label={decorative ? undefined : 'SAHAAY logo'}
    >
      {/* Breathing outer concentric compass ring (visible during loading sequence) */}
      {playAnim && (
        <circle
          cx="18"
          cy="18"
          r="15.5"
          stroke="rgba(216, 238, 242, 0.28)"
          strokeWidth="1"
          className="brand-mark-ring"
        />
      )}

      {/* Primary fluid geometric S compass path */}
      <path
        d="M24 11H14C11.791 11 10 12.791 10 15C10 17.209 11.791 19 14 19H22C24.209 19 26 20.791 26 23C26 25.209 24.209 27 22 27H11.5"
        stroke="#F4F6F8"
        strokeWidth="1.75"
        strokeLinecap="round"
        className={playAnim ? 'brand-mark-path-draw' : undefined}
      />

      {/* Travelling specular glint stroke overlay during loading */}
      {playAnim && (
        <path
          d="M24 11H14C11.791 11 10 12.791 10 15C10 17.209 11.791 19 14 19H22C24.209 19 26 20.791 26 23C26 25.209 24.209 27 22 27H11.5"
          stroke="#D8EEF2"
          strokeWidth="2.1"
          strokeLinecap="round"
          className="brand-mark-glint"
        />
      )}

      {/* Precision compass directional step */}
      <path
        d="M20.5 7.5L24.5 11L20.5 14.5"
        stroke="#D8EEF2"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={playAnim ? 'brand-mark-chevron' : undefined}
      />

      {/* Subtle luminous apex node */}
      <circle
        cx="24.5"
        cy="11"
        r="1.75"
        fill="#D8EEF2"
        className={playAnim ? 'brand-mark-apex' : undefined}
      />
    </svg>
  );
};
