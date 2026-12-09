import { useEffect, useId, useRef, type ReactNode } from 'react';
import { Button } from './Button.tsx';
import { Panel } from './parts.tsx';
import './confirm-dialog.css';

/**
 * Asks before something that cannot be undone (GEN-091): a title, what will happen, the danger button and a
 * way out. Focus starts on the way out, Escape takes it.
 */
export function ConfirmDialog({
  title,
  confirmLabel,
  cancelLabel,
  busy = false,
  error,
  onConfirm,
  onCancel,
  children,
  extra,
  className,
  confirmDisabled = false,
  busyLabel,
  framed = false,
  solidDanger = false,
}: {
  /** ISK-166 (A3): the gold kit-panel frame instead of the plain red border. */
  framed?: boolean;
  /** ISK-166 (A3): the confirm button is solid red. */
  solidDanger?: boolean;
  title: string;
  confirmLabel: string;
  cancelLabel: string;
  /** Fields between the text and the buttons (ISK-149: type the name + a reason); focus starts on the first one. */
  extra?: ReactNode;
  className?: string;
  confirmDisabled?: boolean;
  busyLabel?: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onCancel: () => void;
  children: ReactNode;
}) {
  const titleId = useId();
  const textId = useId();
  const cancel = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    (box.current?.querySelector<HTMLElement>('input, textarea') ?? cancel.current?.querySelector('button'))?.focus();
  }, []);
  const body = (
    <>
      <h3 id={titleId} className="dialog__title">
        {title}
      </h3>
      <p id={textId} className="dialog__text">
        {children}
      </p>
      {extra}
      {error && <p role="alert">{error}</p>}
      <div className="dialog__actions" ref={cancel}>
        <Button onClick={onCancel} disabled={busy}>
          {cancelLabel}
        </Button>
        <Button
          variant="danger"
          {...(solidDanger ? { className: 'btn--danger-solid' } : {})}
          onClick={onConfirm}
          disabled={confirmDisabled}
          loading={busy}
          {...(busyLabel ? { loadingText: busyLabel } : {})}
        >
          {confirmLabel}
        </Button>
      </div>
    </>
  );
  return (
    <div className="dialog-backdrop">
      <div
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={textId}
        className={['dialog', framed && 'dialog--closed', className].filter(Boolean).join(' ')}
        ref={box}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && !busy) onCancel();
        }}
      >
        {framed ? (
          <Panel title={title} variant="framed" className="dialog__panel">
            {body}
          </Panel>
        ) : (
          body
        )}
      </div>
    </div>
  );
}
