import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

interface QrCodeGraphicProps {
  value: string;
  size?: number;
  className?: string;
}

export function QrCodeGraphic({ value, size = 36, className = '' }: QrCodeGraphicProps) {
  const [svgMarkup, setSvgMarkup] = useState<string>('');

  useEffect(() => {
    let active = true;
    const payload = value.trim() || 'R2T-AMOX.FSA';
    QRCode.toString(payload, {
      type: 'svg',
      width: size,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((svg) => {
        if (active) setSvgMarkup(svg);
      })
      .catch(() => {
        if (active) setSvgMarkup('');
      });

    return () => {
      active = false;
    };
  }, [value, size]);

  if (!svgMarkup) {
    return (
      <div
        style={{ width: size, height: size }}
        className={`bg-slate-100 border border-slate-200 flex items-center justify-center text-[9px] font-mono text-slate-400 ${className}`}
      >
        QR
      </div>
    );
  }

  return (
    <div
      style={{ width: size, height: size }}
      className={`inline-flex items-center justify-center bg-white border border-slate-200 overflow-hidden shrink-0 ${className}`}
      dangerouslySetInnerHTML={{ __html: svgMarkup }}
      aria-label={`QR Code ${value}`}
    />
  );
}
