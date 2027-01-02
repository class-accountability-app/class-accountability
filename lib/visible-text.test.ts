import { describe, expect, it } from 'vitest'
import { visibleText } from './visible-text'

describe('visibleText', () => {
  it('keeps what somebody can see, without the spaces around it', () => {
    expect(visibleText('  Yui ')).toBe('Yui')
    expect(visibleText('　統計学　')).toBe('統計学')
    expect(visibleText('👩‍💻')).toBe('👩‍💻')
    expect(visibleText('❤️')).toBe('❤️')
    expect(visibleText('한국어')).toBe('한국어')
  })

  it('is empty when nothing would be drawn', () => {
    for (const nothing of ['', '   ', '\u200b', '\u3164', '\uffa0\u115f', '\u2800\u2800', '\u200d\ufe0f', ' \u2060 \u00ad ', '\u202e']) {
      expect(visibleText(nothing), JSON.stringify(nothing)).toBe('')
    }
    expect(visibleText(undefined)).toBe('')
    expect(visibleText(3)).toBe('')
  })
})
