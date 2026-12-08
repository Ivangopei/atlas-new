import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { fetchClients } from '../services/clientService'
import type { Client } from '../services/clientService'
import { fetchContacts } from '../services/contactService'
import type { Contact } from '../services/contactService'
import { filterTasks, fetchTasks, moveTask, saveTask, TASK_STATUSES, validateTaskInput } from '../services/taskService'
import type { Task, TaskFilter, TaskPriority, TaskStatus } from '../services/taskService'

// tasks page (ATL-5). rules are in services/taskService.ts

const statusLabels: Record<TaskStatus, string> = {
  todo: 'To do',
  'in-progress': 'In progress',
  waiting: 'Waiting on',
  done: 'Done',
}

const priorityLabels: Record<TaskPriority, string> = {
  high: 'High',
  medium: 'Medium',
  low: 'Low',
}

const filterTabs: { value: TaskFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'todo', label: 'To do' },
  { value: 'in-progress', label: 'In progress' },
  { value: 'waiting', label: 'Waiting on' },
  { value: 'done', label: 'Done' },
]

type AddTaskModalProps = {
  clients: Client[]
  contacts: Contact[]
  defaultClientId?: number
  onClose: () => void
  onSaved: (task: Task) => void
}

export function AddTaskModal({ clients, contacts, defaultClientId, onClose, onSaved }: AddTaskModalProps) {
  const [status, setStatus] = useState<TaskStatus>('todo')
  const [clientId, setClientId] = useState(defaultClientId ? String(defaultClientId) : '')
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  const clientContacts = contacts.filter((contact) => String(contact.client_id) === clientId)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    const input = {
      title: String(form.get('title') ?? ''),
      clientId,
      status,
      priority: form.get('priority') as TaskPriority,
      due: String(form.get('due') ?? ''),
      waitingOnContactId: String(form.get('waitingOn') ?? ''),
    }

    const problems = validateTaskInput(input)
    if (problems.length > 0) {
      setErrors(problems)
      return
    }

    setSaving(true)
    try {
      onSaved(await saveTask(input))
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Could not save the task.'])
      setSaving(false)
    }
  }

  return (
    <div
      className="modal-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-task-title">
        <div className="modal-header">
          <h3 id="add-task-title">New task</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="modal-body">
            {errors.length > 0 && (
              <ul className="form-errors" role="alert">
                {errors.map((error) => (
                  <li key={error}>{error}</li>
                ))}
              </ul>
            )}

            <div className="form-field">
              <label htmlFor="task-title">Task</label>
              <input id="task-title" name="title" type="text" maxLength={200} placeholder="e.g. Collect signed job offers" autoFocus />
            </div>

            <div className="form-field">
              <label htmlFor="task-client">Client</label>
              <select id="task-client" value={clientId} onChange={(event) => setClientId(event.target.value)}>
                <option value="">Pick a client</option>
                {clients.map((client) => (
                  <option value={client.id} key={client.id}>{client.name}</option>
                ))}
              </select>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label htmlFor="task-priority">Priority</label>
                <select id="task-priority" name="priority" defaultValue="medium">
                  <option value="high">High</option>
                  <option value="medium">Medium</option>
                  <option value="low">Low</option>
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="task-due">Due date</label>
                <input id="task-due" name="due" type="date" />
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="task-status">Status</label>
              <select id="task-status" value={status} onChange={(event) => setStatus(event.target.value as TaskStatus)}>
                <option value="todo">To do</option>
                <option value="in-progress">In progress</option>
                <option value="waiting">Waiting on someone</option>
                <option value="done">Done</option>
              </select>
            </div>

            {status === 'waiting' && (
              <div className="form-field">
                <label htmlFor="task-waiting-on">Waiting on</label>
                <select id="task-waiting-on" name="waitingOn" defaultValue="">
                  <option value="">{clientId ? 'Pick a contact' : 'Pick a client first'}</option>
                  {clientContacts.map((contact) => (
                    <option value={contact.id} key={contact.id}>{contact.name}</option>
                  ))}
                </select>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Add task'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function Tasks() {
  const [tasks, setTasks] = useState<Task[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [statusFilter, setStatusFilter] = useState<TaskFilter>('all')
  const [search, setSearch] = useState('')
  // task that was just switched to "waiting" and needs a contact picked
  const [pickingWaiting, setPickingWaiting] = useState<Task | null>(null)

  useEffect(() => {
    Promise.all([fetchTasks(), fetchClients(), fetchContacts()])
      .then(([taskList, clientList, contactList]) => {
        setTasks(taskList)
        setClients(clientList)
        setContacts(contactList)
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  const visibleTasks = filterTasks(tasks, statusFilter, search)

  function replaceTask(updated: Task) {
    setTasks((current) => current.map((task) => (task.id === updated.id ? updated : task)))
  }

  async function handleMove(task: Task, status: TaskStatus, waitingOnContactId: number | null = null) {
    if (status === 'waiting' && waitingOnContactId === null) {
      setPickingWaiting(task)
      return
    }
    try {
      replaceTask(await moveTask(task.id, status, waitingOnContactId))
      setPickingWaiting(null)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the task.')
    }
  }

  function handleSaved(newTask: Task) {
    setTasks([...tasks, newTask])
    setIsModalOpen(false)
  }

  return (
    <div className="tasks-page">

      <div className="page-header">
        <p className="page-description">
          Everything that needs to get done, across all clients.
        </p>

        <button onClick={() => setIsModalOpen(true)}>+ New Task</button>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          {filterTabs.map((tab) => (
            <button
              key={tab.value}
              className={`status-tab${statusFilter === tab.value ? ' active' : ''}`}
              onClick={() => setStatusFilter(tab.value)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Search tasks..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {error && <div className="load-error" role="alert"><span>{error}</span></div>}

      <div className="table-card">
        <table className="data-table">
          <thead>
            <tr>
              <th>Task</th>
              <th>Status</th>
              <th>Priority</th>
              <th>Due</th>
            </tr>
          </thead>

          <tbody>
            {loading && (
              <tr><td colSpan={4} className="table-empty">Loading tasks…</td></tr>
            )}

            {!loading && visibleTasks.length === 0 && (
              <tr><td colSpan={4} className="table-empty">No tasks match these filters.</td></tr>
            )}

            {visibleTasks.map((task) => (
              <tr key={task.id} className={task.status === 'done' ? 'task-done' : ''}>
                <td>
                  <div className="task-title">{task.title}</div>
                  <div className="task-meta">{task.project ?? task.client}</div>
                </td>

                <td>
                  <select
                    className={`status-select status-${task.status}`}
                    value={task.status}
                    aria-label={`Status of ${task.title}`}
                    onChange={(event) => handleMove(task, event.target.value as TaskStatus)}
                  >
                    {TASK_STATUSES.map((status) => (
                      <option value={status} key={status}>{statusLabels[status]}</option>
                    ))}
                  </select>

                  {pickingWaiting?.id === task.id && (
                    <select
                      className="waiting-pick"
                      defaultValue=""
                      aria-label="Waiting on who"
                      onChange={(event) => handleMove(task, 'waiting', Number(event.target.value))}
                    >
                      <option value="" disabled>Waiting on who?</option>
                      {contacts.filter((c) => c.client_id === task.clientId).map((contact) => (
                        <option value={contact.id} key={contact.id}>{contact.name}</option>
                      ))}
                    </select>
                  )}

                  {task.waitingOn && <div className="waiting-on">{task.waitingOn}</div>}
                </td>

                <td>
                  <span className={`priority priority-${task.priority}`}>
                    {priorityLabels[task.priority]}
                  </span>
                </td>

                <td className={task.overdue ? 'due-overdue' : ''}>
                  {task.overdue ? `Overdue, ${task.due}` : task.due}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <AddTaskModal
          clients={clients}
          contacts={contacts}
          onClose={() => setIsModalOpen(false)}
          onSaved={handleSaved}
        />
      )}

    </div>
  )
}

export default Tasks
