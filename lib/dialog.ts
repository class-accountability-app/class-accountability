// Opening and closing the app's pop-ups, with the animations of .pop-up,
// .quick-sheet and .menu-details in globals.css. What is closed is gone at
// once, so the closing animation has to come first: data-closing starts it.
const CLOSING = 'data-closing'

export function openDialog(dialog: HTMLDialogElement | null): void {
  if (!dialog) return
  // Opened again while it was closing: it stays.
  dialog.removeAttribute(CLOSING)
  if (!dialog.open) dialog.showModal()
}

export function closeDialog(dialog: HTMLDialogElement | null): void {
  // Its own animations and its backdrop's, not those of what is inside.
  if (dialog) leave(dialog, dialog, () => dialog.close())
}

// The list under a <details class="menu-details">.
export function closeMenu(menu: HTMLDetailsElement): void {
  leave(menu, menu.querySelector('ul'), () => (menu.open = false))
}

function leave(popUp: HTMLDialogElement | HTMLDetailsElement, moving: Element | null, close: () => void): void {
  if (!popUp.open || popUp.hasAttribute(CLOSING)) return
  popUp.setAttribute(CLOSING, '')
  const finish = () => {
    if (!popUp.hasAttribute(CLOSING)) return
    close()
    popUp.removeAttribute(CLOSING)
  }
  const leaving = popUp
    .getAnimations({ subtree: true })
    .filter((a) => a.effect instanceof KeyframeEffect && a.effect.target === moving)
  // Reduced motion: there are none.
  if (leaving.length === 0) return finish()
  // Never stuck open, whatever happens to the animation.
  const late = setTimeout(finish, 500)
  void Promise.allSettled(leaving.map((a) => a.finished)).then(() => {
    clearTimeout(late)
    finish()
  })
}
