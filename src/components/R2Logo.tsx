import React from 'react';

export const DEFAULT_LABEL_CENTER = 'MXM';
export const R2_LOGO_SRC = '/assets/aistudio/image_3f5bf79e.png';

interface R2LogoProps {
  className?: string;
}

export function R2Logo({ className = 'w-full h-auto object-contain' }: R2LogoProps) {
  return (
    <img
      src={R2_LOGO_SRC}
      alt="R2 Telecomunicações"
      className={className}
      draggable={false}
    />
  );
}
