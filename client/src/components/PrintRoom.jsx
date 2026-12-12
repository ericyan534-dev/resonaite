import { useLayoutEffect, useRef, useState } from 'react';
import { Check, Images, X } from 'lucide-react';
import { MovingPrint, notifyLandscapeRoom } from '../scene/ListeningPrint';
import { PRINTS } from '../scene/prints';

// Native modal supplies focus containment, Escape and focus return. A listener can
// audition several prints before choosing the place to use for their next session.
export function PrintRoom({ theme, onSelect }) {
  const room = useRef(null);
  const [open, setOpen] = useState(false);
  const [id, setId] = useState(theme.id);
  const print = PRINTS[id];
  useLayoutEffect(() => {
    if (open && !room.current.open) {
      room.current.showModal();
      notifyLandscapeRoom();
      room.current.querySelector('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
    return () => { if (open) queueMicrotask(notifyLandscapeRoom); };
  }, [open]);
  const choose = () => {
    if (id !== theme.id) onSelect(id);
    room.current.close();
  };
  return <>
    <button className="r-room-open" type="button" aria-haspopup="dialog" onClick={() => {
      setId(theme.id);
      setOpen(true);
    }}><Images size={17} aria-hidden="true" /> Landscapes</button>
    <dialog ref={room} onClose={() => setOpen(false)} className="r-print-room" aria-label="Landscapes">
      {open && <div className="r-room-layout" style={{ '--room-ground': print.ink }}>
        <header><div><h2>{print.name}</h2><p>{print.medium}</p></div>
          <button type="button" className="r-room-close" aria-label="Close landscapes" onClick={() => room.current.close()}><X size={21} /></button>
        </header>
        <figure key={id} style={{ backgroundImage: `url(/landscapes/${id}-proof.webp)` }}>
          <MovingPrint key={id} id={id} view="gallery" />
        </figure>
        <footer>
          <div role="group" aria-label="Preview a landscape" className="r-room-choices">
            {Object.entries(PRINTS).map(([key, item]) =>
              <button key={key} type="button" aria-pressed={id === key} onClick={() => setId(key)}>
                <img src={`/landscapes/${key}-proof.webp`} alt="" width="44" height="38" /><span>{item.name}</span>
              </button>
            )}
          </div>
          <button type="button" className="r-room-use" onClick={choose}><Check size={16} /> {theme.id === id ? 'Keep this landscape' : 'Use this landscape'}</button>
        </footer>
      </div>}
    </dialog>
  </>;
}
