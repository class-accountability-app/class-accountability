import { describe, expect, it } from 'vitest'
import { sheetPlacement } from './keyboard-sheet'

describe('sheetPlacement', () => {
  it('leaves the sheet alone while no keyboard is open', () => {
    expect(sheetPlacement({ layoutHeight: 760, height: 760, offsetTop: 0, scale: 1 })).toBeNull()
    expect(sheetPlacement({ layoutHeight: 760, height: 690, offsetTop: 0, scale: 1 })).toBeNull()
  })
  it('puts it inside the visible part, wherever iPhone scrolled that to', () => {
    expect(sheetPlacement({ layoutHeight: 760, height: 420, offsetTop: 0, scale: 1 })).toEqual({ top: 8, maxHeight: 404 })
    expect(sheetPlacement({ layoutHeight: 760, height: 420, offsetTop: 210.4, scale: 1 })).toEqual({ top: 218, maxHeight: 404 })
  })
  it('ignores a bounce above the page', () => {
    expect(sheetPlacement({ layoutHeight: 760, height: 420, offsetTop: -30, scale: 1 })?.top).toBe(8)
  })
  it('is not fooled by pinch zoom', () => {
    expect(sheetPlacement({ layoutHeight: 760, height: 380, offsetTop: 100, scale: 2 })).toBeNull()
  })
})
