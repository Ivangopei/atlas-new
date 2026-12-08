// contacts (ATL-6): validation, filters, api calls

import { apiRequest } from '../api/apiClient'

// same shape as GET /api/contacts
export type Contact = {
  id: number
  name: string
  role: string | null
  email: string | null
  phone: string | null
  is_primary: boolean
  last_contacted_on: string | null
  client_id: number
  company: string
}

export type NewContactInput = {
  clientId: string
  name: string
  role?: string
  email?: string
  phone?: string
  isPrimary: boolean
}

export function validateContactInput(input: NewContactInput): string[] {
  const errors: string[] = []
  if (!input.name.trim()) errors.push('Name is required.')
  if (!input.clientId) errors.push('Company is required.')

  const email = input.email?.trim()
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.push("Email doesn't look valid.")

  return errors
}

export function toCreateBody(input: NewContactInput) {
  const clean = (value?: string) => value?.trim() || null
  return {
    client_id: Number(input.clientId),
    name: input.name.trim(),
    role: clean(input.role),
    email: clean(input.email),
    phone: clean(input.phone),
    is_primary: input.isPrimary,
  }
}

export function filterContacts(contacts: Contact[], clientId: number | 'all', search: string): Contact[] {
  const term = search.trim().toLowerCase()
  return contacts.filter((contact) => {
    if (clientId !== 'all' && contact.client_id !== clientId) return false
    if (!term) return true
    return [contact.name, contact.company, contact.role, contact.email]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .includes(term)
  })
}

// "2026-12-05" -> "2 days ago"
export function formatLastContacted(value: string | null, today: Date = new Date()): string {
  if (!value) return 'Never'
  const [year, month, day] = value.split('-').map(Number)
  const then = new Date(year, month - 1, day)
  const start = new Date(today)
  start.setHours(0, 0, 0, 0)
  const days = Math.round((start.getTime() - then.getTime()) / 86_400_000)
  if (days <= 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return `${days} days ago`
}

// when a new primary is picked the old one gets unmarked (the server does the same)
export function applyPrimary(contacts: Contact[], updated: Contact): Contact[] {
  return contacts.map((contact) => {
    if (contact.id === updated.id) return updated
    if (updated.is_primary && contact.client_id === updated.client_id) return { ...contact, is_primary: false }
    return contact
  })
}

// api calls

export function fetchContacts(clientId?: number): Promise<Contact[]> {
  return apiRequest<Contact[]>(`/api/contacts${clientId ? `?client_id=${clientId}` : ''}`)
}

export function saveContact(input: NewContactInput): Promise<Contact> {
  return apiRequest<Contact>('/api/contacts', { method: 'POST', body: JSON.stringify(toCreateBody(input)) })
}

export function makePrimary(contactId: number): Promise<Contact> {
  return apiRequest<Contact>(`/api/contacts/${contactId}/primary`, { method: 'POST' })
}

export function markContacted(contactId: number): Promise<Contact> {
  return apiRequest<Contact>(`/api/contacts/${contactId}/contacted`, { method: 'POST' })
}
