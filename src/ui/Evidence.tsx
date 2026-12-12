import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { ChevronLeft, ChevronRight, MapPin, PenLine } from 'lucide-react';
import type { Evidence } from '@/data/types';
import { getBlob } from '@/store/persistence';
import { EVIDENCE_LABEL } from '@/api/validation';
import { fmtDateTime } from '@/lib/format';
import { Modal } from './Modal';

/** Loads the full-resolution image from the local blob store when available. */
export function useEvidenceSrc(e: Evidence | undefined, full = false): string | undefined {
  const [url, setUrl] = useState<string | undefined>(e?.src ?? e?.thumb);
  useEffect(() => {
    if (!e) return;
    setUrl(e.src ?? e.thumb);
    if (!full || !e.hasBlob) return;
    let revoke: string | undefined;
    let alive = true;
    void getBlob(e.id).then((b) => {
      if (b && alive) {
        revoke = URL.createObjectURL(b);
        setUrl(revoke);
      }
    });
    return () => {
      alive = false;
      if (revoke) URL.revokeObjectURL(revoke);
    };
  }, [e, full]);
  return url;
}

export function GpsLabel({ e, className }: { e: Pick<Evidence, 'lat' | 'lng' | 'gpsSource' | 'accuracy'>; className?: string }) {
  if (e.lat === undefined || e.gpsSource === 'none') return <span className={clsx('text-2xs text-ink-muted', className)}>No GPS</span>;
  return (
    <span className={clsx('inline-flex items-center gap-1 text-2xs', e.gpsSource === 'simulated' ? 'text-amber-700' : 'text-ink-muted', className)} title={e.gpsSource === 'simulated' ? 'Device GPS unavailable – simulated coordinates near the job site' : `Device GPS${e.accuracy ? ` ±${e.accuracy} m` : ''}`}>
      <MapPin className="h-3 w-3" />
      {e.lat.toFixed(5)}, {e.lng?.toFixed(5)}
      {e.gpsSource === 'simulated' && <b className="font-semibold">SIMULATED</b>}
    </span>
  );
}

export function EvidenceThumb({ e, onClick, size = 'md', badge }: { e: Evidence; onClick?: () => void; size?: 'sm' | 'md'; badge?: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} className={clsx('group relative block overflow-hidden rounded-md border border-line bg-slate-100 text-left', size === 'sm' ? 'h-16 w-20' : 'aspect-[4/3] w-full')}>
      <img src={e.thumb} alt={e.object} className="h-full w-full object-cover transition-transform group-hover:scale-[1.03]" loading="lazy" />
      <span className="absolute left-1 top-1 rounded bg-navy/80 px-1 py-0.5 text-[9px] font-semibold uppercase text-white">{EVIDENCE_LABEL[e.category]}</span>
      {e.annotated && (
        <span className="absolute right-1 top-1 rounded bg-white/90 p-0.5 text-ocean" title="Annotated">
          <PenLine className="h-3 w-3" />
        </span>
      )}
      {badge && <span className="absolute bottom-1 right-1">{badge}</span>}
    </button>
  );
}

export function EvidenceGallery({ items, empty = 'No evidence uploaded yet', columns = 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-4' }: { items: Evidence[]; empty?: string; columns?: string }) {
  const [idx, setIdx] = useState<number | null>(null);
  if (!items.length) return <p className="rounded-md border border-dashed border-line px-3 py-6 text-center text-xs text-ink-muted">{empty}</p>;
  return (
    <>
      <div className={clsx('grid gap-3', columns)}>
        {items.map((e, i) => (
          <div key={e.id} className="min-w-0">
            <EvidenceThumb e={e} onClick={() => setIdx(i)} />
            <p className="mt-1 truncate text-xs font-medium text-ink" title={e.object}>
              {e.object}
            </p>
            <p className="text-2xs text-ink-muted">{fmtDateTime(e.capturedAt)}</p>
            <GpsLabel e={e} />
          </div>
        ))}
      </div>
      <EvidenceLightbox items={items} index={idx} onIndex={setIdx} />
    </>
  );
}

export function EvidenceLightbox({ items, index, onIndex }: { items: Evidence[]; index: number | null; onIndex: (i: number | null) => void }) {
  const e = index !== null ? items[index] : undefined;
  const src = useEvidenceSrc(e, true);
  if (!e || index === null) return null;
  return (
    <Modal open onClose={() => onIndex(null)} title={e.object} subtitle={`${EVIDENCE_LABEL[e.category]} · ${e.jobId}`} size="lg">
      <div className="relative overflow-hidden rounded-md bg-slate-900">
        <img src={src} alt={e.object} className="mx-auto max-h-[60vh] w-auto object-contain" />
        {items.length > 1 && (
          <>
            <button className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-navy shadow" onClick={() => onIndex((index - 1 + items.length) % items.length)} aria-label="Previous">
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-white/90 p-1.5 text-navy shadow" onClick={() => onIndex((index + 1) % items.length)} aria-label="Next">
              <ChevronRight className="h-5 w-5" />
            </button>
          </>
        )}
      </div>
      <dl className="kv mt-3">
        <dt>Captured</dt>
        <dd>{fmtDateTime(e.capturedAt, true)}</dd>
        <dt>Uploaded</dt>
        <dd>{e.uploadedAt ? fmtDateTime(e.uploadedAt, true) : 'Pending sync'}</dd>
        <dt>Location</dt>
        <dd>
          <GpsLabel e={e} className="!text-xs" />
        </dd>
        <dt>File</dt>
        <dd>
          {e.width}×{e.height} px · {e.sizeKb} KB · SHA-256 {e.hash.slice(0, 16)}…
        </dd>
        {e.notes && (
          <>
            <dt>Notes</dt>
            <dd>{e.notes}</dd>
          </>
        )}
        {e.synthetic && (
          <>
            <dt>Image</dt>
            <dd className="text-amber-700">Illustrative demo image (seed data)</dd>
          </>
        )}
      </dl>
    </Modal>
  );
}
