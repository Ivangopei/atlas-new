import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { clientStatusLabels, deleteClient, fetchClient, fetchClients, programLabels, summarizeClient } from '../services/clientService'
import type { Client } from '../services/clientService'
import { fetchContacts, formatLastContacted } from '../services/contactService'
import type { Contact } from '../services/contactService'
import { fetchDocuments } from '../services/documentService'
import type { ClientDocument } from '../services/documentService'
import { fetchFollowUps, formatDue, splitByDone } from '../services/followUpService'
import type { FollowUp } from '../services/followUpService'
import { fetchTasks } from '../services/taskService'
import type { Task } from '../services/taskService'
import { AddClientModal } from './Clients'
import { AddContactModal } from './Contacts'
import { AddDocumentModal, DocumentRow } from './Documents'
import { AddTaskModal } from './Tasks'

// one client on one page (ATL-4): programs, contacts, tasks, documents, follow-ups

type ClientData = {
  client: Client
  contacts: Contact[]
  tasks: Task[]
  documents: ClientDocument[]
  followUps: FollowUp[]
}

type Modal = 'edit' | 'task' | 'contact' | 'document' | null

function ClientDetail() {
  const { clientId } = useParams()
  const id = Number(clientId)
  const navigate = useNavigate()

  const [data, setData] = useState<ClientData | null>(null)
  const [allClients, setAllClients] = useState<Client[]>([])
  const [error, setError] = useState<string | null>(null)
  const [modal, setModal] = useState<Modal>(null)

  useEffect(() => {
    Promise.all([fetchClient(id), fetchContacts(id), fetchTasks(id), fetchDocuments(id), fetchFollowUps(id), fetchClients()])
      .then(([client, contacts, tasks, documents, followUps, clients]) => {
        setData({ client, contacts, tasks, documents, followUps })
        setAllClients(clients)
      })
      .catch((err: Error) => setError(err.message))
  }, [id])

  if (error && !data) {
    return (
      <div className="load-error" role="alert">
        <span>{error}</span>
        <Link className="secondary-button" to="/clients">Back to clients</Link>
      </div>
    )
  }

  if (!data) return <p className="table-empty">Loading client…</p>

  const { client, contacts, tasks, documents, followUps } = data
  const summary = summarizeClient(tasks, documents)
  const primary = contacts.find((contact) => contact.is_primary)
  const openTasks = tasks.filter((task) => task.status !== 'done')
  const { upcoming } = splitByDone(followUps)

  async function handleDelete() {
    if (!window.confirm(`Delete ${client.name}? This also deletes their contacts, tasks and documents.`)) return
    try {
      await deleteClient(client.id)
      navigate('/clients')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete the client.')
    }
  }

  function closeAndUpdate(change: Partial<ClientData>) {
    setData((current) => (current ? { ...current, ...change } : current))
    setModal(null)
  }

  return (
    <div className="client-detail-page">
      <Link className="back-link" to="/clients">← All clients</Link>

      <div className="page-header">
        <div>
          <h2 className="client-detail-name">{client.name}</h2>
          <div className="client-meta">
            {client.type === 'business' ? 'Business' : 'Individual'}
            {client.industry ? `, ${client.industry}` : ''}
            {client.location ? `, ${client.location}` : ''}
          </div>
          <div className="program-tags">
            {client.programs.map((program) => (
              <span className={`program-tag program-${program}`} key={program}>{programLabels[program]}</span>
            ))}
            <span className={`status-badge status-${client.status}`}>{clientStatusLabels[client.status]}</span>
          </div>
        </div>

        <div className="row-actions">
          <button className="secondary-button" onClick={() => setModal('edit')}>Edit</button>
          <button className="secondary-button danger-button" onClick={handleDelete}>Delete</button>
        </div>
      </div>

      {error && <div className="load-error" role="alert"><span>{error}</span></div>}

      <div className="summary-cards">
        <div className="summary-card">
          <span className="summary-label">Primary contact</span>
          <strong>{primary?.name ?? 'None yet'}</strong>
          <span className="summary-sub">{primary?.email ?? primary?.phone ?? ''}</span>
        </div>
        <div className="summary-card">
          <span className="summary-label">Open tasks</span>
          <strong>{summary.openTasks}</strong>
          <span className="summary-sub">{summary.overdueTasks} overdue</span>
        </div>
        <div className="summary-card">
          <span className="summary-label">Documents</span>
          <strong>{summary.documentsReceived} received</strong>
          <span className="summary-sub">{summary.documentsNeeded} still needed</span>
        </div>
      </div>

      <section className="detail-section">
        <div className="detail-section-header">
          <h3>Open tasks</h3>
          <button className="secondary-button" onClick={() => setModal('task')}>+ Task</button>
        </div>
        <div className="table-card">
          <table className="data-table">
            <tbody>
              {openTasks.length === 0 && <tr><td className="table-empty">No open tasks.</td></tr>}
              {openTasks.map((task) => (
                <tr key={task.id}>
                  <td>
                    <div className="task-title">{task.title}</div>
                    {task.waitingOn && <div className="task-meta">Waiting on {task.waitingOn}</div>}
                  </td>
                  <td><span className={`status-badge status-${task.status}`}>{task.status.replace('-', ' ')}</span></td>
                  <td className={task.overdue ? 'due-overdue' : ''}>{task.overdue ? `Overdue, ${task.due}` : task.due}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="detail-section">
        <div className="detail-section-header">
          <h3>Document checklist</h3>
          <button className="secondary-button" onClick={() => setModal('document')}>+ Document</button>
        </div>
        <div className="table-card">
          <table className="data-table">
            <tbody>
              {documents.length === 0 && <tr><td className="table-empty">No documents yet.</td></tr>}
              {documents.map((doc) => (
                <DocumentRow
                  key={doc.id}
                  doc={doc}
                  onError={setError}
                  onChanged={(updated) => closeAndUpdate({ documents: documents.map((d) => (d.id === updated.id ? updated : d)) })}
                />
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="detail-section">
        <div className="detail-section-header">
          <h3>Contacts</h3>
          <button className="secondary-button" onClick={() => setModal('contact')}>+ Contact</button>
        </div>
        <div className="table-card">
          <table className="data-table">
            <tbody>
              {contacts.length === 0 && <tr><td className="table-empty">No contacts yet.</td></tr>}
              {contacts.map((contact) => (
                <tr key={contact.id}>
                  <td>
                    <div className="contact-name">{contact.name}</div>
                    {contact.is_primary && <span className="primary-badge">Primary</span>}
                  </td>
                  <td>{contact.role ?? '—'}</td>
                  <td>{contact.email ?? ''} {contact.phone ?? ''}</td>
                  <td>Last contact {formatLastContacted(contact.last_contacted_on).toLowerCase()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="detail-section">
        <div className="detail-section-header">
          <h3>Upcoming follow-ups</h3>
          <Link className="secondary-button" to="/follow-ups">All follow-ups</Link>
        </div>
        <div className="followup-list">
          {upcoming.length === 0 && <p className="table-empty">Nothing scheduled.</p>}
          {upcoming.map((item) => (
            <div className="followup-row" key={item.id}>
              <span className={`method-pill method-${item.method}`}>{item.method}</span>
              <div>
                <div className="followup-subject">{item.subject}</div>
                <div className="followup-person">{item.contact}</div>
              </div>
              <div className="followup-due">{formatDue(item.due_at)}</div>
              <span />
            </div>
          ))}
        </div>
      </section>

      {modal === 'edit' && (
        <AddClientModal existing={client} onClose={() => setModal(null)} onSaved={(updated) => closeAndUpdate({ client: updated })} />
      )}
      {modal === 'task' && (
        <AddTaskModal
          clients={allClients}
          contacts={contacts}
          defaultClientId={client.id}
          onClose={() => setModal(null)}
          onSaved={(task) => closeAndUpdate({ tasks: task.clientId === client.id ? [...tasks, task] : tasks })}
        />
      )}
      {modal === 'contact' && (
        <AddContactModal
          clients={allClients}
          defaultClientId={client.id}
          onClose={() => setModal(null)}
          onSaved={() => fetchContacts(id).then((list) => closeAndUpdate({ contacts: list }))}
        />
      )}
      {modal === 'document' && (
        <AddDocumentModal
          clients={allClients}
          defaultClientId={client.id}
          onClose={() => setModal(null)}
          onSaved={(doc) => closeAndUpdate({ documents: doc.client_id === client.id ? [...documents, doc] : documents })}
        />
      )}
    </div>
  )
}

export default ClientDetail
