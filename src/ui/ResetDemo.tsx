import { useState } from 'react';
import { RotateCcw } from 'lucide-react';
import clsx from 'clsx';
import { resetDemo, useStore } from '@/store/db';
import { generateSeed } from '@/data/seed';
import type { DbMeta } from '@/data/types';
import { Modal } from './Modal';
import { toast } from './toast';

export function ResetDemoButton({ className, label = 'Reset demo data', dark }: { className?: string; label?: string; dark?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button className={clsx('btn', dark ? 'border-white/20 bg-white/10 text-white hover:bg-white/20' : 'btn-secondary', className)} onClick={() => setOpen(true)}>
        <RotateCcw className="h-3.5 w-3.5" /> {label}
      </button>
      <ResetDemoDialog open={open} onClose={() => setOpen(false)} />
    </>
  );
}

export function ResetDemoDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const current = useStore((s) => s.db?.meta.demoMode ?? 'presubmitted');
  const [mode, setMode] = useState<DbMeta['demoMode']>(current);
  const [busy, setBusy] = useState(false);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Reset demo data?"
      subtitle="All changes made during the demo (orders, inspections, evidence, approvals, invoices) will be replaced with the original demo dataset."
      size="sm"
      footer={
        <>
          <button className="btn btn-secondary" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button
            className="btn btn-danger"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await resetDemo(generateSeed, mode);
                toast.success('Demo data reset', [mode === 'presubmitted' ? 'MO-2027-000128 is waiting in the Order Hub as a New Order.' : 'Clean start: the next order submitted from SIM becomes MO-2027-000128.']);
                onClose();
              } catch (err) {
                toast.error('Reset failed', [String(err)]);
              } finally {
                setBusy(false);
              }
            }}
          >
            <RotateCcw className="h-3.5 w-3.5" /> {busy ? 'Resetting…' : 'Reset now'}
          </button>
        </>
      }
    >
      <fieldset className="space-y-2">
        <legend className="label mb-2">Starting point for the featured container demo</legend>
        {(
          [
            ['presubmitted', 'Order already submitted', 'MO-2027-000128 (MV Nusantara Star · DEMU 123456-7) is in the Order Hub with status New Order – start at the Command Center.'],
            ['clean', 'Clean start', 'No featured order yet. Submit it live from the SIM portal as Nusantara Shipping Logistics; it receives Job ID MO-2027-000128.'],
          ] as const
        ).map(([key, title, body]) => (
          <label key={key} className={clsx('flex cursor-pointer gap-3 rounded-md border p-3', mode === key ? 'border-ocean bg-ocean-50/50' : 'border-line hover:border-navy-200')}>
            <input type="radio" name="reset-mode" className="mt-0.5 accent-[#007DA5]" checked={mode === key} onChange={() => setMode(key)} />
            <span>
              <span className="block text-[13px] font-semibold text-ink">{title}</span>
              <span className="block text-xs text-ink-muted">{body}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <p className="mt-3 text-2xs text-ink-muted">Data is stored only in this browser (IndexedDB). Other open Marine One tabs are reset as well.</p>
    </Modal>
  );
}
