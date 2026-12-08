// documents (ATL-8): checklist + file uploads

import { apiDownload, apiRequest } from '../api/apiClient'

export type DocumentStatus = 'received' | 'waiting' | 'missing' | 'expiring'

// same shape as GET /api/documents
export type ClientDocument = {
  id: number
  name: string
  category: string
  file_name: string | null
  file_size_bytes: number | null
  content_type: string | null
  has_file: boolean
  requested_on: string | null
  uploaded_on: string | null
  expires_on: string | null
  client_id: number
  client: string
  status: DocumentStatus
}

export type NewDocumentInput = {
  clientId: string
  name: string
  category: string
  status: 'waiting' | 'missing'
  file: File | null
}

export const MAX_FILE_SIZE = 5 * 1024 * 1024
export const ALLOWED_FILE_TYPES = ['application/pdf', 'image/png', 'image/jpeg']

// checked again on the server, this is so the user doesn't wait for an upload that will fail
export function validateFile(file: Pick<File, 'type' | 'size'>): string | null {
  if (!ALLOWED_FILE_TYPES.includes(file.type)) return 'Only PDF, PNG and JPG files can be uploaded.'
  if (file.size === 0) return 'File is empty.'
  if (file.size > MAX_FILE_SIZE) return 'File is too big. The limit is 5 MB.'
  return null
}

export function validateDocumentInput(input: NewDocumentInput): string[] {
  const errors: string[] = []
  if (!input.clientId) errors.push('Client is required.')
  if (!input.name.trim()) errors.push('Document name is required.')
  if (input.file) {
    const problem = validateFile(input.file)
    if (problem) errors.push(problem)
  }
  return errors
}

// 245760 -> "240 KB"
export function formatFileSize(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

function shortDate(value: string): string {
  const [year, month, day] = value.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
}

// what the date column says for each status
export function dateLabel(doc: ClientDocument): string {
  if (doc.status === 'expiring' && doc.expires_on) return `Expires ${shortDate(doc.expires_on)}`
  if (doc.uploaded_on) return `Uploaded ${shortDate(doc.uploaded_on)}`
  if (doc.requested_on) return `Requested ${shortDate(doc.requested_on)}`
  return ''
}

export function filterDocuments(docs: ClientDocument[], status: DocumentStatus | 'all', search: string): ClientDocument[] {
  const term = search.trim().toLowerCase()
  return docs.filter((doc) => {
    if (status !== 'all' && doc.status !== status) return false
    if (!term) return true
    return `${doc.name} ${doc.category} ${doc.client} ${doc.file_name ?? ''}`.toLowerCase().includes(term)
  })
}

// api calls

export function fetchDocuments(clientId?: number): Promise<ClientDocument[]> {
  return apiRequest<ClientDocument[]>(`/api/documents${clientId ? `?client_id=${clientId}` : ''}`)
}

export function uploadFile(documentId: number, file: File): Promise<ClientDocument> {
  const body = new FormData()
  body.append('file', file)
  return apiRequest<ClientDocument>(`/api/documents/${documentId}/file`, { method: 'POST', body })
}

// adds the checklist item, then uploads the file if there is one
export async function saveDocument(input: NewDocumentInput): Promise<ClientDocument> {
  const doc = await apiRequest<ClientDocument>('/api/documents', {
    method: 'POST',
    body: JSON.stringify({
      client_id: Number(input.clientId),
      name: input.name.trim(),
      category: input.category,
      status: input.status,
    }),
  })
  return input.file ? uploadFile(doc.id, input.file) : doc
}

export function setDocumentStatus(documentId: number, status: 'waiting' | 'missing' | 'received'): Promise<ClientDocument> {
  return apiRequest<ClientDocument>(`/api/documents/${documentId}`, { method: 'PATCH', body: JSON.stringify({ status }) })
}

// download through fetch so the login token gets sent, then hand the file to the browser
export async function downloadDocument(doc: ClientDocument): Promise<void> {
  const blob = await apiDownload(`/api/documents/${doc.id}/file`)
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = doc.file_name ?? 'document'
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
