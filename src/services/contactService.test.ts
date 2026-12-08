import { describe, expect, it } from 'vitest'
import { applyPrimary, filterContacts, formatLastContacted, toCreateBody, validateContactInput } from './contactService'
import type { Contact, NewContactInput } from './contactService'

function contact(overrides: Partial<Contact>): Contact {
  return {
    id: 1, name: 'John Smith', role: 'HR Manager', email: 'john@abc.com', phone: null,
    is_primary: false, last_contacted_on: null, client_id: 1, company: 'ABC Manufacturing', ...overrides,
  }
}

const contacts = [
  contact({ id: 1, is_primary: true }),
  contact({ id: 9, name: 'Linda Park', role: 'Plant Manager', email: 'linda@abc.com' }),
  contact({ id: 2, name: 'Sarah Miller', client_id: 2, company: 'XYZ Logistics', is_primary: true, email: 'sarah@xyz.com' }),
]

const input: NewContactInput = { clientId: '1', name: 'Linda Park', email: 'linda@abc.com', isPrimary: false }

describe('validateContactInput', () => {
  it('accepts a valid contact', () => {
    expect(validateContactInput(input)).toEqual([])
  })

  it('needs a name and a company', () => {
    expect(validateContactInput({ ...input, name: ' ', clientId: '' })).toEqual(['Name is required.', 'Company is required.'])
  })

  it('rejects an email without a domain', () => {
    expect(validateContactInput({ ...input, email: 'linda@abc' })).toContain("Email doesn't look valid.")
  })

  it('allows no email', () => {
    expect(validateContactInput({ ...input, email: '' })).toEqual([])
  })
})

describe('toCreateBody', () => {
  it('trims text and turns blanks into null', () => {
    expect(toCreateBody({ ...input, name: ' Linda ', role: '  ', phone: '' })).toEqual({
      client_id: 1, name: 'Linda', role: null, email: 'linda@abc.com', phone: null, is_primary: false,
    })
  })
})

describe('filterContacts', () => {
  it('filters by company', () => {
    expect(filterContacts(contacts, 2, '').map((c) => c.id)).toEqual([2])
  })

  it('searches name, role and email', () => {
    expect(filterContacts(contacts, 'all', 'plant').map((c) => c.id)).toEqual([9])
    expect(filterContacts(contacts, 'all', 'SARAH@').map((c) => c.id)).toEqual([2])
  })
})

describe('applyPrimary (ATL-6)', () => {
  it('unmarks the old primary for the same client only', () => {
    const result = applyPrimary(contacts, { ...contacts[1], is_primary: true })
    expect(result.filter((c) => c.is_primary).map((c) => c.id)).toEqual([9, 2])
  })
})

describe('formatLastContacted', () => {
  const today = new Date(2026, 11, 7)

  it('shows never, today, yesterday and days ago', () => {
    expect(formatLastContacted(null, today)).toBe('Never')
    expect(formatLastContacted('2026-12-07', today)).toBe('Today')
    expect(formatLastContacted('2026-12-06', today)).toBe('Yesterday')
    expect(formatLastContacted('2026-11-27', today)).toBe('10 days ago')
  })
})
