import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, BookOpenCheck, Building2, ClipboardCheck, Monitor, PlayCircle, Smartphone, Tablet, Users } from 'lucide-react';
import type { AppKey } from '@/data/types';
import { useStore } from '@/store/db';
import { login, useSessions, HOME_OF_ROLE, APP_OF_ROLE } from '@/store/session';
import { BrandLockup } from '@/ui/Logo';
import { ResetDemoButton } from '@/ui/ResetDemo';
import { StatusBadge, SimTag, Avatar } from '@/ui/kit';
import { fmtDateTime } from '@/lib/format';
import { LangToggle } from '@/i18n/LangToggle';

const ENTRIES: { app: AppKey; title: string; tagline: string; body: string; icon: typeof Monitor; device: string; personas: string[] }[] = [
  {
    app: 'cc',
    title: 'Command Center',
    tagline: 'Plan, dispatch, review and bill – one Job ID',
    body: 'Executive dashboard, national operations map, Order Hub, dispatch, survey operations, SIMLAB, QA/QC, ERP Pranata billing and operational excellence KPIs.',
    icon: Monitor,
    device: 'Desktop · 1440 px',
    personas: ['u-exec-01', 'u-ops-01', 'u-qa-01', 'u-lab-01', 'u-fin-01'],
  },
  {
    app: 'sim',
    title: 'SIM Customer Portal',
    tagline: 'Request, track and download – self-service',
    body: 'Request services, track every job step by step, download approved certificates and invoices, and raise complaints with SLA tracking.',
    icon: Building2,
    device: 'Desktop & mobile',
    personas: ['u-cus-nsl', 'u-cus-bbe'],
  },
  {
    app: 'dev',
    title: 'DEV Field App',
    tagline: 'Capture in the Field. Verify with Confidence. Deliver Faster.',
    body: 'Digital work orders, safety checklist, Digital Container EIR, Draft Survey calculator, geo-tagged evidence, offline sync and SOS.',
    icon: Smartphone,
    device: 'Phone 390 px · Tablet 1024 px',
    personas: ['u-sv-budi', 'u-sv-agus'],
  },
];

export default function Entry() {
  const db = useStore((s) => s.db)!;
  const sessions = useSessions();
  const nav = useNavigate();
  const featured = db.jobs[db.meta.trackedJobId];
  const draftJob = db.jobs[db.meta.draftDemoJobId];

  const enter = (app: AppKey) => {
    const uid = sessions[app];
    const u = uid ? db.users[uid] : undefined;
    if (u && APP_OF_ROLE[u.role] === app) nav(HOME_OF_ROLE[u.role]);
    else nav(`/login?app=${app}`);
  };

  return (
    <div className="min-h-full bg-canvas">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-5 py-3">
          {/* The bar fills up as the screen narrows: phones keep only the language switch (the featured-job card links to the guide). */}
          <BrandLockup app="Integrated Marine TIC Platform" appClassName="hidden sm:block" />
          <div className="flex items-center gap-2">
            <LangToggle />
            <Link to="/demo" className="btn btn-secondary hidden sm:inline-flex">
              <BookOpenCheck className="h-3.5 w-3.5" /> <span className="lg:hidden">Demo guide</span>
              <span className="hidden lg:inline">Demo guide & device preview</span>
            </Link>
            <ResetDemoButton className="hidden lg:inline-flex" />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-5 pb-10 pt-8">
        <section className="mb-7 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="max-w-2xl">
            <p className="mb-2 text-2xs font-semibold uppercase tracking-[0.14em] text-ocean">MARINE ONE by SUCOFINDO</p>
            <h1 className="font-heading text-[28px] font-bold leading-tight text-navy sm:text-[32px]">One Platform. One Job ID. Seamless Marine Services.</h1>
            <p className="mt-3 text-[15px] leading-relaxed text-ink-soft">
              From customer request to field inspection, laboratory, QA/QC, e-certificate and invoice – every step of a marine survey is linked by a single Job ID across the Command Center, the SIM customer portal and the DEV field app.
            </p>
          </div>
          <div className="card w-full max-w-sm p-4 lg:w-[360px]">
            <div className="mb-2 flex items-center justify-between">
              <p className="card-title">Featured demo job</p>
              {featured ? <StatusBadge status={featured.status} /> : <span className="badge bg-slate-100 text-slate-500">Not submitted yet</span>}
            </div>
            <p className="num font-heading text-lg font-bold text-navy">{db.meta.trackedJobId}</p>
            <p className="text-xs text-ink-soft">Container Condition / Damage Survey · MV Nusantara Star · Tanjung Priok · DEMU 123456-7</p>
            {featured && <p className="mt-1 text-2xs text-ink-muted">Last update {fmtDateTime(featured.updatedAt)}</p>}
            {draftJob && (
              <p className="mt-2 border-t border-line pt-2 text-xs text-ink-soft">
                Second demo: <span className="num font-semibold text-navy">{draftJob.id}</span> · Draft Survey, MV Borneo Pride (Taboneo) <StatusBadge status={draftJob.status} className="ml-1" />
              </p>
            )}
            <Link to="/demo" className="btn btn-primary mt-3 w-full">
              <PlayCircle className="h-4 w-4" /> Open guided demo (20 steps)
            </Link>
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          {ENTRIES.map((e) => {
            const Icon = e.icon;
            return (
              <article key={e.app} className="card flex flex-col p-5">
                <div className="mb-3 flex items-center justify-between">
                  <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-navy text-white">
                    <Icon className="h-5 w-5" />
                  </span>
                  <span className="text-2xs font-medium text-ink-muted">
                    {e.app === 'dev' ? <Tablet className="mr-1 inline h-3 w-3" /> : null}
                    {e.device}
                  </span>
                </div>
                <h2 className="font-heading text-lg font-semibold text-navy">{e.title}</h2>
                <p className="mt-0.5 text-[13px] font-medium text-ocean-700">{e.tagline}</p>
                <p className="mt-2 flex-1 text-[13px] leading-relaxed text-ink-soft">{e.body}</p>
                <div className="mt-4 border-t border-line pt-3">
                  <p className="mb-2 flex items-center gap-1 text-2xs font-semibold uppercase tracking-wide text-ink-muted">
                    <Users className="h-3 w-3" /> Quick demo sign-in
                  </p>
                  <div className="flex flex-col gap-1">
                    {e.personas.map((pid) => {
                      const u = db.users[pid];
                      if (!u) return null;
                      return (
                        <button
                          key={pid}
                          className="flex items-center gap-2.5 rounded-md px-1.5 py-1.5 text-left hover:bg-canvas"
                          onClick={() => {
                            login(e.app, u.id);
                            nav(HOME_OF_ROLE[u.role]);
                          }}
                        >
                          <Avatar name={u.name} size={26} tone={e.app === 'sim' ? 'ocean' : e.app === 'dev' ? 'teal' : 'navy'} />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-[13px] font-medium text-ink">{db.roles[u.role]?.name}</span>
                            <span className="block truncate text-2xs text-ink-muted">{u.persona ?? u.name}</span>
                          </span>
                          <ArrowRight className="h-3.5 w-3.5 text-ink-muted" />
                        </button>
                      );
                    })}
                  </div>
                </div>
                <button className="btn btn-navy mt-3 w-full" onClick={() => enter(e.app)}>
                  Enter {e.title} <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </article>
            );
          })}
        </section>

        <section className="mt-6 card flex flex-col gap-3 p-4 md:flex-row md:items-center md:justify-between">
          <div className="flex items-start gap-3">
            <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-teal-600" />
            <div>
              <p className="text-[13px] font-semibold text-ink">One Job ID across the ecosystem</p>
              <p className="text-xs text-ink-muted">eProject · SIMLAB · e-Certificate · ERP Pranata · AIS vessel feed · DEV device sync</p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <SimTag>Simulated integrations</SimTag>
            <span className="text-2xs text-ink-muted">No connection to production SUCOFINDO systems</span>
          </div>
        </section>

        <footer className="mt-8 flex flex-col gap-2 border-t border-line pt-4 text-2xs text-ink-muted md:flex-row md:justify-between">
          <p>Prototype for management demonstration · FLP 2026 Group 9. People, customers, vessels and operational figures are fictional demo data.</p>
          <p>Data is stored locally in this browser. <ResetDemoButton className="ml-1 !px-2 !py-1 md:hidden" label="Reset" /></p>
        </footer>
      </main>
    </div>
  );
}
