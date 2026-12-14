import { useEffect, useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import clsx from 'clsx';
import { Check, Plus, Trash2 } from 'lucide-react';
import type { DraftStage, DraftSurveyData } from '@/data/types';
import { updateDraft } from '@/store/device';
import { useStore } from '@/store/db';
import { computeStage, emptyStage } from '@/lib/draftSurvey';
import { nowIso } from '@/lib/clock';
import { ConfirmDialog } from '@/ui/Modal';
import { toast } from '@/ui/toast';
import { useWorkOrder } from './common';
import { ActionBar, EDITABLE, JobBar, JobScreen, MissingJob, NotStarted, SplitView, useAutoSync, useLocalEval } from './bits';
import { AiDraftReader, HydroDisclaimer, HydroTableButton, STAGE_LABEL, STAGE_ORDER, StageEditor, StageResultView, SurveySummary } from './draftParts';

export default function DraftSurveyScreen() {
  const { id } = useParams();
  const view = useWorkOrder(id);
  const ev = useLocalEval(view);
  const [stageKey, setStageKey] = useState<DraftStage['stage']>('initial');
  const [ai, setAi] = useState(false);
  const [del, setDel] = useState(false);
  useAutoSync(view, ev?.percent);
  const editable = !!view && EDITABLE.includes(view.status);
  const ds = view?.draft?.draftSurvey;
  const vessel = view?.snap.vessel;
  const historyConstants = useStore((s) => (vessel ? Object.values(s.db?.vesselRecords ?? {}).filter((r) => r.vesselId === vessel.id && r.kind === 'draft_survey' && typeof r.constant === 'number' && r.jobId !== view?.snap.job.id).map((r) => r.constant!) : []));

  useEffect(() => {
    if (!view || !editable || ds) return;
    const init: DraftSurveyData = { operation: 'loading', stages: [emptyStage('initial', nowIso())], blQuantity: view.snap.job.cargo.quantity, notes: 'Hydrostatic values: SIMULATED demo table.' };
    updateDraft(view.snap.job.id, (d) => ({ ...d, draftSurvey: d.draftSurvey ?? init }));
  }, [view, editable, ds]);

  // open the first stage that still needs work
  const firstOpen = useMemo(() => {
    if (!ds || !vessel) return undefined;
    for (const k of STAGE_ORDER) {
      const st = ds.stages.find((s) => s.stage === k);
      if (st && !computeStage(vessel, st).ok) return k;
    }
    return ds.stages[ds.stages.length - 1]?.stage;
  }, [ds?.stages.length, vessel]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (firstOpen) setStageKey(firstOpen);
  }, [firstOpen]);

  if (!view) return <MissingJob id={id} />;
  const j = view.snap.job;
  const top = <JobBar view={view} current="draft" items={ev?.items} />;
  if (view.status === 'assigned' || view.status === 'accepted')
    return (
      <JobScreen top={top}>
        <NotStarted view={view} />
      </JobScreen>
    );
  if (!ds || !vessel)
    return (
      <JobScreen top={top}>
        <div className="card p-4 text-sm text-ink-muted">{editable ? 'Preparing draft survey…' : 'No draft survey recorded.'}</div>
      </JobScreen>
    );

  const setDs = (fn: (x: DraftSurveyData) => DraftSurveyData) => updateDraft(j.id, (d) => ({ ...d, draftSurvey: fn(d.draftSurvey ?? ds) }));
  const stage = ds.stages.find((s) => s.stage === stageKey) ?? ds.stages[0];
  const res = computeStage(vessel, stage);
  const setStage = (s: DraftStage) => setDs((x) => ({ ...x, stages: x.stages.map((y) => (y.stage === s.stage ? s : y)) }));
  const addStage = (k: DraftStage['stage']) => {
    const prev = ds.stages.find((s) => s.stage === 'intermediate') ?? ds.stages.find((s) => s.stage === 'initial');
    const st = emptyStage(k, nowIso());
    if (prev) st.deductibles = { ...prev.deductibles, ballast: k === 'final' ? 0 : prev.deductibles.ballast };
    setDs((x) => ({ ...x, stages: [...x.stages, st].sort((a, b) => STAGE_ORDER.indexOf(a.stage) - STAGE_ORDER.indexOf(b.stage)) }));
    setStageKey(k);
    toast.info(`${STAGE_LABEL[k]} stage added`, 'Deductibles copied from the previous stage – update them from new soundings.');
  };
  const photos = view.evidence.filter((e) => e.category === 'draft_mark');

  const tabs = (
    <div className="flex flex-wrap items-center gap-1.5">
      {STAGE_ORDER.map((k) => {
        const st = ds.stages.find((s) => s.stage === k);
        if (!st)
          return editable && (k !== 'intermediate' || !ds.stages.some((s) => s.stage === 'final')) ? (
            <button key={k} className="inline-flex items-center gap-1 rounded-full border border-dashed border-ocean-300 px-3 py-1.5 text-xs font-semibold text-ocean" onClick={() => addStage(k)}>
              <Plus className="h-3.5 w-3.5" /> {STAGE_LABEL[k]}
            </button>
          ) : null;
        const ok = computeStage(vessel, st).ok;
        return (
          <button key={k} className={clsx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold', stageKey === k ? 'border-navy bg-navy text-white' : 'border-line bg-white text-ink')} onClick={() => setStageKey(k)}>
            {ok ? <Check className={clsx('h-3.5 w-3.5', stageKey === k ? 'text-teal-300' : 'text-teal-600')} /> : <span className="h-2 w-2 rounded-full bg-amber-400" />}
            {STAGE_LABEL[k]}
          </button>
        );
      })}
      <span className="ml-auto">
        <HydroTableButton vessel={vessel} />
      </span>
    </div>
  );

  return (
    <>
      <SplitView
        top={top}
        left={
          <div className="space-y-4">
            {tabs}
            <StageEditor stage={stage} onChange={setStage} editable={editable} onAi={() => setAi(true)} />
            {editable && stage.stage !== 'initial' && (
              <button className="btn-ghost btn-sm text-red-600" onClick={() => setDel(true)}>
                <Trash2 className="h-3.5 w-3.5" /> {`Remove ${STAGE_LABEL[stage.stage].toLowerCase()} stage`}
              </button>
            )}
          </div>
        }
        right={
          <div className="space-y-4">
            <StageResultView res={res} stage={stage.stage} />
            <SurveySummary vessel={vessel} data={ds} historyConstants={historyConstants} editable={editable} onBl={(n) => setDs((x) => ({ ...x, blQuantity: Number.isFinite(n) ? n : undefined }))} onOperation={(o) => setDs((x) => ({ ...x, operation: o }))} />
            <HydroDisclaimer />
          </div>
        }
        bar={<ActionBar view={view} percent={ev?.percent} />}
      />
      <AiDraftReader open={ai} onClose={() => setAi(false)} vessel={vessel} data={ds} stageKey={stage.stage} photos={photos} jobId={j.id} onApply={(r) => { setStage({ ...stage, readings: r, aiAssisted: true }); toast.info('Suggested readings applied', 'Verify each value against the draft marks before saving.'); }} />
      <ConfirmDialog
        open={del}
        onClose={() => setDel(false)}
        tone="danger"
        title={`Remove ${STAGE_LABEL[stage.stage].toLowerCase()} stage?`}
        confirmLabel="Remove"
        onConfirm={() => {
          setDs((x) => ({ ...x, stages: x.stages.filter((s) => s.stage !== stage.stage) }));
          setStageKey('initial');
        }}
      />
    </>
  );
}
