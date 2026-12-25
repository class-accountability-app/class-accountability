import { describe, expect, it } from 'vitest'
import en from '../messages/en.json'
import ja from '../messages/ja.json'
import { GLOBAL_ERROR_TEXT } from './global-error-text'

describe('GLOBAL_ERROR_TEXT', () => {
  it('says the same as errorPage in the message files', () => {
    expect(ja.errorPage).toMatchObject(GLOBAL_ERROR_TEXT.ja)
    expect(en.errorPage).toMatchObject(GLOBAL_ERROR_TEXT.en)
  })
})
