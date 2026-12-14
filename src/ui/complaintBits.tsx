import clsx from 'clsx';
import { Clock, Paperclip } from 'lucide-react';
import type { Attachment, Complaint } from '@/data/types';
import { nowIso, nowMs } from '@/lib/clock';
import { fmtDateTime, fmtDuration } from '@/lib/format';
import { uid } from '@/lib/ids';
import { Badge, type Tone } from './kit';
import { toast } from './toast';

/** Read a picked file into an attachment (inline data URL up to 1.5 MB; larger files keep name and size only). */
export async function fileToAttachment(file: File, userId: string): Promise<Attachment> {
  const base: Attachment = { id: uid('ATT'), name: file.name, sizeKb: Math.max(1, Math.round(file.size / 1024)), type: file.type || 'application/octet-stream', uploadedAt: nowIso(), uploadedBy: userId };
  if (file.size > 1.5 * 1024 * 1024) {
    toast.warning(`${file.name} is larger than 1.5 MB`, 'Only the file name and size are stored in demo mode.');
    return base;
  }
  const dataUrl = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
  return { ...base, dataUrl };
}

export const COMPLAINT_STATUS: Record<Complaint['status'], { label: string; tone: Tone }> = {
  open: { label: 'Open', tone: 'amber' },
  in_progress: { label: 'In progress', tone: 'ocean' },
  resolved: { label: 'Resolved', tone: 'teal' },
  closed: { label: 'Closed', tone: 'gray' },
};
export const PRIORITY_TONE: Record<Complaint['priority'], Tone> = { Low: 'gray', Medium: 'amber', High: 'red' };

export function ComplaintStatus({ c }: { c: Complaint }) {
  const s = COMPLAINT_STATUS[c.status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

function SlaLine({ label, due, doneAt, hours }: { label: string; due: string; doneAt?: string; hours: number }) {
  const dueMs = Date.parse(due);
  if (doneAt) {
    const met = Date.parse(doneAt) <= dueMs;
    return (
      <span className={clsx('inline-flex items-center gap-1 text-2xs', met ? 'text-teal-700' : 'text-red-700')}>
        <Clock className="h-3 w-3" /> {`${label} ${met ? 'met' : 'missed'} · ${fmtDateTime(doneAt)} (SLA ${hours} h)`}
      </span>
    );
  }
  const left = dueMs - nowMs();
  return (
    <span className={clsx('inline-flex items-center gap-1 text-2xs font-medium', left < 0 ? 'text-red-700' : left < 2 * 3600_000 ? 'text-amber-700' : 'text-ink-soft')}>
      <Clock className="h-3 w-3" /> {`${label} ${left < 0 ? `overdue ${fmtDuration(-left, { short: true })}` : `due in ${fmtDuration(left, { short: true })}`} (SLA ${hours} h)`}
    </span>
  );
}

/** Response & resolution SLA status for a ticket. */
export function ComplaintSla({ c, vertical }: { c: Complaint; vertical?: boolean }) {
  return (
    <div className={clsx('flex gap-x-3 gap-y-0.5', vertical ? 'flex-col' : 'flex-wrap')}>
      <SlaLine label="Response" due={c.responseDueAt} doneAt={c.firstResponseAt} hours={c.slaResponseHours} />
      <SlaLine label="Resolution" due={c.resolutionDueAt} doneAt={c.resolvedAt} hours={c.slaResolutionHours} />
    </div>
  );
}

export function MessageThread({ c, viewer }: { c: Complaint; viewer: 'customer' | 'sucofindo' }) {
  return (
    <ul className="space-y-3">
      {c.messages.map((m) => {
        if (m.side === 'system')
          return (
            <li key={m.id} className="text-center text-2xs text-ink-muted">
              {m.text} · {fmtDateTime(m.at)}
            </li>
          );
        const mine = m.side === viewer;
        return (
          <li key={m.id} className={clsx('flex', mine ? 'justify-end' : 'justify-start')}>
            <div className={clsx('max-w-[85%] rounded-lg px-3 py-2', mine ? 'bg-navy text-white' : 'border border-line bg-white')}>
              <p className={clsx('text-2xs font-semibold', mine ? 'text-white/70' : 'text-ink-muted')}>
                {m.authorName} · {m.side === 'customer' ? 'Customer' : 'SUCOFINDO'}
              </p>
              <p className="whitespace-pre-wrap text-[13px]">{m.text}</p>
              {m.attachment &&
                (m.attachment.dataUrl ? (
                  <a href={m.attachment.dataUrl} download={m.attachment.name} className={clsx('mt-1 inline-flex items-center gap-1 text-2xs underline', mine ? 'text-white/80' : 'text-ocean')}>
                    <Paperclip className="h-3 w-3" /> {m.attachment.name}
                  </a>
                ) : (
                  <span className={clsx('mt-1 inline-flex items-center gap-1 text-2xs', mine ? 'text-white/70' : 'text-ink-muted')} title="File content is not stored in demo mode (over 1.5 MB)">
                    <Paperclip className="h-3 w-3" /> {m.attachment.name} ({m.attachment.sizeKb} KB, name only)
                  </span>
                ))}
              <p className={clsx('mt-0.5 text-right text-[10px]', mine ? 'text-white/60' : 'text-ink-muted')}>{fmtDateTime(m.at)}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
