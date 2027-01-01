// The two button looks (Prompt 11b), in the soft pastel shape since
// 2026-11-06: a filled Umbra pill (primary) and a white pill with an Umbra
// outline (secondary). One primary per screen area, so ＋記録 never has a
// competing filled button next to it. Both are 48px tall. The third one is for
// the small actions on the students' pages (2027-01-01), instead of underlined
// words.
export const primaryButtonClass =
  'btn inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-full bg-accent px-6 text-[15px] font-semibold whitespace-nowrap text-white disabled:opacity-50'

export const secondaryButtonClass =
  'inline-flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-full bg-surface px-6 text-ink text-[15px] font-semibold whitespace-nowrap shadow-[inset_0_0_0_2px_var(--ink)] hover:bg-surface-container disabled:opacity-50'

// Added to one of the two above when its words can be wider than a phone (a
// long name, a long sentence): they take a second line instead of being cut off
// or sticking out of the card (2027-01-01).
export const wrappingButtonClass = 'h-auto! min-h-12 max-w-full py-2.5 leading-6 text-balance whitespace-normal! [overflow-wrap:anywhere]'

// Looks 36px tall, but takes taps over 44px: the 4px above and below it are its
// own (`.btn-small::after` in globals.css), which is what `my-1` keeps free. It
// gives a little when pressed. A link inside a sentence, a web address and a
// name in a list stay underlined.
export const smallButtonClass =
  'btn-small relative my-1 inline-flex min-h-9 max-w-full items-center justify-center gap-1.5 rounded-full bg-surface px-3.5 py-1 text-[13px] leading-5 font-semibold text-ink shadow-[inset_0_0_0_1px_var(--outline)] hover:bg-surface-container disabled:opacity-50'

// A project to go to or switch to: its title, its day under it. The one on
// screen is filled instead (project-switcher.tsx).
export const projectPillClass =
  'inline-flex min-h-11 max-w-full flex-col items-start justify-center rounded-2xl px-4 py-1.5 text-left text-sm font-semibold [overflow-wrap:anywhere]'
export const projectPillOpenClass = 'bg-surface text-ink shadow-[inset_0_0_0_1.5px_var(--ink)] hover:bg-surface-container disabled:opacity-60'
