import clsx from 'clsx';
import logo from '@/assets/sucofindo-logo.png';
import logoWhite from '@/assets/sucofindo-logo-white.png';

export function SucofindoLogo({ height = 28, white, className }: { height?: number; white?: boolean; className?: string }) {
  return <img src={white ? logoWhite : logo} alt="SUCOFINDO" style={{ height }} className={clsx('w-auto select-none', className)} draggable={false} />;
}

/** Product lockup: SUCOFINDO logo | MARINE ONE + app name. */
export function BrandLockup({ app, white, compact, className, appClassName }: { app?: string; white?: boolean; compact?: boolean; className?: string; appClassName?: string }) {
  return (
    <div className={clsx('flex shrink-0 items-center gap-2.5 whitespace-nowrap', className)}>
      <SucofindoLogo height={compact ? 24 : 30} white={white} />
      <span className={clsx('h-7 w-px', white ? 'bg-white/25' : 'bg-line')} />
      <div className="leading-none">
        <div className={clsx('font-heading text-[15px] font-bold tracking-[0.08em]', white ? 'text-white' : 'text-navy')}>
          MARINE <span className={white ? 'text-teal-300' : 'text-ocean'}>ONE</span>
        </div>
        {app && <div className={clsx('mt-1 text-2xs font-medium uppercase tracking-wider', white ? 'text-white/60' : 'text-ink-muted', appClassName)}>{app}</div>}
      </div>
    </div>
  );
}
