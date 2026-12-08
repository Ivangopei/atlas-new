import { useEffect, useState } from 'react'
import type { ChangeEvent, FormEvent } from 'react'
import { fetchClients } from '../services/clientService'
import type { Client } from '../services/clientService'
import {
  dateLabel,
  downloadDocument,
  fetchDocuments,
  filterDocuments,
  formatFileSize,
  saveDocument,
  setDocumentStatus,
  uploadFile,
  validateDocumentInput,
  validateFile,
} from '../services/documentService'
import type { ClientDocument, DocumentStatus } from '../services/documentService'

// documents page (ATL-8)

const statusLabels: Record<DocumentStatus, string> = {
  received: 'Received',
  waiting: 'Waiting on client',
  missing: 'Missing',
  expiring: 'Expiring soon',
}

const tabs: (DocumentStatus | 'all')[] = ['all', 'received', 'waiting', 'missing', 'expiring']

const categories = ['Contract', 'Form', 'License', 'Insurance', 'Tax', 'Report', 'ID', 'Other']

type AddDocumentModalProps = {
  clients: Client[]
  defaultClientId?: number
  onClose: () => void
  onSaved: (doc: ClientDocument) => void
}

export function AddDocumentModal({ clients, defaultClientId, onClose, onSaved }: AddDocumentModalProps) {
  const [file, setFile] = useState<File | null>(null)
  const [errors, setErrors] = useState<string[]>([])
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)

    const input = {
      clientId: String(form.get('client') ?? ''),
      name: String(form.get('name') ?? ''),
      category: String(form.get('category') ?? 'Other'),
      status: (form.get('status') ?? 'missing') as 'waiting' | 'missing',
      file,
    }

    const problems = validateDocumentInput(input)
    if (problems.length > 0) {
      setErrors(problems)
      return
    }

    setSaving(true)
    try {
      onSaved(await saveDocument(input))
    } catch (err) {
      setErrors([err instanceof Error ? err.message : 'Could not save the document.'])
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
      <div className="modal" role="dialog" aria-modal="true" aria-labelledby="add-document-title">
        <div className="modal-header">
          <h3 id="add-document-title">Add document</h3>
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
              <label htmlFor="document-client">Client</label>
              <select id="document-client" name="client" defaultValue={defaultClientId ?? ''}>
                <option value="">Pick a client</option>
                {clients.map((client) => (
                  <option value={client.id} key={client.id}>{client.name}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="document-name">Document name</label>
              <input id="document-name" name="name" type="text" maxLength={200} placeholder="e.g. Signed job descriptions" />
            </div>

            <div className="form-field">
              <label htmlFor="document-category">Category</label>
              <select id="document-category" name="category" defaultValue="Contract">
                {categories.map((category) => (
                  <option value={category} key={category}>{category}</option>
                ))}
              </select>
            </div>

            <div className="form-field">
              <label htmlFor="document-file">File (optional, PDF or image, up to 5 MB)</label>
              <input
                id="document-file"
                type="file"
                className="file-input"
                accept=".pdf,.png,.jpg,.jpeg"
                onChange={(event: ChangeEvent<HTMLInputElement>) => setFile(event.target.files?.[0] ?? null)}
              />
              {file && <span className="file-picked">{file.name}, {formatFileSize(file.size)}</span>}
            </div>

            {!file && (
              <div className="form-field">
                <label htmlFor="document-status">Status</label>
                <select id="document-status" name="status" defaultValue="missing">
                  <option value="missing">Missing</option>
                  <option value="waiting">Waiting on client</option>
                </select>
              </div>
            )}
          </div>

          <div className="modal-footer">
            <button type="button" className="secondary-button" onClick={onClose}>Cancel</button>
            <button type="submit" disabled={saving}>
              {saving ? 'Saving…' : file ? 'Upload document' : 'Add to checklist'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

type DocumentRowProps = {
  doc: ClientDocument
  onChanged: (doc: ClientDocument) => void
  onError: (message: string) => void
}

// one row, used here and on the client page
export function DocumentRow({ doc, onChanged, onError }: DocumentRowProps) {
  async function run(action: () => Promise<ClientDocument | void>) {
    try {
      const result = await action()
      if (result) onChanged(result)
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Something went wrong.')
    }
  }

  function handlePick(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const problem = validateFile(file)
    if (problem) {
      onError(problem)
      return
    }
    run(() => uploadFile(doc.id, file))
  }

  return (
    <tr>
      <td>
        <div className="document-name">{doc.name}</div>
        <div className="document-category">{doc.category}</div>
      </td>

      <td>
        <span className={`status-badge status-${doc.status}`}>{statusLabels[doc.status]}</span>
      </td>

      <td>
        {doc.file_name ? (
          <>
            <div className="file-name">{doc.file_name}</div>
            <div className="file-size">{formatFileSize(doc.file_size_bytes)}</div>
          </>
        ) : (
          <span className="file-empty">No file yet</span>
        )}
      </td>

      <td>{dateLabel(doc)}</td>

      <td className="row-actions">
        {doc.has_file && (
          <button className="secondary-button" onClick={() => run(() => downloadDocument(doc))}>Download</button>
        )}
        <label className="secondary-button upload-button">
          {doc.has_file ? 'Replace' : 'Upload'}
          <input type="file" accept=".pdf,.png,.jpg,.jpeg" hidden onChange={handlePick} />
        </label>
        {doc.status === 'missing' && (
          <button className="secondary-button" onClick={() => run(() => setDocumentStatus(doc.id, 'waiting'))}>Requested</button>
        )}
      </td>
    </tr>
  )
}

function Documents() {
  const [documents, setDocuments] = useState<ClientDocument[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<DocumentStatus | 'all'>('all')
  const [search, setSearch] = useState('')
  const [isModalOpen, setIsModalOpen] = useState(false)

  useEffect(() => {
    Promise.all([fetchDocuments(), fetchClients()])
      .then(([docList, clientList]) => {
        setDocuments(docList)
        setClients(clientList)
      })
      .catch((err: Error) => setError(err.message))
      .finally(() => setLoading(false))
  }, [])

  function replaceDoc(updated: ClientDocument) {
    setDocuments((current) => current.map((d) => (d.id === updated.id ? updated : d)))
    setError(null)
  }

  function handleSaved(newDoc: ClientDocument) {
    setDocuments([...documents, newDoc])
    setIsModalOpen(false)
  }

  const visible = filterDocuments(documents, tab, search)
  const clientNames = [...new Set(visible.map((doc) => doc.client))]

  return (
    <div className="documents-page">

      <div className="page-header">
        <p className="page-description">Paperwork for every client, and what's still missing.</p>
        <button onClick={() => setIsModalOpen(true)}>+ Upload Document</button>
      </div>

      <div className="page-toolbar">
        <div className="status-tabs">
          {tabs.map((value) => (
            <button key={value} className={`status-tab${tab === value ? ' active' : ''}`} onClick={() => setTab(value)}>
              {value === 'all' ? 'All' : statusLabels[value]}
            </button>
          ))}
        </div>

        <input
          type="text"
          placeholder="Search documents..."
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
      </div>

      {error && <div className="load-error" role="alert"><span>{error}</span></div>}
      {loading && <p className="table-empty">Loading documents…</p>}
      {!loading && visible.length === 0 && <p className="table-empty">No documents match.</p>}

      {clientNames.map((clientName) => {
        const clientDocs = visible.filter((doc) => doc.client === clientName)

        return (
          <section className="document-group" key={clientName}>
            <div className="document-group-header">
              <h3>{clientName}</h3>
              <span className="document-group-count">
                {clientDocs.length} {clientDocs.length === 1 ? 'document' : 'documents'}
              </span>
            </div>

            <div className="table-card">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Document</th>
                    <th>Status</th>
                    <th>File</th>
                    <th>Date</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {clientDocs.map((doc) => (
                    <DocumentRow key={doc.id} doc={doc} onChanged={replaceDoc} onError={setError} />
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )
      })}

      {isModalOpen && (
        <AddDocumentModal clients={clients} onClose={() => setIsModalOpen(false)} onSaved={handleSaved} />
      )}

    </div>
  )
}

export default Documents
