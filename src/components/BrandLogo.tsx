import React from 'react';
import mkfiberLogoMark from '../assets/images/mkfiber_logo_mark.png';

interface BrandLogoProps {
  size?: 'sm' | 'md' | 'header' | 'hero';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<BrandLogoProps['size']>, string> = {
  sm: 'w-9 h-9 rounded-xl',
  md: 'w-12 h-12 rounded-2xl',
  header: 'w-12 h-12 sm:w-14 sm:h-14 rounded-2xl',
  hero: 'w-18 h-18 sm:w-20 sm:h-20 rounded-3xl',
};

export const BrandLogo: React.FC<BrandLogoProps> = ({
  size = 'header',
  className = '',
}) => {
  return (
    <div
      className={`relative overflow-hidden bg-[#020A19] flex items-center justify-center flex-shrink-0 ring-1 ring-slate-300 dark:ring-amber-400/35 shadow-md shadow-slate-900/15 dark:shadow-lg dark:shadow-amber-500/15 ${SIZE_CLASSES[size]} ${className}`}
    >
      <img
        src={mkfiberLogoMark}
        alt="MKFIBER"
        referrerPolicy="no-referrer"
        draggable={false}
        className="w-full h-full object-cover select-none"
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 rounded-[inherit] ring-1 ring-inset ring-white/10"
      />
    </div>
  );
};
