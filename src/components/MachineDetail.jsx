import { useEffect, useRef, useState } from 'react';
import { categoryLabel } from '../legend.js';
import MuscleDiagram from './MuscleDiagram.jsx';
import { muscleInfo, notOnDiagram } from '../muscleRegions.js';
import { PHOTO_MAX, fitSize, photoUrl } from '../photos.js';
import PhotoViewer from './PhotoViewer.jsx';

/** A muscle chip: the real name, plus the everyday name when there is one, e.g. "Erectors (lower back)". */
function MuscleTag({ name, primary = false }) {
  const plain = muscleInfo(name)?.plain;
  return (
    <li className={`tag ${primary ? 'tag-primary' : ''}`}>
      {name}
      {plain && <span className="tag-plain"> ({plain})</span>}
    </li>
  );
}

/**
 * What the panel shows about a machine: the header (category, name, kind, model) and the cards.
 * Used by MachineDetail below, and by the dev-only editor's live preview (src/editor/MachineTab.jsx).
 * `closeButton` goes in the header (the editor's preview has none).
 */
export function MachineCard({ machine, closeButton = null }) {
  const [viewing, setViewing] = useState(null); // the photo open full screen
  const { primary, secondary } = machine.muscles;
  const extras = [...primary, ...secondary].filter(notOnDiagram);

  return (
    <>
      <div className="detail-header">
        <div>
          <p className="detail-kicker">{categoryLabel(machine)}</p>
          <h2 id="detail-title">{machine.name}</h2>
          {machine.model && <p className="detail-kind">Model: {machine.model}</p>}
        </div>
        {closeButton}
      </div>

      <div className="detail-body">
        {machine.photos?.length > 0 && (
          <section className="card photos" aria-label="Photos">
            {machine.photos.map((p) => (
              <button key={p.file} className="photo-btn" onClick={() => setViewing(p)} aria-label={`Show larger: ${p.alt}`}>
                {/* the browser picks the small or large file for the screen; it loads only when the panel opens */}
                <img
                  src={photoUrl(p.file, 'small')}
                  srcSet={`${photoUrl(p.file, 'small')} ${fitSize(p.width, p.height, PHOTO_MAX.small).width}w, ${photoUrl(p.file)} ${p.width}w`}
                  sizes="(max-width: 700px) 100vw, 440px"
                  width={p.width}
                  height={p.height}
                  alt={p.alt}
                  loading="lazy"
                  decoding="async"
                />
              </button>
            ))}
          </section>
        )}

        <section className="card" aria-labelledby="muscles-title">
          <h3 id="muscles-title">Muscles worked</h3>
          <div className="muscle-card">
            <MuscleDiagram muscles={machine.muscles} />
            <div className="muscle-lists">
              <h4>
                <span className="key key-primary" aria-hidden="true" /> Primary
              </h4>
              <ul className="tag-list">
                {primary.map((m) => (
                  <MuscleTag key={m} name={m} primary />
                ))}
              </ul>
              {secondary.length > 0 && (
                <>
                  <h4>
                    <span className="key key-secondary" aria-hidden="true" /> Secondary
                  </h4>
                  <ul className="tag-list">
                    {secondary.map((m) => (
                      <MuscleTag key={m} name={m} />
                    ))}
                  </ul>
                </>
              )}
              {extras.length > 0 && <p className="muscle-note">Also: {extras.join(', ')} (not shown on the body).</p>}
            </div>
          </div>
        </section>

        <section className="card" aria-labelledby="steps-title">
          <h3 id="steps-title">How to</h3>
          <ol className="steps">
            {machine.steps.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ol>
        </section>

        {machine.focus?.length > 0 && (
          <section className="card" aria-labelledby="focus-title">
            <h3 id="focus-title">Focus</h3>
            <ul className="tips">
              {machine.focus.map((f, i) => (
                <li key={i}>{f}</li>
              ))}
            </ul>
          </section>
        )}

        {machine.tips?.length > 0 && (
          <section className="card" aria-labelledby="tips-title">
            <h3 id="tips-title">Tips</h3>
            <ul className="tips">
              {machine.tips.map((t, i) => (
                <li key={i}>{t}</li>
              ))}
            </ul>
          </section>
        )}
      </div>
      {viewing && <PhotoViewer photo={viewing} onClose={() => setViewing(null)} />}
    </>
  );
}

/** The machine panel on the site: a drawer (desktop) / sheet (phone) over the map. Escape or ✕ closes it. */
export default function MachineDetail({ machine, closing = false, onClose }) {
  const closeRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    closeRef.current?.focus();
    document.body.classList.add('no-scroll');
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.classList.remove('no-scroll');
    };
  }, [machine.id, onClose]);

  return (
    <div className={`overlay ${closing ? 'is-closing' : ''}`} onClick={onClose}>
      <div className="detail" role="dialog" aria-modal="true" aria-labelledby="detail-title" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />
        <MachineCard
          machine={machine}
          closeButton={
            <button ref={closeRef} className="close-btn" onClick={onClose} aria-label="Close details">
              ✕
            </button>
          }
        />
      </div>
    </div>
  );
}
