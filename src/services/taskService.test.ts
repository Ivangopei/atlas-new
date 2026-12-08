import { describe, expect, it } from 'vitest'
import {
  MAX_TITLE_LENGTH,
  filterTasks,
  formatDue,
  fromApiRow,
  isOverdue,
  parseDateInput,
  toCreateBody,
  validateTaskInput,
} from './taskService'
import type { NewTaskInput, Task, TaskRow } from './taskService'

// fixed "today" so the overdue tests give the same answer on any day
const TODAY = new Date(2026, 10, 15) // Nov 15, 2026 (months start at 0)

function validInput(overrides: Partial<NewTaskInput> = {}): NewTaskInput {
  return {
    title: 'Collect signed job offers',
    clientId: '1',
    status: 'todo',
    priority: 'medium',
    due: '2026-11-20',
    waitingOnContactId: '',
    ...overrides,
  }
}

function task(overrides: Partial<Task>): Task {
  return {
    id: 1, title: '', clientId: 1, client: '', status: 'todo', priority: 'low',
    dueDate: null, due: 'No due date', overdue: false, waitingOnContactId: null, ...overrides,
  }
}

const sampleTasks: Task[] = [
  task({ id: 1, title: 'Call John Smith', client: 'ABC Manufacturing', project: 'ABC Hiring', status: 'todo', priority: 'high' }),
  task({ id: 2, title: 'Get signed job descriptions', client: 'XYZ Logistics', status: 'waiting', priority: 'high', waitingOn: 'Sarah Miller' }),
  task({ id: 7, title: 'Prepare onboarding packet', client: 'Global Foods', status: 'in-progress' }),
  task({ id: 4, title: 'Send welcome email', client: 'Acme Construction', status: 'done' }),
]

describe('parseDateInput', () => {
  it('parses a YYYY-MM-DD string as local midnight', () => {
    const date = parseDateInput('2026-10-25')
    expect(date).not.toBeNull()
    expect(date!.getFullYear()).toBe(2026)
    expect(date!.getMonth()).toBe(9) // October
    expect(date!.getDate()).toBe(25)
    expect(date!.getHours()).toBe(0)
  })

  it('returns null for text that is not a date', () => {
    expect(parseDateInput('next tuesday')).toBeNull()
    expect(parseDateInput('')).toBeNull()
    expect(parseDateInput('10/25/2026')).toBeNull()
  })

  it('returns null for impossible dates instead of rolling them over', () => {
    expect(parseDateInput('2026-02-31')).toBeNull()
    expect(parseDateInput('2026-13-01')).toBeNull()
  })
})

describe('isOverdue', () => {
  it('is overdue when the due date is before today and the task is not done', () => {
    expect(isOverdue(new Date(2026, 10, 14), 'todo', TODAY)).toBe(true)
  })

  it('is not overdue when the task is due today', () => {
    expect(isOverdue(new Date(2026, 10, 15), 'todo', TODAY)).toBe(false)
  })

  it('is never overdue once the task is done', () => {
    expect(isOverdue(new Date(2026, 0, 1), 'done', TODAY)).toBe(false)
  })
})

describe('validateTaskInput', () => {
  it('accepts a complete, valid task', () => {
    expect(validateTaskInput(validInput())).toEqual([])
  })

  it('rejects a blank or whitespace-only title', () => {
    expect(validateTaskInput(validInput({ title: '   ' }))).toContain('Task title is required.')
  })

  it('rejects a title that is too long', () => {
    const errors = validateTaskInput(validInput({ title: 'a'.repeat(MAX_TITLE_LENGTH + 1) }))
    expect(errors).toContain(`Task title must be ${MAX_TITLE_LENGTH} characters or fewer.`)
  })

  it('rejects a missing client', () => {
    expect(validateTaskInput(validInput({ clientId: '' }))).toContain('Client is required.')
  })

  it('rejects an invalid due date', () => {
    expect(validateTaskInput(validInput({ due: '2026-02-31' }))).toContain('Due date is not a valid date.')
  })

  it('allows no due date at all', () => {
    expect(validateTaskInput(validInput({ due: '' }))).toEqual([])
  })

  it('requires a "waiting on" name for waiting tasks', () => {
    const errors = validateTaskInput(validInput({ status: 'waiting', waitingOnContactId: '' }))
    expect(errors).toContain('A waiting task needs to say who it is waiting on.')
  })

  it('reports every problem at once, not just the first', () => {
    expect(validateTaskInput(validInput({ title: '', clientId: '' }))).toHaveLength(2)
  })
})

describe('filterTasks', () => {
  it('returns every task for the "all" tab with an empty search', () => {
    expect(filterTasks(sampleTasks, 'all', '')).toHaveLength(4)
  })

  it('keeps only tasks with the selected status', () => {
    const result = filterTasks(sampleTasks, 'waiting', '')
    expect(result.map((task) => task.id)).toEqual([2])
  })

  it('searches title, client and "waiting on", ignoring case and spaces', () => {
    expect(filterTasks(sampleTasks, 'all', '  global foods ').map((t) => t.id)).toEqual([7])
    expect(filterTasks(sampleTasks, 'all', 'SARAH').map((t) => t.id)).toEqual([2])
  })

  it('combines the status tab and the search', () => {
    expect(filterTasks(sampleTasks, 'done', 'John')).toEqual([])
  })
})

describe('toCreateBody', () => {
  it('trims the title and turns ids into numbers', () => {
    expect(toCreateBody(validInput({ title: '  Collect offers  ' }))).toEqual({
      client_id: 1,
      title: 'Collect offers',
      status: 'todo',
      priority: 'medium',
      due_date: '2026-11-20',
      waiting_on_contact_id: null,
    })
  })

  it('sends null when there is no due date', () => {
    expect(toCreateBody(validInput({ due: '' })).due_date).toBeNull()
  })

  it('only keeps the waiting contact for waiting tasks', () => {
    expect(toCreateBody(validInput({ status: 'waiting', waitingOnContactId: '4' })).waiting_on_contact_id).toBe(4)
    expect(toCreateBody(validInput({ status: 'todo', waitingOnContactId: '4' })).waiting_on_contact_id).toBeNull()
  })
})

describe('fromApiRow and formatDue', () => {
  const row: TaskRow = {
    id: 3, title: 'Call John', status: 'todo', priority: 'high', due_date: '2026-11-20',
    client_id: 1, client: 'ABC Manufacturing', project_id: null, project: null,
    waiting_on_contact_id: null, waiting_on: null, overdue: true,
  }

  it('maps the api row to the ui shape', () => {
    expect(fromApiRow(row)).toMatchObject({ id: 3, clientId: 1, due: 'Nov 20', overdue: true, project: undefined })
  })

  it('shows "No due date" when there is none', () => {
    expect(formatDue(null)).toBe('No due date')
    expect(fromApiRow({ ...row, due_date: null, overdue: null }).overdue).toBe(false)
  })
})
