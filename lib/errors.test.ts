import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  DB_CODES,
  codeErrorKeyFor,
  confirmOutcomeFor,
  errorKeyFor,
  loginErrorKeyFor,
  redactEmails,
  toErrorKey,
} from './errors'
import ja from '@/messages/ja.json'
import en from '@/messages/en.json'

function captureLog() {
  return vi.spyOn(console, 'error').mockImplementation(() => {})
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('signup email-domain trigger', () => {
  const triggerError = {
    code: '23514',
    message: 'Signup is limited to andrew.ac.jp email addresses.',
  }
  // What the browser actually receives from signInWithOtp when the trigger fires.
  const authWrappedError = {
    code: 'unexpected_failure',
    message: 'Database error saving new user',
    status: 500,
  }

  it('maps the raw trigger exception to the domain message', () => {
    expect(errorKeyFor(triggerError)).toBe('emailDomain')
    expect(ja.errors.emailDomain).toContain('@andrew.ac.jp')
    expect(en.errors.emailDomain).toContain('@andrew.ac.jp')
  })

  it('maps the Supabase Auth wrapper of that trigger error the same way', () => {
    expect(errorKeyFor(authWrappedError)).toBe('emailDomain')
  })

  it('maps the same way on the server, and logs code + message there', () => {
    const log = captureLog()
    expect(toErrorKey('someAction', triggerError)).toBe('emailDomain')
    expect(log).toHaveBeenCalledWith(
      '[someAction] code=23514 message=Signup is limited to andrew.ac.jp email addresses.'
    )
  })
})

describe('loginErrorKeyFor (signInWithOtp in the browser)', () => {
  // supabase-js reports the trigger's HTTP 500 like this, body unread.
  const retryable500 = { name: 'AuthRetryableFetchError', message: '{}', status: 500 }

  it('reads a 500 for a non-university address as the domain-trigger error', () => {
    expect(loginErrorKeyFor(retryable500, 'taro@gmail.com')).toBe('emailDomain')
    expect(loginErrorKeyFor(retryable500, ' Taro@Example.COM ')).toBe('emailDomain')
  })

  it('says no email can be sent for a 500 with a university address (an outage, or no emails left)', () => {
    expect(loginErrorKeyFor(retryable500, '23b0000@andrew.ac.jp')).toBe('loginEmailDown')
    expect(loginErrorKeyFor(retryable500, '23B0000@ANDREW.AC.JP')).toBe('loginEmailDown')
  })

  it('does not treat look-alike domains as the university', () => {
    expect(loginErrorKeyFor(retryable500, 'x@andrew.ac.jp.evil.com')).toBe('emailDomain')
    expect(loginErrorKeyFor(retryable500, 'x@notandrew.ac.jp')).toBe('emailDomain')
  })

  it('still maps rate limits and other known errors normally', () => {
    expect(loginErrorKeyFor({ message: 'Too many requests', status: 429 }, 'taro@gmail.com')).toBe(
      'networkBusy'
    )
    expect(loginErrorKeyFor({ code: 'email_address_invalid', message: 'x', status: 400 }, 'a@b')).toBe(
      'emailInvalid'
    )
  })

  it('maps the trigger message itself if Supabase ever passes it through', () => {
    expect(
      loginErrorKeyFor(
        { code: '23514', message: 'Signup is limited to andrew.ac.jp email addresses.', status: 500 },
        'taro@gmail.com'
      )
    ).toBe('emailDomain')
  })

  describe('while sign-up is open to any address (0056 switch off)', () => {
    it('never blames the domain for a 500', () => {
      expect(loginErrorKeyFor(retryable500, 'taro@gmail.com', false)).toBe('loginEmailDown')
      expect(loginErrorKeyFor({ message: 'Database error saving new user', status: 500 }, 'taro@gmail.com', false)).toBe(
        'loginEmailDown'
      )
      expect(loginErrorKeyFor({ message: 'Database error saving new user' }, 'taro@gmail.com', false)).toBe('generic')
    })

    it('still maps rate limits and invalid addresses', () => {
      expect(loginErrorKeyFor({ message: 'Too many requests', status: 429 }, 'taro@gmail.com', false)).toBe(
        'networkBusy'
      )
      expect(
        loginErrorKeyFor({ code: 'email_address_invalid', message: 'x', status: 400 }, 'a@b', false)
      ).toBe('emailInvalid')
    })
  })
})

describe('errorKeyFor (client login)', () => {
  it('never logs', () => {
    const log = captureLog()
    errorKeyFor({ code: 'XX000', message: 'internal error' })
    expect(log).not.toHaveBeenCalled()
  })

  it('explains a failed bot check, on the first send too', () => {
    const failed = { code: 'captcha_failed', message: 'captcha protection: request disallowed', status: 400 }
    expect(errorKeyFor(failed)).toBe('botCheckFailed')
    expect(loginErrorKeyFor(failed, 'taro@gmail.com', false)).toBe('botCheckFailed')
  })

  it('maps the limits of 0070', () => {
    expect(errorKeyFor({ code: 'SP026', message: 'x' })).toBe('projectTasksFull')
    expect(errorKeyFor({ code: 'SP027', message: 'x' })).toBe('teamProjectsFull')
    expect(errorKeyFor({ code: 'SP028', message: 'x' })).toBe('teacherCannotJoin')
    expect(errorKeyFor({ code: 'SP029', message: 'x' })).toBe('studentCannotTeach')
    expect(errorKeyFor({ code: 'SP025', message: 'x' }, { [DB_CODES.dailyLimit]: 'pollDailyLimit' })).toBe('pollDailyLimit')
  })

  it('maps rate limits by code or by a bare 429', () => {
    expect(errorKeyFor({ code: 'over_email_send_rate_limit', message: 'x' })).toBe('rateLimited')
    expect(errorKeyFor({ message: 'Too many requests', status: 429 })).toBe('rateLimited')
  })

  it('maps anything else to the generic message', () => {
    expect(errorKeyFor({ code: 'unexpected_failure', message: 'Something broke', status: 500 })).toBe(
      'generic'
    )
  })
})

// 30 requests in 5 minutes from one IP address, e.g. a class on campus Wi-Fi.
const perIpLimit = { code: 'over_request_rate_limit', message: 'Request rate limit reached', status: 429 }
// What Supabase returns for a wrong code and for an expired one: the same.
const otpExpired = { code: 'otp_expired', message: 'Token has expired or is invalid', status: 403 }

describe('codeErrorKeyFor (verifyOtp with the 6-digit code)', () => {
  it('maps a wrong or expired code to one message', () => {
    expect(codeErrorKeyFor(otpExpired)).toBe('codeInvalid')
  })

  it('blames the shared network, not the student, for the per-IP limit', () => {
    expect(codeErrorKeyFor(perIpLimit)).toBe('networkBusy')
  })

  it('keeps an outage generic', () => {
    expect(codeErrorKeyFor({ message: '{}', status: 500 })).toBe('generic')
  })
})

describe('the limits a class can meet on its first day', () => {
  it('tells the three apart when a code is sent', () => {
    const send = (error: Parameters<typeof loginErrorKeyFor>[0]) => loginErrorKeyFor(error, 'a@andrew.ac.jp', false)
    expect(send(perIpLimit)).toBe('networkBusy')
    expect(
      send({
        code: 'over_email_send_rate_limit',
        message: 'For security purposes, you can only request this after 42 seconds.',
        status: 429,
      })
    ).toBe('resendTooSoon')
    expect(send({ code: 'over_email_send_rate_limit', message: 'email rate limit exceeded', status: 429 })).toBe(
      'loginEmailDown'
    )
  })

  it('keeps a lost connection apart from an email that can’t be sent', () => {
    expect(loginErrorKeyFor({ message: 'Failed to fetch', status: 0 }, 'a@andrew.ac.jp', false)).toBe('generic')
  })
})

describe('confirmOutcomeFor (the email button)', () => {
  it('shows the expired screen for a used, expired or bogus token', () => {
    expect(confirmOutcomeFor(otpExpired)).toBe('expired')
    expect(confirmOutcomeFor({ code: 'validation_failed', message: 'x', status: 400 })).toBe('expired')
  })

  it('keeps the button for a rate limit', () => {
    expect(confirmOutcomeFor(perIpLimit)).toBe('networkBusy')
  })

  it('keeps the button for a network failure or an outage', () => {
    expect(confirmOutcomeFor({ message: 'Failed to fetch', status: 0 })).toBe('generic')
    expect(confirmOutcomeFor({ message: '{}', status: 503 })).toBe('generic')
    expect(confirmOutcomeFor({ message: 'no status' })).toBe('generic')
  })
})

describe('toErrorKey', () => {
  it('never logs an email address', () => {
    const log = captureLog()
    const key = toErrorKey('someAction', {
      code: 'email_address_invalid',
      message: 'Email address "taro.yamada@gmail.com" is invalid',
    })
    expect(key).toBe('emailInvalid')
    const logged = log.mock.calls.flat().join(' ')
    expect(logged).not.toContain('taro.yamada@gmail.com')
    expect(logged).toContain('code=email_address_invalid')
  })

  it('lets the call site give a code a specific meaning', () => {
    captureLog()
    expect(
      toErrorKey('sendInvite', { code: DB_CODES.uniqueViolation, message: 'duplicate key' }, {
        [DB_CODES.uniqueViolation]: 'invitePending',
      })
    ).toBe('invitePending')
  })

  it('maps the nudge-limit trigger when the call site asks for it', () => {
    captureLog()
    const triggerError = {
      code: DB_CODES.nudgeLimit,
      message: 'Nudge limit reached: 3 per recipient per 24 hours.',
    }
    expect(toErrorKey('sendNudge', triggerError, { [DB_CODES.nudgeLimit]: 'nudgeLimit' })).toBe(
      'nudgeLimit'
    )
  })

  it('maps delete_my_account refusing an organizer with students', () => {
    captureLog()
    const refusal = { code: DB_CODES.organizerHasStudents, message: 'organizer of a class with students' }
    expect(
      toErrorKey('deleteAccount', refusal, { [DB_CODES.organizerHasStudents]: 'organizerHasStudents' })
    ).toBe('organizerHasStudents')
    expect(ja.errors.organizerHasStudents).toBeTruthy()
    expect(en.errors.organizerHasStudents).toBeTruthy()
  })

  it('maps RLS denials and rate limits', () => {
    captureLog()
    expect(toErrorKey('x', { code: '42501', message: 'new row violates row-level security policy' })).toBe(
      'notAllowed'
    )
    expect(toErrorKey('x', { code: 'over_email_send_rate_limit', message: 'rate limited' })).toBe(
      'rateLimited'
    )
  })

  it('falls back to a generic message for anything unrecognised, including null', () => {
    captureLog()
    expect(toErrorKey('x', { code: 'XX000', message: 'internal error' })).toBe('generic')
    expect(toErrorKey('x', null)).toBe('generic')
  })
})

describe('redactEmails', () => {
  it('replaces every address', () => {
    expect(redactEmails('a@b.jp and "c.d@andrew.ac.jp"')).toBe('[email] and "[email]"')
  })
})
