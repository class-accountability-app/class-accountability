import { describe, expect, it } from 'vitest'
import ja from '@/messages/ja.json'
import en from '@/messages/en.json'
import { PUSH_TEXT, announcementText, pollCreatedText, dueSoonText, checkinDueText, pollVoteText, meetingCancelledText, meetingFixedText, meetingMovedText, meetingReminderText, pushText, stalledTaskText, taskGivenText, taskStuckText } from './push-text'

describe('pushText', () => {
  it('names the sender in Japanese', () => {
    expect(pushText('ja', 1, '佐藤')).toEqual({
      title: 'Study Pods',
      body: '佐藤さんから声かけが届きました',
    })
  })

  it('names the sender in English', () => {
    expect(pushText('en', 1, 'Aki')).toEqual({ title: 'Study Pods', body: 'Aki sent you a nudge' })
  })

  it('summarises the overnight nudges in both languages', () => {
    expect(pushText('ja', 3, null).body).toBe('夜のあいだに声かけが3件届きました')
    expect(pushText('en', 3, null).body).toBe('3 nudges arrived overnight')
  })

  it('falls back when the name is missing', () => {
    expect(pushText('ja', 1, null).body).toBe('仲間から声かけが届きました')
    expect(pushText('en', 1, null).body).toBe('A teammate sent you a nudge')
  })

  it('treats an unknown locale as Japanese', () => {
    expect(pushText('fr', 1, 'Aki').body).toBe('Akiさんから声かけが届きました')
  })

  it('inserts a name literally, even with $ patterns', () => {
    expect(pushText('en', 1, '$&$1').body).toBe('$&$1 sent you a nudge')
  })

  it('reminds on check-in day without naming anything', () => {
    expect(checkinDueText('ja').body).toBe('今日はチェックインの日です。チームに進み具合を共有しましょう')
    expect(checkinDueText('en').body).toBe('Check-in day: share your progress with your team today')
  })

  it('asks for a poll answer without naming the poll', () => {
    expect(pollVoteText('ja').body).toBe('打ち合わせの日程調整が、あなたの回答を待っています')
    expect(pollVoteText('en').body).toBe('A meeting poll is waiting for your answer')
  })

  it('says who started a new poll, never its title (0052)', () => {
    expect(pollCreatedText('ja', 'LIN').body).toBe('LINさんが打ち合わせの日程調整を始めました。都合を答えましょう')
    expect(pollCreatedText('en', 'LIN').body).toBe('LIN started a meeting poll. Give your times')
    expect(pollCreatedText('ja', null).body).toBe('打ち合わせの日程調整が始まりました。都合を答えましょう')
    expect(pollCreatedText('en', null).body).toBe('A meeting poll has started. Give your times')
    expect(pollCreatedText('en', '$&').body).toBe('$& started a meeting poll. Give your times')
  })

  it('announces a teacher message without its words', () => {
    expect(announcementText('ja').body).toBe('先生からお知らせが届きました')
    expect(announcementText('en').body).toBe('Your teacher posted an announcement')
  })

  it('says when a meeting starts, in Tokyo time', () => {
    const at = new Date('2026-10-08T07:30:00Z') // 16:30 JST
    expect(meetingReminderText('ja', at, false).body).toBe('打ち合わせは10月8日(木) 16:30からです')
    expect(meetingReminderText('en', at, false).body).toBe('Your meeting starts Thu, Oct 8, 4:30 PM')
  })

  it('asks for a check-in first when one is due', () => {
    const at = new Date('2026-10-08T07:30:00Z')
    expect(meetingReminderText('ja', at, true).body).toBe('打ち合わせは10月8日(木) 16:30からです。その前にチェックインしましょう')
    expect(meetingReminderText('en', at, true).body).toBe('Your meeting starts Thu, Oct 8, 4:30 PM. Check in before then')
  })

  it('tells of a fixed or called-off meeting by its time alone (0076)', () => {
    const at = new Date('2026-10-08T07:30:00Z')
    expect(meetingFixedText('ja', at).body).toBe('打ち合わせの日時がきまりました：10月8日(木) 16:30')
    expect(meetingFixedText('en', at).body).toBe('Your team’s meeting is set for Thu, Oct 8, 4:30 PM')
    expect(meetingCancelledText('ja', at).body).toBe('10月8日(木) 16:30の打ち合わせは、とりやめになりました')
    expect(meetingCancelledText('en', at).body).toBe('The meeting on Thu, Oct 8, 4:30 PM was called off')
  })

  it('tells of a meeting that moved by its new time alone (0077)', () => {
    const at = new Date('2026-10-08T07:30:00Z')
    expect(meetingMovedText('ja', at).body).toBe('打ち合わせの日時が変わりました：10月8日(木) 16:30')
    expect(meetingMovedText('en', at).body).toBe('Your team’s meeting has moved to Thu, Oct 8, 4:30 PM')
  })

  it('tells the new owner of their task, several as one push (0077)', () => {
    expect(taskGivenText('ja', ['スライド']).body).toBe('「スライド」の担当になりました')
    expect(taskGivenText('en', ['$& deck']).body).toBe('“$& deck” is now your task')
    expect(taskGivenText('ja', ['a', 'b', 'c']).body).toBe('3件のタスクの担当になりました')
    expect(taskGivenText('en', ['a', 'b', 'c']).body).toBe('3 tasks are now yours')
  })

  it('says who asks for help, never with what (0077)', () => {
    expect(taskStuckText('ja', 'LIN').body).toBe('LINさんがチームに助けを求めています')
    expect(taskStuckText('en', 'LIN').body).toBe('LIN is asking your team for help')
    expect(taskStuckText('ja', null).body).toBe('チームの仲間が助けを求めています')
  })

  it('names a stalled task literally, with no numbers of progress', () => {
    expect(stalledTaskText('ja', 'スライド', 3).body).toBe('「スライド」が3日止まっています。少しだけでも進めてみませんか')
    expect(stalledTaskText('en', '$& deck', 3).body).toBe('“$& deck” hasn’t moved for 3 days. Even a little progress helps')
  })

  it('names a task due tomorrow literally', () => {
    expect(dueSoonText('ja', 'スライド').body).toBe('「スライド」の期限は明日です')
    expect(dueSoonText('en', '$& deck').body).toBe('“$& deck” is due tomorrow')
  })

  it('matches the "push" keys in messages/*.json', () => {
    expect(PUSH_TEXT.ja).toEqual(ja.push)
    expect(PUSH_TEXT.en).toEqual(en.push)
  })
})
