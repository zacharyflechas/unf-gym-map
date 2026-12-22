import { useEffect, useRef } from 'react';
import { categoryLabel, kindOf } from '../legend.js';
import MuscleDiagram from './MuscleDiagram.jsx';
import { muscleInfo, notOnDiagram } from '../muscleRegions.js';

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
  const { primary, secondary } = machine.muscles;
  const extras = [...primary, ...secondary].filter(notOnDiagram);

  return (
    <>
      <div className="detail-header">
        <div>
          <p className="detail-kicker">{categoryLabel(machine)}</p>
          <h2 id="detail-title">{machine.name}</h2>
          {kindOf(machine) && <p className="detail-kind">{kindOf(machine).explain}</p>}
          {machine.model && <p className="detail-kind">Model: {machine.model}</p>}
        </div>
        {closeButton}
      </div>

      <div className="detail-body">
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

        <p className="disclaimer">
          General guidance only. Start light, and ask Rec Center staff if you’re unsure how to use a machine. The map layout is
          approximate and still being verified.
        </p>
      </div>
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
