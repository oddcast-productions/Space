import { useState } from 'react';
import { Shield } from 'lucide-react';

interface ArtImageProps {
  src: string;
  alt: string;
  className?: string;
  imgClassName?: string;
  fallbackLabel?: string;
}

export function ArtImage({
  src,
  alt,
  className = '',
  imgClassName = 'w-full h-full object-cover',
  fallbackLabel,
}: ArtImageProps) {
  const [errored, setErrored] = useState(false);

  if (errored) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-cyan-950 text-slate-300 ${className}`}
      >
        <Shield className="w-8 h-8 text-cyan-400/70 mb-2" />
        {fallbackLabel && (
          <span className="text-xs font-medium text-slate-400 px-3 text-center">
            {fallbackLabel}
          </span>
        )}
      </div>
    );
  }

  return (
    <div className={`relative overflow-hidden bg-slate-950 ${className}`}>
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setErrored(true)}
        className={imgClassName}
      />
    </div>
  );
}
