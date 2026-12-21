import { useEffect, useState } from 'react';
import { ImageOff } from 'lucide-react';
import { fetchProtectedBlobUrl } from '../../lib/api';

export default function ProtectedImage({ src, alt, className = '' }) {
  const [blobUrl, setBlobUrl] = useState(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    let url = null;
    if (!src) return;
    fetchProtectedBlobUrl(src)
      .then((u) => {
        if (active) {
          url = u;
          setBlobUrl(u);
          setFailed(false);
        } else {
          URL.revokeObjectURL(u);
        }
      })
      .catch(() => {
        if (active) setFailed(true);
      });
    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [src]);

  if (failed) {
    return (
      <div className={`flex flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-100 p-4 text-xs text-slate-500 ${className}`}>
        <ImageOff className="mb-1 h-5 w-5" />
        Image unavailable
      </div>
    );
  }
  if (!blobUrl) {
    return <div className={`animate-pulse rounded-lg bg-slate-200 ${className}`} style={{ minHeight: 140 }} />;
  }
  return <img src={blobUrl} alt={alt || 'Evidence photo'} className={className} />;
}
