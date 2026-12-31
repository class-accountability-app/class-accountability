import { getTranslations } from 'next-intl/server'
import { card, rise } from './parts'

// The join link, code and QR a teacher gets with a class, on /teachers.
// Every value is an example.
export async function ClassLinkCard() {
  const t = await getTranslations('forTeachers.classLink')
  return (
    <figure className={`${card} relative m-0 flex flex-col gap-4 p-6 lg:p-8`} style={rise(0.35, 0.6)}>
      <figcaption className="sr-only">{t('figureLabel')}</figcaption>
      <div aria-hidden className="flex flex-col gap-4">
        <span className="absolute top-[18px] right-5 rounded-lg border border-dashed border-outline px-2 py-0.5 font-meta text-[11px] text-muted">
          {t('example')}
        </span>
        <div className="pr-14 font-heading text-lg font-bold lg:text-xl">{t('cardTitle')}</div>
        <div className="flex items-stretch gap-2">
          <div className="flex h-11 min-w-0 grow items-center overflow-hidden rounded-lg border border-border bg-surface-container px-3 font-meta text-sm whitespace-nowrap">
            {t('link')}
          </div>
          <span className="inline-flex h-11 shrink-0 items-center rounded-full border border-outline bg-surface px-5 text-sm font-medium text-accent-text">
            {t('copy')}
          </span>
        </div>
        <div className="flex items-baseline gap-3 font-meta">
          <span className="text-sm text-muted">{t('codeLabel')}</span>
          <span className="text-xl font-bold tracking-[0.12em]">{t('code')}</span>
        </div>
        <div className="flex flex-wrap items-center gap-4 lg:gap-[18px]">
          <ExampleQr />
          <div className="flex flex-col items-start gap-3">
            <p className="max-w-[12em] text-[15px] leading-[1.6] font-semibold text-muted">{t('qrNote')}</p>
            <span className="inline-flex h-11 items-center rounded-full border border-outline bg-surface px-5 text-sm font-medium text-accent-text">
              {t('present')}
            </span>
          </div>
        </div>
      </div>
    </figure>
  )
}

// A decorative QR-like tile for the example card: finder squares and a fixed
// pattern, not a real code, so nobody scans it to a class that doesn't exist.
function ExampleQr() {
  const cells: [number, number][] = []
  for (let y = 0; y < 25; y++) {
    for (let x = 0; x < 25; x++) {
      const inFinder = (x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16)
      if (!inFinder && (x * 7 + y * 13 + x * y) % 5 < 2) cells.push([x, y])
    }
  }
  const finder = (x: number, y: number) => (
    <g key={`${x}-${y}`}>
      <path d={`M${x} ${y}h7v7h-7z M${x + 1} ${y + 1}v5h5v-5z`} fillRule="evenodd" />
      <path d={`M${x + 2} ${y + 2}h3v3h-3z`} />
    </g>
  )
  return (
    <svg width="150" height="150" viewBox="-2 -2 29 29" className="shrink-0 rounded-lg border border-border bg-surface text-ink" fill="currentColor">
      {finder(0, 0)}
      {finder(18, 0)}
      {finder(0, 18)}
      <path d={cells.map(([x, y]) => `M${x} ${y}h1v1h-1z`).join('')} />
    </svg>
  )
}
