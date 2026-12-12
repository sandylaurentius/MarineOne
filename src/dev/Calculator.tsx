import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import clsx from 'clsx';
import { Calculator as CalcIcon, Check, RotateCcw } from 'lucide-react';
import type { DraftStage, DraftSurveyData } from '@/data/types';
import { useStore } from '@/store/db';
import { computeStage, emptyStage } from '@/lib/draftSurvey';
import { nowIso } from '@/lib/clock';
import { useLocalState, useMediaQuery } from '@/ui/hooks';
import { Callout } from '@/ui/kit';
import { AiDraftReader, HydroDisclaimer, HydroTableButton, STAGE_LABEL, StageEditor, StageResultView, SurveySummary } from './draftParts';
import { useDevUser } from './common';

const blank = (): DraftSurveyData => ({ operation: 'loading', stages: [emptyStage('initial', nowIso()), emptyStage('final', nowIso())] });

/** Standalone draft survey calculator (not linked to a job; nothing is submitted). */
export default function Calculator() {
  const user = useDevUser();
  const [sp, setSp] = useSearchParams();
  const vessels = useStore((s) => Object.values(s.db?.vessels ?? {}).filter((v) => v.hydro).sort((a, b) => a.name.localeCompare(b.name)));
  const vesselId = sp.get('vessel') ?? vessels.find((v) => v.type === 'Bulk Carrier')?.id ?? vessels[0]?.id;
  const vessel = vessels.find((v) => v.id === vesselId);
  const [store, setStore] = useLocalState<Record<string, DraftSurveyData>>(`mo.calc.${user.id}`, {});
  const data = (vesselId && store[vesselId]) || blank();
  const [stageKey, setStageKey] = useState<DraftStage['stage']>('initial');
  const [ai, setAi] = useState(false);
  const tablet = useMediaQuery('(min-width: 900px)');
  const historyConstants = useStore((s) => (vessel ? Object.values(s.db?.vesselRecords ?? {}).filter((r) => r.vesselId === vessel.id && typeof r.constant === 'number').map((r) => r.constant!) : []));
  const setData = (d: DraftSurveyData) => vesselId && setStore({ ...store, [vesselId]: d });
  const stage = data.stages.find((s) => s.stage === stageKey) ?? data.stages[0];
  const res = useMemo(() => (vessel ? computeStage(vessel, stage) : undefined), [vessel, stage]);
  if (!vessel) return <div className="p-4 text-sm text-ink-muted">No vessels available.</div>;

  return (
    <div className="mx-auto max-w-[1200px] space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex items-start gap-3">
          <CalcIcon className="mt-0.5 h-6 w-6 text-ocean" />
          <div>
            <h1 className="page-title">Draft survey calculator</h1>
            <p className="text-xs text-ink-muted">Practice / cross-check tool. Not linked to a job – nothing is submitted. Values are kept on this device.</p>
          </div>
        </div>
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <select
            className="select w-full sm:w-auto"
            value={vesselId}
            onChange={(e) => {
              sp.set('vessel', e.target.value);
              setSp(sp, { replace: true });
            }}
          >
            {vessels.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name} ({v.type})
              </option>
            ))}
          </select>
          <HydroTableButton vessel={vessel} />
          <button className="btn-ghost btn-sm" onClick={() => setData(blank())}>
            <RotateCcw className="h-3.5 w-3.5" /> Clear
          </button>
        </div>
      </div>
      <HydroDisclaimer compact />
      <div className="flex gap-1.5">
        {data.stages.map((s) => {
          const ok = computeStage(vessel, s).ok;
          return (
            <button key={s.stage} className={clsx('inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold', stageKey === s.stage ? 'border-navy bg-navy text-white' : 'border-line bg-white')} onClick={() => setStageKey(s.stage)}>
              {ok ? <Check className="h-3.5 w-3.5 text-teal-500" /> : <span className="h-2 w-2 rounded-full bg-amber-400" />} {STAGE_LABEL[s.stage]}
            </button>
          );
        })}
      </div>
      <div className={clsx('grid gap-4', tablet && 'grid-cols-2')}>
        <StageEditor stage={stage} editable onChange={(s) => setData({ ...data, stages: data.stages.map((x) => (x.stage === s.stage ? s : x)) })} onAi={() => setAi(true)} />
        <div className="space-y-4">
          {res && <StageResultView res={res} stage={stage.stage} />}
          <SurveySummary vessel={vessel} data={data} historyConstants={historyConstants} editable onBl={(n) => setData({ ...data, blQuantity: Number.isFinite(n) ? n : undefined })} onOperation={(o) => setData({ ...data, operation: o })} />
          <Callout tone="info">For a job, use the Draft survey step of the work order – results are then validated, submitted and certified through QA/QC.</Callout>
        </div>
      </div>
      <AiDraftReader open={ai} onClose={() => setAi(false)} vessel={vessel} data={data} stageKey={stage.stage} photos={[]} onApply={(r) => setData({ ...data, stages: data.stages.map((x) => (x.stage === stage.stage ? { ...x, readings: r, aiAssisted: true } : x)) })} />
    </div>
  );
}
