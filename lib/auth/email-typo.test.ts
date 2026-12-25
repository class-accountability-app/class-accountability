import { describe, expect, it } from 'vitest'
import { suggestEmail } from './email-typo'

describe('suggestEmail', () => {
  it.each([
    ['gmaill.com', 'gmail.com'], // one letter too many
    ['gmai.com', 'gmail.com'], // one missing
    ['gnail.com', 'gmail.com'], // one wrong
    ['gmial.com', 'gmail.com'], // two swapped
    ['gmail.con', 'gmail.com'],
    ['gmail.co', 'gmail.com'],
    ['gmailcom', 'gmail.com'],
    ['gmail.co.jp', 'gmail.com'], // Gmail has no Japanese ending
    ['andrew.ac.jo', 'andrew.ac.jp'],
    ['andrwe.ac.jp', 'andrew.ac.jp'],
    ['yaho.co.jp', 'yahoo.co.jp'],
    ['iclould.com', 'icloud.com'],
    ['outlok.jp', 'outlook.jp'],
    ['docomo.ne.jpp', 'docomo.ne.jp'],
  ])('%s: asks about %s', (typed, meant) => {
    expect(suggestEmail(`taro@${typed}`)).toBe(`taro@${meant}`)
  })

  it.each([
    'andrew.ac.jp',
    'gmail.com',
    'GMAIL.COM',
    'yahoo.co.jp',
    'yahoo.com',
    'outlook.jp',
    'outlook.com',
    // Real services that look like a slip
    'mail.com',
    'email.com',
    'ymail.com',
    'googlemail.com',
    // Unlike anything on the list
    'example.com',
    'kyoto-u.ac.jp',
    'andrew.cmu.edu',
    'yahoo.co.uk',
    'hotmail.fr',
    'me.com',
    'au.com',
    'i.softbank.jp',
  ])('%s: asks nothing', (domain) => {
    expect(suggestEmail(`taro@${domain}`)).toBeNull()
  })

  it('keeps the part before the @ as typed', () => {
    expect(suggestEmail('Taro.Y+uni@GMAILL.com')).toBe('Taro.Y+uni@gmail.com')
  })

  it.each(['', 'taro', 'gmaill.com', '@gmaill.com', 'taro@'])('"%s" is not an address yet: asks nothing', (typed) => {
    expect(suggestEmail(typed)).toBeNull()
  })
})
