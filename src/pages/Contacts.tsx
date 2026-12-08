import { useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { fetchClients } from '../services/clientService'
import type { Client } from '../services/clientService'
import {
  applyPrimary,
  fetchContacts,
  filterContacts,
  formatLastContacted,
  makePrimary,
  markContacted,
  saveContact,
  validateContactInput,
} from '../services/contactService'
import type { Contact } from '../services/contactService'

// contacts page (ATL-6)

type AddContactModalProps = {
  clients: Client[]
  defaultClientId?: number
  onClose: () => void
  onSaved: (contact: Contact) => void
}

export function AddContactModal({ clients, defaultClientId, onClose, onSaved }: AddContactModalProps) {
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    const input = {
      clientId: String(form.get('client') ?? ''),
      name: String(form.get('name') ?? ''),
      role: String(form.get('role') ?? ''),
      email: String(form.get('email') ?? ''),
      phone: String(form.get('phone') ?? ''),
      isPrimary: form.get('primary') === 'on',
    }

    const problems = validateContactInput(input)
    if (problems.length > 0) {
      setErrors(problems)
      return
    }

    setSaving(true)
    try {
      onSaved(await saveContact(input))
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Could not save the contact.'])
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
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-contact-title">
        <div className="modal-header">
          <h3 id="add-contact-title">Add contact</h3>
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
              <label htmlFor="contact-name">Full name</label>
              <input id="contact-name" name="name" type="text" maxLength={200} autoFocus />
            </div>

            <div className="form-field">
              <label htmlFor="contact-company">Company</label>
              <select id="contact-company" name="client" defaultValue={defaultClientId ?? ''}>
                <option value="">Pick a client</option>
                {clients.map((client) => (
                  <option value={client.id} key={client.id}>{client.name}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="contact-role">Role</label>
              <input id="contact-role" name="role" type="text" placeholder="e.g. HR Manager" />
            </div>

            <div className="form-field">
              <label htmlFor="contact-email">Email</label>
              <input id="contact-email" name="email" type="email" placeholder="name@company.com" />
            </div>

            <div className="form-field">
              <label htmlFor="contact-phone">Phone</label>
              <input id="contact-phone" name="phone" type="tel" placeholder="(555) 123-4567" />
            </div>

            <label className="checkbox-option">
              <input type="checkbox" name="primary" />
              Primary contact for this client
            </label>
          </div>

          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" disabled={saving}>{saving ? 'Saving…' : 'Add contact'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

function Contacts() {
  const [contacts, setContacts] = useState<Contact[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [clientFilter, setClientFilter] = useState<number | 'all'>('all')
  const [search, setSearch] = useState('')

  useEffect(() => {
    Promise.all([fetchContacts(), fetchClients()])
      .then(([contactList, clientList]) => {
        setContacts(contactList)
        setClients(clientList)
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  async function update(action: Promise<Contact>) {
    try {
      const updated = await action
      setContacts((current) => applyPrimary(current, updated))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update the contact.')
    }
  }

  function handleSaved(newContact: Contact) {
    setContacts((current) => [...applyPrimary(current, newContact), newContact])
    setIsModalOpen(false)
  }

  const visible = filterContacts(contacts, clientFilter, search)

  return (
    <div className="contacts-page">

      <div className="page-header">
        <p className="page-description">Manage the people you work with.</p>
        <button onClick={() => setIsModalOpen(true)}>+ Add Contact</button>
      </div>

      <div className="contact-filters">
        <input
          type="text"
          placeholder="Search contacts..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />

        <select
          aria-label="Filter by company"
          value={clientFilter}
          onChange={(event) => setClientFilter(event.target.value === 'all' ? 'all' : Number(event.target.value))}
        >
          <option value="all">All Companies</option>
          {clients.map((client) => (
            <option value={client.id} key={client.id}>{client.name}</option>
          ))}
        </select>
      </div>

      {error && <div className="load-error" role="alert"><span>{error}</span></div>}

      <div className="contacts-table-container">
        <table className="contacts-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Company</th>
              <th>Role</th>
              <th>Contact</th>
              <th>Last contacted</th>
              <th></th>
            </tr>
          </thead>

          <tbody>
            {loading && <tr><td colSpan={6} className="table-empty">Loading contacts…</td></tr>}

            {!loading && visible.length === 0 && (
              <tr><td colSpan={6} className="table-empty">No contacts match.</td></tr>
            )}

            {visible.map((contact) => (
              <tr key={contact.id}>
                <td>
                  <div className="contact-name">{contact.name}</div>
                  {contact.is_primary && <span className="primary-badge">Primary</span>}
                </td>
                <td>{contact.company}</td>
                <td>{contact.role ?? '—'}</td>
                <td>
                  <div className="contact-info">
                    <span>{contact.email ?? '—'}</span>
                    <span>{contact.phone ?? ''}</span>
                  </div>
                </td>
                <td>{formatLastContacted(contact.last_contacted_on)}</td>
                <td className="row-actions">
                  {!contact.is_primary && (
                    <button className="secondary-button" onClick={() => update(makePrimary(contact.id))}>
                      Make primary
                    </button>
                  )}
                  <button className="secondary-button" onClick={() => update(markContacted(contact.id))}>
                    Contacted today
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isModalOpen && (
        <AddContactModal clients={clients} onClose={() => setIsModalOpen(false)} onSaved={handleSaved} />
      )}

    </div>
  )
}

export default Contacts
