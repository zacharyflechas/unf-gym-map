import { useEffect, useRef, useState } from 'react';
import { photoUrl } from '../photos.js';

/**
 * A machine photo, full screen, on top of the machine panel. Tap the photo to see it at full size
 * (scroll or drag to move around, e.g. to read a placard); tap again to fit. Escape, ✕ or the
 * dark background closes it.
 */
export default function PhotoViewer({ photo, onClose }) {
  const [full, setFull] = useState(false);
  const closeRef = useRef(null);

  useEffect(() => {
    // Capture phase, so Escape closes only the photo, not the machine panel underneath.
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    closeRef.current?.focus();
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  return (
    <div className="photo-viewer" role="dialog" aria-modal="true" aria-label={photo.alt} onClick={onClose}>
      <button ref={closeRef} className="close-btn photo-close" onClick={onClose} aria-label="Close photo">
        ✕
      </button>
      <div className={`photo-frame ${full ? 'is-full' : ''}`}>
        <img
          src={photoUrl(photo.file)}
          alt={photo.alt}
          width={photo.width}
          height={photo.height}
          onClick={(e) => {
            e.stopPropagation();
            setFull(!full);
          }}
        />
      </div>
    </div>
  );
}
