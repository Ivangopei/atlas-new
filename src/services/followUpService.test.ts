import { describe, expect, it } from 'vitest'
import { groupFor, searchFollowUps, splitByDone, toCreateBody, toDueAt, validateFollowUpInput } from './followUpService'
import type { FollowUp, NewFollowUpInput } from './followUpService'

const NOW = new Date(2026, 11, 7, 12, 0) // Dec 7 2026, noon local

const input: NewFollowUpInput = { subject: 'Weekly check-in', contactId: '1', method: 'call', date: '2026-12-10', time: '15:30' }

function followUp(overrides: Partial<FollowUp>): FollowUp {
  return {
    id: 1, subject: 'Weekly check-in', method: 'call', due_at: new Date(2026, 11, 10).toISOString(),
    completed_at: null, contact_id: 1, contact: 'John Smith', last_contacted_on: null,
    client_id: 1, company: 'ABC Manufacturing', ...overrides,
  }
}

describe('validateFollowUpInput', () => {
  it('accepts a valid follow-up', () => {
    expect(validateFollowUpInput(input)).toEqual([])
  })

  it('needs a subject, a person and a date', () => {
    expect(validateFollowUpInput({ ...input, subject: ' ', contactId: '', date: '' })).toEqual([
      'Subject is required.', 'Pick who to follow up with.', 'Date is required.',
    ])
  })

  it('rejects impossible dates', () => {
    expect(validateFollowUpInput({ ...input, date: '2026-02-30' })).toContain('Date is required.')
  })
})

describe('toDueAt / toCreateBody', () => {
  it('keeps the local date and time the user picked', () => {
    const due = new Date(toDueAt('2026-12-10', '15:30'))
    expect([due.getDate(), due.getHours(), due.getMinutes()]).toEqual([10, 15, 30])
  })

  it('defaults to 9am with no time', () => {
    expect(new Date(toDueAt('2026-12-10')).getHours()).toBe(9)
  })

  it('builds the api body', () => {
    expect(toCreateBody({ ...input, subject: '  Weekly check-in ' })).toMatchObject({
      contact_id: 1, subject: 'Weekly check-in', method: 'call',
    })
  })
})

describe('groupFor', () => {
  it('puts follow-ups in overdue / today / this week / later', () => {
    expect(groupFor(new Date(2026, 11, 6, 15).toISOString(), NOW)).toBe('overdue')
    expect(groupFor(new Date(2026, 11, 7, 8).toISOString(), NOW)).toBe('today')
    expect(groupFor(new Date(2026, 11, 7, 23).toISOString(), NOW)).toBe('today')
    expect(groupFor(new Date(2026, 11, 10).toISOString(), NOW)).toBe('this-week')
    expect(groupFor(new Date(2026, 11, 20).toISOString(), NOW)).toBe('later')
  })
})

describe('splitByDone (ATL-7)', () => {
  it('moves completed follow-ups out of the upcoming list', () => {
    const list = [followUp({ id: 1 }), followUp({ id: 2, completed_at: '2026-12-07T10:00:00Z' })]
    const { upcoming, completed } = splitByDone(list)
    expect(upcoming.map((f) => f.id)).toEqual([1])
    expect(completed.map((f) => f.id)).toEqual([2])
  })
})

describe('searchFollowUps', () => {
  it('matches subject, person and company', () => {
    const list = [followUp({ id: 1 }), followUp({ id: 2, subject: 'Send offer', contact: 'Sarah Miller', company: 'XYZ Logistics' })]
    expect(searchFollowUps(list, 'xyz').map((f) => f.id)).toEqual([2])
    expect(searchFollowUps(list, '  ').length).toBe(2)
  })
})
