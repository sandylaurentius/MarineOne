import { type ReactNode, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import clsx from 'clsx';

function useEscape(open: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const fn = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, [open, onClose]);
}

export function Modal({ open, onClose, title, children, footer, size = 'md', subtitle }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; size?: 'sm' | 'md' | 'lg' | 'xl' }) {
  useEscape(open, onClose);
  if (!open) return null;
  const w = { sm: 'max-w-md', md: 'max-w-xl', lg: 'max-w-3xl', xl: 'max-w-5xl' }[size];
  return createPortal(
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-navy-900/40 p-0 sm:items-center sm:p-4" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" className={clsx('flex max-h-[92vh] w-full animate-slideIn flex-col rounded-t-xl bg-white shadow-pop sm:rounded-xl', w)}>
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="font-heading text-base font-semibold text-navy">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p>}
          </div>
          <button className="icon-btn -mr-2" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-[#FAFBFD] px-5 py-3">{footer}</footer>}
      </div>
    </div>,
    document.body,
  );
}

export function Drawer({ open, onClose, title, children, footer, width = 560, subtitle }: { open: boolean; onClose: () => void; title: ReactNode; subtitle?: ReactNode; children: ReactNode; footer?: ReactNode; width?: number }) {
  useEscape(open, onClose);
  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-[70] flex justify-end bg-navy-900/30" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <aside className="flex h-full w-full flex-col bg-white shadow-pop" style={{ maxWidth: width }}>
        <header className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
          <div className="min-w-0">
            <h2 className="truncate font-heading text-base font-semibold text-navy">{title}</h2>
            {subtitle && <p className="mt-0.5 text-xs text-ink-muted">{subtitle}</p>}
          </div>
          <button className="icon-btn -mr-2" onClick={onClose} aria-label="Close">
            <X className="h-4 w-4" />
          </button>
        </header>
        <div className="scroll-thin flex-1 overflow-y-auto px-5 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t border-line bg-[#FAFBFD] px-5 py-3">{footer}</footer>}
      </aside>
    </div>,
    document.body,
  );
}

/** Confirmation dialog; with `prompt` it asks for a text (e.g. reason) and passes it to onConfirm. */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  body,
  confirmLabel = 'Confirm',
  tone = 'primary',
  prompt,
  promptPlaceholder,
  minLength = 0,
  children,
  size = 'sm',
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: (text: string) => void | boolean | Promise<void | boolean>;
  title: ReactNode;
  body?: ReactNode;
  confirmLabel?: string;
  tone?: 'primary' | 'danger' | 'navy' | 'teal';
  prompt?: string;
  promptPlaceholder?: string;
  minLength?: number;
  children?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (open) {
      setText('');
      setBusy(false);
      setTimeout(() => ref.current?.focus(), 30);
    }
  }, [open]);
  const btn = { primary: 'btn-primary', danger: 'btn-danger', navy: 'btn-navy', teal: 'btn-teal' }[tone];
  const valid = !prompt || text.trim().length >= minLength;
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size={size}
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className={clsx('btn', btn)}
            disabled={!valid || busy}
            onClick={async () => {
              setBusy(true);
              try {
                const r = await onConfirm(text);
                if (r !== false) onClose();
              } finally {
                setBusy(false);
              }
            }}
          >
            {confirmLabel}
          </button>
        </>
      }
    >
      {body && <div className="text-[13px] text-ink-soft">{body}</div>}
      {children}
      {prompt && (
        <label className="mt-3 block">
          <span className="label">{prompt}</span>
          <textarea ref={ref} className="textarea" value={text} onChange={(e) => setText(e.target.value)} placeholder={promptPlaceholder} />
          {minLength > 0 && <span className="field-hint">Minimum {minLength} characters ({text.trim().length}/{minLength})</span>}
        </label>
      )}
    </Modal>
  );
}
