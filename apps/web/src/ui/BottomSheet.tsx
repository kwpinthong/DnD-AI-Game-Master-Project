import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import { uiText } from './strings.ts';
import './bottom-sheet.css';

/**
 * ISK-143: the phone's slide-up sheet (mockups M2 / P2). A modal dialog that closes with [ปิด], Esc and a tap on the
 * backdrop, and gives focus back to what opened it (`returnTo`, else the element focused when it opened).
 * Shortcut: no focus trap, the page behind is covered by the backdrop; add one if a sheet ever holds a long form.
 */
export function BottomSheet({ open, onClose, label, returnTo, children }: { open: boolean; onClose: () => void; label: string; returnTo?: RefObject<HTMLElement | null>; children: ReactNode }) {
  const panel = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;

  useEffect(() => {
    if (!open) return;
    const from = returnTo?.current ?? (document.activeElement as HTMLElement | null);
    panel.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      from?.focus();
    };
  }, [open, returnTo]);

  if (!open) return null;
  return createPortal(
    <div className="bsheet">
      <div className="bsheet__backdrop" onClick={onClose} />
      <div ref={panel} className="bsheet__panel" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>
        <span className="bsheet__grab" aria-hidden="true" />
        <div className="bsheet__head">
          <h3 className="display bsheet__title">{label}</h3>
          <button type="button" className="bsheet__close" onClick={onClose}>
            {uiText.sheet.close}
          </button>
        </div>
        <div className="bsheet__body">{children}</div>
      </div>
    </div>,
    document.body,
  );
}
