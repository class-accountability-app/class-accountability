import { describe, expect, it } from 'vitest'
import {
  activeTab,
  classesHref,
  classHref,
  hidesTabBar,
  isOutsideApp,
  showsHeaderSignOutOnPhones,
  tabHref,
  isTeacherOnly,
  showsClassBar,
  showsRefusedEntries,
} from './nav'

describe('classesHref', () => {
  it('opens the class directly when the student is in exactly one', () => {
    expect(classesHref([{ id: 'c1', inTeam: false }])).toBe('/classes/c1')
  })

  it('opens the team board of that one class once the student is in a team', () => {
    expect(classesHref([{ id: 'c1', inTeam: true }])).toBe('/classes/c1/project')
  })

  it('opens the class list for none or several', () => {
    expect(classesHref([])).toBe('/classes')
    expect(classesHref([{ id: 'c1', inTeam: true }, { id: 'c2', inTeam: false }])).toBe('/classes')
  })
})

describe('classHref', () => {
  it('is the board for a class where I am in a team, else the class page', () => {
    expect(classHref({ id: 'c1', inTeam: true })).toBe('/classes/c1/project')
    expect(classHref({ id: 'c1', inTeam: false })).toBe('/classes/c1')
  })
})

describe('tabHref', () => {
  it('maps every tab to its page', () => {
    expect(tabHref('home', [])).toBe('/')
    expect(tabHref('classes', [{ id: 'c1', inTeam: false }])).toBe('/classes/c1')
    expect(tabHref('nudges', [])).toBe('/nudges')
    expect(tabHref('settings', [])).toBe('/settings')
  })
})

describe('activeTab', () => {
  it.each([
    ['/', 'home'],
    ['/classes', 'classes'],
    ['/classes/c1', 'classes'],
    ['/classes/c1/progress', 'classes'],
    ['/nudges', 'nudges'],
    ['/settings', 'settings'],
    ['/privacy', null],
    ['/classesfoo', null],
  ])('%s → %s', (pathname, tab) => {
    expect(activeTab(pathname)).toBe(tab)
  })
})

describe('isOutsideApp', () => {
  it.each(['/login', '/auth/confirm', '/auth/signout', '/welcome'])('%s is outside', (p) => {
    expect(isOutsideApp(p)).toBe(true)
  })

  it.each(['/', '/classes', '/settings', '/loginhelp', '/welcomepack', '/join/K7M3Q9TX'])(
    '%s is inside',
    (p) => {
      expect(isOutsideApp(p)).toBe(false)
    }
  )
})

describe('hidesTabBar', () => {
  it.each(['/login', '/auth/confirm', '/welcome', '/join/K7M3Q9TX', '/join', '/team/K7M3Q9TX', '/start/pod'])('%s has no tab bar', (p) => {
    expect(hidesTabBar(p)).toBe(true)
  })

  it.each(['/', '/classes/c1', '/joinus', '/settings', '/starter'])('%s has the tab bar', (p) => {
    expect(hidesTabBar(p)).toBe(false)
  })
})

describe('showsHeaderSignOutOnPhones', () => {
  it('only where there is no tab bar to reach 設定 from', () => {
    expect(showsHeaderSignOutOnPhones('/welcome')).toBe(true)
    expect(showsHeaderSignOutOnPhones('/join/K7M3Q9TX')).toBe(true)
    expect(showsHeaderSignOutOnPhones('/start/pod')).toBe(true)
    expect(showsHeaderSignOutOnPhones('/')).toBe(false)
    expect(showsHeaderSignOutOnPhones('/settings')).toBe(false)
  })
})

describe('showsClassBar', () => {
  it('is only on the class page and the board, not on the pages inside', () => {
    for (const path of ['/classes/abc', '/classes/abc/project']) expect(showsClassBar(path)).toBe(true)
    for (const path of ['/classes', '/classes/abc/project/checkin', '/classes/abc/project/tasks/new', '/classes/abc/teams/xyz']) {
      expect(showsClassBar(path)).toBe(false)
    }
  })
})

describe('showsRefusedEntries', () => {
  it('is on Home and the board, never over the editor', () => {
    for (const path of ['/', '/classes/abc', '/classes/abc/project']) expect(showsRefusedEntries(path)).toBe(true)
    for (const path of ['/classes/abc/project/tasks/t/write', '/settings', '/login']) {
      expect(showsRefusedEntries(path)).toBe(false)
    }
  })
})

describe('isTeacherOnly', () => {
  it('is an organizer who studies in no class', () => {
    expect(isTeacherOnly('teacher', ['organizer', 'organizer'])).toBe(true)
    expect(isTeacherOnly('teacher', []), 'before the first class').toBe(true)
    expect(isTeacherOnly('teacher', ['organizer', 'student']), 'from before 0072').toBe(false)
    expect(isTeacherOnly('student', ['student'])).toBe(false)
    expect(isTeacherOnly('student', [])).toBe(false)
    expect(isTeacherOnly(null, [])).toBe(false)
  })
})
