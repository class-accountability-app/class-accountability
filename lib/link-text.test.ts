import { describe, expect, it } from 'vitest'
import { linkParts } from './link-text'

const links = (text: string) => linkParts(text).flatMap((p) => (p.href ? [p.href] : []))

describe('linkParts', () => {
  it('leaves text without an address alone', () => {
    expect(linkParts('来週は休講です。')).toEqual([{ text: '来週は休講です。' }])
    expect(linkParts('')).toEqual([])
  })

  it('finds an address in the middle and keeps every other character', () => {
    const text = '資料はこちら：\nhttps://example.com/a?b=1&c=2#d\nよろしくお願いします。'
    expect(linkParts(text)).toEqual([
      { text: '資料はこちら：\n' },
      { text: 'https://example.com/a?b=1&c=2#d', href: 'https://example.com/a?b=1&c=2#d' },
      { text: '\nよろしくお願いします。' },
    ])
    expect(linkParts(text).map((p) => p.text).join('')).toBe(text)
  })

  it('stops where Japanese or the sentence goes on', () => {
    expect(links('https://example.com/xを見てください')).toEqual(['https://example.com/x'])
    expect(links('「https://example.com/x」と https://example.org。')).toEqual(['https://example.com/x', 'https://example.org'])
    expect(links('See https://example.com/x, then (https://example.org/y).')).toEqual(['https://example.com/x', 'https://example.org/y'])
    expect(links('https://example.com/a_(b)')).toEqual(['https://example.com/a_(b)'])
  })

  it('makes a link of web addresses only', () => {
    expect(links('javascript:alert(1) data:text/html,x mailto:a@example.com ftp://example.com')).toEqual([])
    expect(links('https:// http://localhost https://')).toEqual([])
    expect(links('<a href="https://example.com/x">x</a>')).toEqual(['https://example.com/x'])
  })
})
