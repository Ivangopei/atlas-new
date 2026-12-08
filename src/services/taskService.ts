// task logic for ATL-5 (validation, overdue, filtering, api mapping). no react in here so it's easy to test

import { apiRequest } from '../api/apiClient'

export type TaskStatus = 'todo' | 'in-progress' | 'waiting' | 'done'
export type TaskPriority = 'high' | 'medium' | 'low'
export type TaskFilter = TaskStatus | 'all'

export type Task = {
  id: number
  title: string
  clientId: number
  client: string
  project?: string
  status: TaskStatus
  priority: TaskPriority
  dueDate: string | null // "YYYY-MM-DD"
  due: string // what the table shows, e.g. "Nov 20"
  overdue: boolean
  waitingOnContactId: number | null
  waitingOn?: string
}

// what GET/POST/PATCH /api/tasks return
export type TaskRow = {
  id: number
  title: string
  status: TaskStatus
  priority: TaskPriority
  due_date: string | null
  client_id: number
  client: string
  project_id: number | null
  project: string | null
  waiting_on_contact_id: number | null
  waiting_on: string | null
  overdue: boolean | null
}

// what the "New task" form hands over, before anything is checked
export type NewTaskInput = {
  title: string
  clientId: string
  status: TaskStatus
  priority: TaskPriority
  due?: string // "YYYY-MM-DD" from <input type="date">, or empty
  waitingOnContactId?: string
}

export type TaskCreateBody = {
  client_id: number
  title: string
  status: TaskStatus
  priority: TaskPriority
  due_date: string | null
  waiting_on_contact_id: number | null
}

export const TASK_STATUSES: TaskStatus[] = ['todo', 'in-progress', 'waiting', 'done']
const VALID_PRIORITIES: TaskPriority[] = ['high', 'medium', 'low']
export const MAX_TITLE_LENGTH = 200

// "2026-10-25" -> a Date at local midnight, or null if it isn't a real date.
// new Date("2026-10-25") is read as UTC and can land on the day before, so build it by hand
export function parseDateInput(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const date = new Date(year, month - 1, day)

  // js rolls 2026-02-31 over to Mar 3, reject that
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) {
    return null
  }

  return date
}

export function isOverdue(dueDate: Date, status: TaskStatus, today: Date = new Date()): boolean {
  const startOfToday = new Date(today)
  startOfToday.setHours(0, 0, 0, 0)
  return dueDate < startOfToday && status !== 'done'
}

// "2026-11-20" -> "Nov 20"
export function formatDue(dueDate: string | null): string {
  const date = dueDate ? parseDateInput(dueDate) : null
  if (!date) return 'No due date'
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// empty list = valid
export function validateTaskInput(input: NewTaskInput): string[] {
  const errors: string[] = []
  const title = input.title.trim()

  if (!title) {
    errors.push('Task title is required.')
  } else if (title.length > MAX_TITLE_LENGTH) {
    errors.push(`Task title must be ${MAX_TITLE_LENGTH} characters or fewer.`)
  }

  if (!input.clientId) {
    errors.push('Client is required.')
  }

  if (!TASK_STATUSES.includes(input.status)) {
    errors.push('Status is not valid.')
  }

  if (!VALID_PRIORITIES.includes(input.priority)) {
    errors.push('Priority is not valid.')
  }

  if (input.due && parseDateInput(input.due) === null) {
    errors.push('Due date is not a valid date.')
  }

  // same as waiting_needs_contact in schema.sql
  if (input.status === 'waiting' && !input.waitingOnContactId) {
    errors.push('A waiting task needs to say who it is waiting on.')
  }

  return errors
}

export function toCreateBody(input: NewTaskInput): TaskCreateBody {
  return {
    client_id: Number(input.clientId),
    title: input.title.trim(),
    status: input.status,
    priority: input.priority,
    due_date: input.due || null,
    waiting_on_contact_id: input.status === 'waiting' ? Number(input.waitingOnContactId) : null,
  }
}

export function fromApiRow(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    clientId: row.client_id,
    client: row.client,
    project: row.project ?? undefined,
    status: row.status,
    priority: row.priority,
    dueDate: row.due_date,
    due: formatDue(row.due_date),
    overdue: row.overdue ?? false,
    waitingOnContactId: row.waiting_on_contact_id,
    waitingOn: row.waiting_on ?? undefined,
  }
}

// status tab + search. search looks at title, client, project and who it's waiting on
export function filterTasks(tasks: Task[], status: TaskFilter, search: string): Task[] {
  const term = search.trim().toLowerCase()

  return tasks.filter((task) => {
    if (status !== 'all' && task.status !== status) return false
    if (!term) return true

    const haystack = [task.title, task.client, task.project, task.waitingOn]
      .filter(Boolean)
      .join(' ')
      .toLowerCase()

    return haystack.includes(term)
  })
}

// api calls

export async function fetchTasks(clientId?: number): Promise<Task[]> {
  const query = clientId ? `?client_id=${clientId}` : ''
  const rows = await apiRequest<TaskRow[]>(`/api/tasks${query}`)
  return rows.map(fromApiRow)
}

export async function saveTask(input: NewTaskInput): Promise<Task> {
  const row = await apiRequest<TaskRow>('/api/tasks', {
    method: 'POST',
    body: JSON.stringify(toCreateBody(input)),
  })
  return fromApiRow(row)
}

export async function moveTask(taskId: number, status: TaskStatus, waitingOnContactId: number | null = null): Promise<Task> {
  const row = await apiRequest<TaskRow>(`/api/tasks/${taskId}`, {
    method: 'PATCH',
    body: JSON.stringify({ status, waiting_on_contact_id: waitingOnContactId }),
  })
  return fromApiRow(row)
}
