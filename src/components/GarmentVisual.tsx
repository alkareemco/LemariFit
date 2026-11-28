import { useState } from 'react';
import type { LockerCategory, SvgVariant } from '../types/wardrobe';

interface GarmentVisualProps {
  name: string;
  locker: LockerCategory;
  imageUrl?: string;
  svgVariant?: SvgVariant;
  colorHex?: string;
  className?: string;
}

function renderGarmentSvg(variant: SvgVariant | undefined, locker: LockerCategory, colorHex: string) {
  const fill = colorHex || '#334155';
  const stroke = '#111827';

  if (variant === 'sunglasses') {
    return (
      <svg viewBox="0 0 120 120" className="w-3/5 h-3/5" aria-hidden="true">
        <path
          d="M16 54 C20 44, 48 44, 54 54 L58 54 C64 44, 92 44, 104 54 L106 60 C102 72, 72 72, 62 60 L58 60 C48 72, 18 72, 14 60 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
        />
        <line x1="16" y1="54" x2="28" y2="38" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
        <line x1="104" y1="54" x2="92" y2="38" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === 'sling-bag' || locker === 'accessories') {
    return (
      <svg viewBox="0 0 120 120" className="w-3/5 h-3/5" aria-hidden="true">
        <path
          d="M28 48 C34 26, 86 26, 92 48"
          fill="none"
          stroke={stroke}
          strokeWidth="3.5"
          strokeLinecap="round"
        />
        <path
          d="M22 50 C22 76, 98 76, 98 50 C82 58, 38 58, 22 50 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line x1="42" y1="56" x2="78" y2="56" stroke="#FFFFFF" strokeOpacity="0.6" strokeWidth="2" strokeLinecap="round" />
      </svg>
    );
  }

  if (variant === 'zip-hoodie' || locker === 'outerwear') {
    return (
      <svg viewBox="0 0 120 120" className="w-3/5 h-3/5" aria-hidden="true">
        <path
          d="M42 22 C46 14, 74 14, 78 22 L98 38 L92 88 L78 88 L78 52 L74 96 L46 96 L42 52 L42 88 L28 88 L22 38 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line x1="60" y1="28" x2="60" y2="96" stroke="#FAFAFA" strokeWidth="2" strokeDasharray="3 2" />
      </svg>
    );
  }

  if (variant === 'pleated-skirt') {
    return (
      <svg viewBox="0 0 120 120" className="w-3/5 h-3/5" aria-hidden="true">
        <rect x="38" y="24" width="44" height="8" rx="2" fill={fill} stroke={stroke} strokeWidth="2.5" />
        <path
          d="M38 32 L24 94 L96 94 L82 32 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line x1="48" y1="32" x2="40" y2="94" stroke="#FAFAFA" strokeOpacity="0.5" strokeWidth="1.8" />
        <line x1="60" y1="32" x2="60" y2="94" stroke="#FAFAFA" strokeOpacity="0.5" strokeWidth="1.8" />
        <line x1="72" y1="32" x2="80" y2="94" stroke="#FAFAFA" strokeOpacity="0.5" strokeWidth="1.8" />
      </svg>
    );
  }

  if (variant === 'raw-denim' || locker === 'bottoms') {
    return (
      <svg viewBox="0 0 120 120" className="w-3/5 h-3/5" aria-hidden="true">
        <path
          d="M36 22 L84 22 L92 98 L65 98 L60 56 L55 98 L28 98 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line x1="36" y1="32" x2="84" y2="32" stroke="#FAFAFA" strokeOpacity="0.45" strokeWidth="2" />
      </svg>
    );
  }

  if (variant === 'gamis' || locker === 'modest') {
    return (
      <svg viewBox="0 0 120 120" className="w-3/5 h-3/5" aria-hidden="true">
        <path
          d="M44 20 Q60 28 76 20 L98 34 L90 78 L80 78 L82 102 L38 102 L40 78 L30 78 L22 34 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line x1="40" y1="62" x2="80" y2="62" stroke="#FAFAFA" strokeOpacity="0.55" strokeWidth="2" />
      </svg>
    );
  }

  if (locker === 'footwear') {
    return (
      <svg viewBox="0 0 120 120" className="w-3/5 h-3/5" aria-hidden="true">
        <path
          d="M22 72 L34 48 L52 52 L68 62 L96 66 C102 68, 102 82, 96 84 L22 84 Z"
          fill={fill}
          stroke={stroke}
          strokeWidth="2.5"
          strokeLinejoin="round"
        />
        <line x1="22" y1="78" x2="98" y2="78" stroke="#FAFAFA" strokeWidth="3" />
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 120 120" className="w-3/5 h-3/5" aria-hidden="true">
      <path
        d="M42 24 Q60 34 78 24 L98 38 L88 58 L78 52 L78 96 L42 96 L42 52 L32 58 L22 38 Z"
        fill={fill}
        stroke={stroke}
        strokeWidth="2.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function GarmentVisual({
  name,
  locker,
  imageUrl,
  svgVariant,
  colorHex = '#334155',
  className = '',
}: GarmentVisualProps) {
  const [failed, setFailed] = useState(false);

  if (imageUrl && !failed) {
    return (
      <div className={`relative overflow-hidden bg-[#F4F4F5] ${className}`}>
        <img
          src={imageUrl}
          alt={name}
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative flex flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-[#F4F4F5] via-[#FAFAFA] to-[#ECEEF2] ${className}`}
    >
      {renderGarmentSvg(svgVariant, locker, colorHex)}
      <span
        className="mt-1 inline-block h-2 w-8 rounded-full border border-black/10"
        style={{ backgroundColor: colorHex }}
        aria-hidden="true"
      />
    </div>
  );
}
