import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ShortcutsModalProps {
  open: boolean;
  onClose: () => void;
}

const SHORTCUT_ITEMS: Array<{ keys: string; action: string }> = [
  { keys: 'Freccia Sinistra / Destra', action: 'Passaggio precedente / successivo nella dimostrazione' },
  { keys: 'F', action: 'Attiva o esci dallo schermo intero sul grafico' },
  { keys: 'Spazio', action: 'Avvia o ferma l’animazione del primo slider parametro' },
  { keys: 'Ctrl+Z / Ctrl+Y', action: 'Annulla o ripeti una modifica nella Sandbox' },
  { keys: 'Frecce su separatore', action: 'Ridimensiona i pannelli laterali su desktop (Home ripristina)' },
  { keys: '?', action: 'Apri o chiudi questa finestra delle scorciatoie' },
  { keys: 'Esc', action: 'Chiudi modali, indice su tablet/mobile o schermo intero' },
];

export const ShortcutsModal: React.FC<ShortcutsModalProps> = ({ open, onClose }) => {
  const closeBtnRef = useRef<HTMLButtonElement | null>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!open) return;
    previousFocusRef.current = document.activeElement as HTMLElement | null;
    closeBtnRef.current?.focus();

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      previousFocusRef.current?.focus();
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal-card"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-modal-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="modal-header">
          <h2 id="shortcuts-modal-title">Scorciatoie da tastiera</h2>
          <button
            ref={closeBtnRef}
            type="button"
            className="icon-btn"
            onClick={onClose}
            aria-label="Chiudi scorciatoie"
          >
            <X size={18} aria-hidden="true" />
          </button>
        </div>

        <div className="modal-body">
          <table className="shortcuts-table">
            <thead>
              <tr>
                <th scope="col">Tasto</th>
                <th scope="col">Azione</th>
              </tr>
            </thead>
            <tbody>
              {SHORTCUT_ITEMS.map((item) => (
                <tr key={item.keys}>
                  <td>
                    <code>{item.keys}</code>
                  </td>
                  <td>{item.action}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
