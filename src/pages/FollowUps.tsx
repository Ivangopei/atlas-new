import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { fetchContacts, formatLastContacted } from '../services/contactService'
import type { Contact } from '../services/contactService'
import {
  completeFollowUp,
  fetchFollowUps,
  formatDue,
  groupFor,
  saveFollowUp,
  searchFollowUps,
  splitByDone,
  validateFollowUpInput,
} from '../services/followUpService'
import type { FollowUp, FollowUpGroup, FollowUpMethod } from '../services/followUpService'

// follow-ups page (ATL-7)

const groups: { key: FollowUpGroup; label: string }[] = [
  { key: 'overdue', label: 'Overdue' },
  { key: 'today', label: 'Today' },
  { key: 'this-week', label: 'This week' },
  { key: 'later', label: 'Later' },
]

const methodLabels: Record<FollowUpMethod, string> = {
  call: 'Call',
  email: 'Email',
  meeting: 'Meeting',
}

type AddFollowUpModalProps = {
  contacts: Contact[]
  onClose: () => void
  onSaved: (followUp: FollowUp) => void
}

function AddFollowUpModal({ contacts, onClose, onSaved }: AddFollowUpModalProps) {
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    const input = {
      subject: String(form.get('subject') ?? ''),
      contactId: String(form.get('contact') ?? ''),
      method: form.get('method') as FollowUpMethod,
      date: String(form.get('date') ?? ''),
      time: String(form.get('time') ?? ''),
    }

    const problems = validateFollowUpInput(input)
    if (problems.length > 0) {
      setErrors(problems)
      return
    }

    setSaving(true)
    try {
      onSaved(await saveFollowUp(input))
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Could not save the follow-up.'])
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
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-followup-title">
        <div className="modal-header">
          <h3 id="add-followup-title">New follow-up</h3>
          <button className="modal-close" onClick={onClose} aria-label="Close">×</button>
        </div>

        <form onSubmit={handleSubmit} noValidate>
          <div className="modal-body">
            {errors.length > 0 && (
              <ul className="form-errors" role="alert">
                {errors.map((error) => <li key={error}>{error}</li>)}
              </ul>
            )}

            <div className="form-field">
              <label htmlFor="followup-subject">What is it about?</label>
              <input id="followup-subject" name="subject" type="text" maxLength={200} placeholder="e.g. Check on signed job descriptions" autoFocus />
            </div>

            <div className="form-field">
              <label htmlFor="followup-contact">Person</label>
              <select id="followup-contact" name="contact" defaultValue="">
                <option value="">Pick a contact</option>
                {contacts.map((contact) => (
                  <option value={contact.id} key={contact.id}>{contact.name} ({contact.company})</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="followup-method">How</label>
              <select id="followup-method" name="method" defaultValue="call">
                <option value="call">Call</option>
                <option value="email">Email</option>
                <option value="meeting">Meeting</option>
              </select>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label htmlFor="followup-date">Date</label>
                <input id="followup-date" name="date" type="date" />
              </div>

              <div className="form-field">
                <label htmlFor="followup-time">Time (optional)</label>
                <input id="followup-time" name="time" type="time" />
              </div>
            </div>
          </div>

          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Add follow-up'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function FollowUps() {
  const [followUps, setFollowUps] = useState<FollowUp[]>([])
  const [contacts, setContacts] = useState<Contact[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<'upcoming' | 'completed'>('upcoming')
  const [search, setSearch] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)

  useEffect(() => {
    Promise.all([fetchFollowUps(), fetchContacts()])
      .then(([followUpList, contactList]) => {
        setFollowUps(followUpList)
        setContacts(contactList)
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  async function handleDone(id: number) {
    try {
      const done = await completeFollowUp(id)
      setFollowUps((current) => current.map((f) => (f.id === id ? done : f)))
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not mark it done.')
    }
  }

  function handleSaved(newFollowUp: FollowUp) {
    setFollowUps([...followUps, newFollowUp].sort((a, b) => a.due_at.localeCompare(b.due_at)))
    setIsModalOpen(false)
  }

  const { upcoming, completed } = splitByDone(searchFollowUps(followUps, search))

  return (
    <div className="followups-page">

      <div className="page-header">
        <p className="page-description">People you need to get back to, sorted by when.</p>
        <button onClick={() => setIsModalOpen(true)}>+ New Follow-up</button>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          <button className={`status-tab${tab === 'upcoming' ? ' active' : ''}`} onClick={() => setTab('upcoming')}>
            Upcoming <span className="tab-count">{upcoming.length}</span>
          </button>
          <button className={`status-tab${tab === 'completed' ? ' active' : ''}`} onClick={() => setTab('completed')}>
            Completed <span className="tab-count">{completed.length}</span>
          </button>
        </div>

        <input
          type="text"
          placeholder="Search follow-ups..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {error && <div className="load-error" role="alert"><span>{error}</span></div>}
      {loading && <p className="table-empty">Loading follow-ups…</p>}

      {!loading && tab === 'upcoming' && upcoming.length === 0 && (
        <p className="table-empty">Nothing coming up.</p>
      )}

      {tab === 'upcoming' && groups.map((group) => {
        const items = upcoming.filter((item) => groupFor(item.due_at) === group.key)
        if (items.length === 0) return null

        return (
          <section className={`followup-group group-${group.key}`} key={group.key}>
            <h3 className="followup-group-title">
              {group.label}
              <span className="followup-count">{items.length}</span>
            </h3>

            <div className="followup-list">
              {items.map((item) => (
                <div className="followup-row" key={item.id}>
                  <span className={`method-pill method-${item.method}`}>{methodLabels[item.method]}</span>

                  <div>
                    <div className="followup-subject">{item.subject}</div>
                    <div className="followup-person">{item.contact}, {item.company}</div>
                  </div>

                  <div className="followup-timing">
                    <div className="followup-due">{formatDue(item.due_at)}</div>
                    <div className="followup-last">Last contact {formatLastContacted(item.last_contacted_on).toLowerCase()}</div>
                  </div>

                  <button className="secondary-button" onClick={() => handleDone(item.id)}>Mark done</button>
                </div>
              ))}
            </div>
          </section>
        )
      })}

      {tab === 'completed' && (
        <div className="followup-list">
          {completed.length === 0 && <p className="table-empty">Nothing completed yet.</p>}
          {completed.map((item) => (
            <div className="followup-row followup-done" key={item.id}>
              <span className={`method-pill method-${item.method}`}>{methodLabels[item.method]}</span>
              <div>
                <div className="followup-subject">{item.subject}</div>
                <div className="followup-person">{item.contact}, {item.company}</div>
              </div>
              <div className="followup-timing">
                <div className="followup-due">Done {new Date(item.completed_at!).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</div>
              </div>
              <span />
            </div>
          ))}
        </div>
      )}

      {isModalOpen && (
        <AddFollowUpModal contacts={contacts} onClose={() => setIsModalOpen(false)} onSaved={handleSaved} />
      )}

    </div>
  )
}

export default FollowUps
