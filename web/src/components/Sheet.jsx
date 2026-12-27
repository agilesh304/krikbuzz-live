import { useEffect, useRef } from 'react';

/** A bottom sheet. <dialog> brings the focus trap, the Esc key and the backdrop. */
export function Sheet({ onClose, label, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    // Clicking the backdrop is an extra way out. Esc and the buttons do the same.
    <dialog ref={ref} className="sheet" aria-label={label} onClose={onClose} onClick={(event) => { if (event.target === ref.current) onClose(); }}>
      <div className="sheet-in">{children}</div>
    </dialog>
  );
}
