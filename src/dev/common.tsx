import { createContext, useContext } from 'react';
import type { DeviceState, Evidence, InspectionDraft, JobStatus, LocalEvidence, User, WorkOrderSnapshot } from '@/data/types';
import { useDevice, effectiveStatus } from '@/store/device';
import { haversineM } from '@/api/validation';
import { CHECKIN_RADIUS_M } from '@/data/checklist';
import { nowIso } from '@/lib/clock';
import { sha256, toHex } from '@/lib/sha256';
import { toast } from '@/ui/toast';

/** Shown instead of "saved on device" when the write to the browser's storage failed (see saveDeviceNow). */
export function warnNotSavedOnDevice(title = 'Not saved on this device') {
  toast.error(title, 'It is kept only while the app stays open and is sent when there is a connection. Do not close the app until it is synced.');
}

export const DevUserContext = createContext<User | null>(null);
export function useDevUser(): User {
  const u = useContext(DevUserContext);
  if (!u) throw new Error('No DEV session');
  return u;
}

export function useDeviceState(): DeviceState | null {
  return useDevice((s) => s.state);
}

export interface WorkOrderView {
  snap: WorkOrderSnapshot;
  status: JobStatus;
  draft?: InspectionDraft;
  evidence: LocalEvidence[];
  pendingOps: number;
}

export function workOrderView(s: DeviceState, jobId: string): WorkOrderView | undefined {
  const snap = s.workOrders[jobId];
  if (!snap) return undefined;
  return {
    snap,
    status: effectiveStatus(s, jobId) ?? snap.job.status,
    draft: s.drafts[jobId],
    evidence: Object.values(s.evidence)
      .filter((e) => e.jobId === jobId && !e.deleted)
      .sort((a, b) => a.capturedAt.localeCompare(b.capturedAt)),
    pendingOps: s.queue.filter((q) => q.jobId === jobId).length,
  };
}

export function useWorkOrder(jobId: string | undefined): WorkOrderView | undefined {
  const s = useDeviceState();
  if (!s || !jobId) return undefined;
  return workOrderView(s, jobId);
}

/* ---------------- location ---------------- */

export interface Fix {
  lat: number;
  lng: number;
  accuracy?: number;
  source: 'device' | 'simulated';
  distanceM: number;
  note?: string;
}

/** Deterministic-looking simulated position within ~250 m of the site. */
export function simulatedNear(lat: number, lng: number): { lat: number; lng: number } {
  const t = Date.now() / 1000;
  return { lat: lat + Math.sin(t) * 0.0016, lng: lng + Math.cos(t * 1.3) * 0.0016 };
}

/**
 * Get a position fix for the job site. Uses device GPS when available and
 * within the site radius; otherwise returns clearly labelled SIMULATED coordinates.
 */
export function getFix(site: { lat: number; lng: number }, mode: 'auto' | 'simulated' = 'auto', timeoutMs = 5000): Promise<Fix> {
  const simulated = (note: string): Fix => {
    const p = simulatedNear(site.lat, site.lng);
    return { ...p, source: 'simulated', accuracy: 15, distanceM: haversineM(p, site), note };
  };
  if (mode === 'simulated' || typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(simulated(mode === 'simulated' ? 'Simulated position selected (demo)' : 'Device GPS not available'));
  return new Promise((resolve) => {
    let done = false;
    const timer = window.setTimeout(() => {
      if (!done) {
        done = true;
        resolve(simulated('Device GPS timed out'));
      }
    }, timeoutMs);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        const d = haversineM(p, site);
        if (d <= CHECKIN_RADIUS_M) resolve({ ...p, accuracy: Math.round(pos.coords.accuracy), source: 'device', distanceM: d });
        else resolve(simulated(`Device is ${(d / 1000).toFixed(1)} km from the job site – demo uses a simulated position at the site`));
      },
      (err) => {
        if (done) return;
        done = true;
        window.clearTimeout(timer);
        resolve(simulated(err.code === err.PERMISSION_DENIED ? 'Location permission denied' : 'Device GPS unavailable'));
      },
      { enableHighAccuracy: true, timeout: timeoutMs - 200, maximumAge: 30_000 },
    );
  });
}

/* ---------------- photos ---------------- */

async function sha256Hex(blob: Blob): Promise<string> {
  try {
    const buf = await blob.arrayBuffer();
    const h = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(h))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    // crypto.subtle exists only on HTTPS or localhost; compute the same SHA-256 in script instead.
    return toHex(sha256(new Uint8Array(await blob.arrayBuffer())));
  }
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => res(img);
    img.onerror = () => rej(new Error('Image could not be read'));
    img.src = src;
  });
}

export interface ProcessedPhoto {
  blob: Blob;
  thumb: string;
  width: number;
  height: number;
  sizeKb: number;
  hash: string;
}

/**
 * Resize, stamp (Job ID, time, coordinates) and hash a captured photo, like a
 * field camera app. Markers (normalised 0–1) are drawn as annotation circles.
 */
export async function processPhoto(
  src: string,
  stamp: { jobId: string; label: string; at: string; coords: string; simulated: boolean },
  markers: { x: number; y: number }[] = [],
  opts: { renderWidth?: number; drawStamp?: boolean } = {},
): Promise<ProcessedPhoto> {
  const img = await loadImage(src);
  const isSvg = src.startsWith('data:image/svg');
  const nw = img.naturalWidth || 1600;
  const nh = img.naturalHeight || 1200;
  const targetW = opts.renderWidth ?? (isSvg ? 1280 : Math.min(1600, nw));
  const w = Math.round(targetW);
  const h = Math.round((nh / nw) * targetW);
  const drawStamp = opts.drawStamp ?? !isSvg;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  for (const m of markers) {
    ctx.strokeStyle = '#EF4444';
    ctx.lineWidth = Math.max(3, w / 220);
    ctx.beginPath();
    ctx.arc(m.x * w, m.y * h, Math.max(18, w / 16), 0, Math.PI * 2);
    ctx.stroke();
  }
  if (drawStamp) {
    const bar = Math.max(28, Math.round(h * 0.075));
    ctx.fillStyle = 'rgba(7,22,41,0.72)';
    ctx.fillRect(0, h - bar, w, bar);
    ctx.fillStyle = '#fff';
    ctx.font = `600 ${Math.round(bar * 0.34)}px Inter, Arial, sans-serif`;
    ctx.textBaseline = 'middle';
    ctx.fillText(`${stamp.jobId} · ${stamp.label}`.slice(0, 80), Math.round(bar * 0.3), h - bar * 0.68);
    ctx.font = `${Math.round(bar * 0.3)}px Inter, Arial, sans-serif`;
    ctx.fillStyle = stamp.simulated ? '#FCD34D' : '#B0C4DB';
    ctx.fillText(`${stamp.at} · ${stamp.coords}${stamp.simulated ? ' · SIMULATED GPS' : ''}`, Math.round(bar * 0.3), h - bar * 0.28);
  }
  const blob: Blob = await new Promise((res) => c.toBlob((b) => res(b ?? new Blob()), 'image/jpeg', 0.85));
  const tw = 480;
  const t = document.createElement('canvas');
  t.width = tw;
  t.height = Math.round((h / w) * tw);
  t.getContext('2d')!.drawImage(c, 0, 0, t.width, t.height);
  const thumb = t.toDataURL('image/jpeg', 0.72);
  return { blob, thumb, width: w, height: h, sizeKb: Math.max(1, Math.round(blob.size / 1024)), hash: await sha256Hex(blob) };
}

export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = () => rej(r.error);
    r.readAsDataURL(file);
  });
}

export function newEvidenceBase(jobId: string, surveyorId: string): Pick<Evidence, 'jobId' | 'surveyorId' | 'capturedAt' | 'annotated' | 'hasBlob'> {
  return { jobId, surveyorId, capturedAt: nowIso(), annotated: false, hasBlob: true };
}
