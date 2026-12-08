import { describe, expect, it } from 'vitest'
import { dateLabel, filterDocuments, formatFileSize, validateDocumentInput, validateFile } from './documentService'
import type { ClientDocument } from './documentService'

function doc(overrides: Partial<ClientDocument>): ClientDocument {
  return {
    id: 1, name: 'Service agreement', category: 'Contract', file_name: null, file_size_bytes: null,
    content_type: null, has_file: false, requested_on: '2026-11-01', uploaded_on: null, expires_on: null,
    client_id: 1, client: 'ABC Manufacturing', status: 'missing', ...overrides,
  }
}

describe('validateFile (ATL-8)', () => {
  it('accepts pdfs and images under 5 MB', () => {
    expect(validateFile({ type: 'application/pdf', size: 1000 })).toBeNull()
    expect(validateFile({ type: 'image/jpeg', size: 1000 })).toBeNull()
  })

  it('rejects other types, empty files and big files', () => {
    expect(validateFile({ type: 'application/zip', size: 10 })).toMatch(/Only PDF/)
    expect(validateFile({ type: 'application/pdf', size: 0 })).toBe('File is empty.')
    expect(validateFile({ type: 'application/pdf', size: 6 * 1024 * 1024 })).toMatch(/5 MB/)
  })
})

describe('validateDocumentInput', () => {
  it('needs a client and a name, file is optional', () => {
    expect(validateDocumentInput({ clientId: '1', name: 'W-9', category: 'Tax', status: 'missing', file: null })).toEqual([])
    expect(validateDocumentInput({ clientId: '', name: ' ', category: 'Tax', status: 'missing', file: null })).toEqual([
      'Client is required.', 'Document name is required.',
    ])
  })
})

describe('formatFileSize', () => {
  it('shows KB and MB', () => {
    expect(formatFileSize(245760)).toBe('240 KB')
    expect(formatFileSize(300)).toBe('1 KB')
    expect(formatFileSize(3 * 1024 * 1024)).toBe('3.0 MB')
    expect(formatFileSize(null)).toBe('')
  })
})

describe('dateLabel', () => {
  it('picks expires, uploaded or requested', () => {
    expect(dateLabel(doc({ status: 'expiring', expires_on: '2026-12-20', uploaded_on: '2026-10-01' }))).toBe('Expires Dec 20')
    expect(dateLabel(doc({ status: 'received', uploaded_on: '2026-10-01' }))).toBe('Uploaded Oct 1')
    expect(dateLabel(doc({}))).toBe('Requested Nov 1')
  })
})

describe('filterDocuments', () => {
  const docs = [doc({ id: 1 }), doc({ id: 2, name: 'W-9', category: 'Tax', status: 'received', client: 'Global Foods' })]

  it('filters by status tab and search', () => {
    expect(filterDocuments(docs, 'received', '').map((d) => d.id)).toEqual([2])
    expect(filterDocuments(docs, 'all', 'global').map((d) => d.id)).toEqual([2])
    expect(filterDocuments(docs, 'missing', 'global')).toEqual([])
  })
})
