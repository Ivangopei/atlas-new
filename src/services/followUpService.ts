// follow-ups (ATL-7): grouping by date, validation, api calls

import { apiRequest } from '../api/apiClient'
import { parseDateInput } from './taskService'

export type FollowUpMethod = 'call' | 'email' | 'meeting'
export type FollowUpGroup = 'overdue' | 'today' | 'this-week' | 'later'

// same shape as GET /api/followups
export type FollowUp = {
  id: number
  subject: string
  method: FollowUpMethod
  due_at: string
  completed_at: string | null
  contact_id: number
  contact: string
  last_contacted_on: string | null
  client_id: number
  company: string
}

export type NewFollowUpInput = {
  subject: string
  contactId: string
  method: FollowUpMethod
  date: string // YYYY-MM-DD
  time?: string // HH:MM
}

export function validateFollowUpInput(input: NewFollowUpInput): string[] {
  const errors: string[] = []
  if (!input.subject.trim()) errors.push('Subject is required.')
  if (!input.contactId) errors.push('Pick who to follow up with.')
  if (!['call', 'email', 'meeting'].includes(input.method)) errors.push('Pick call, email or meeting.')
  if (!input.date || !parseDateInput(input.date)) errors.push('Date is required.')
  if (input.time && !/^\d{2}:\d{2}$/.test(input.time)) errors.push('Time is not valid.')
  return errors
}

// date + time in the user's timezone -> ISO string in UTC. no time = 9am
export function toDueAt(date: string, time?: string): string {
  const day = parseDateInput(date)
  if (!day) throw new Error('Invalid date')
  const [hours, minutes] = (time || '09:00').split(':').map(Number)
  day.setHours(hours, minutes, 0, 0)
  return day.toISOString()
}

export function toCreateBody(input: NewFollowUpInput) {
  return {
    contact_id: Number(input.contactId),
    subject: input.subject.trim(),
    method: input.method,
    due_at: toDueAt(input.date, input.time),
  }
}

export function groupFor(dueAt: string, now: Date = new Date()): FollowUpGroup {
  const due = new Date(dueAt)
  const today = new Date(now)
  today.setHours(0, 0, 0, 0)
  const tomorrow = new Date(today)
  tomorrow.setDate(today.getDate() + 1)
  const nextWeek = new Date(today)
  nextWeek.setDate(today.getDate() + 7)

  if (due < today) return 'overdue'
  if (due < tomorrow) return 'today'
  if (due < nextWeek) return 'this-week'
  return 'later'
}

// "Upcoming" tab = not done yet, "Completed" tab = done (ATL-7)
export function splitByDone(followUps: FollowUp[]) {
  return {
    upcoming: followUps.filter((f) => !f.completed_at),
    completed: followUps.filter((f) => f.completed_at),
  }
}

export function searchFollowUps(followUps: FollowUp[], search: string): FollowUp[] {
  const term = search.trim().toLowerCase()
  if (!term) return followUps
  return followUps.filter((f) => `${f.subject} ${f.contact} ${f.company}`.toLowerCase().includes(term))
}

// today -> "3:30 PM", other days -> "Dec 10, 3:30 PM"
export function formatDue(dueAt: string, now: Date = new Date()): string {
  const due = new Date(dueAt)
  const time = due.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  if (groupFor(dueAt, now) === 'today') return time
  return `${due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}, ${time}`
}

// api calls

export function fetchFollowUps(clientId?: number): Promise<FollowUp[]> {
  return apiRequest<FollowUp[]>(`/api/followups${clientId ? `?client_id=${clientId}` : ''}`)
}

export function saveFollowUp(input: NewFollowUpInput): Promise<FollowUp> {
  return apiRequest<FollowUp>('/api/followups', { method: 'POST', body: JSON.stringify(toCreateBody(input)) })
}

export function completeFollowUp(id: number): Promise<FollowUp> {
  return apiRequest<FollowUp>(`/api/followups/${id}/complete`, { method: 'POST' })
}
