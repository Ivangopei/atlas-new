// contacts (ATL-6)

import { apiRequest } from '../api/apiClient'

export type Contact = {
  id: number
  name: string
  role: string | null
  email: string | null
  phone: string | null
  is_primary: boolean
  last_contacted_on: string | null
  client_id: number
  company: string
}

export function fetchContacts(): Promise<Contact[]> {
  return apiRequest<Contact[]>('/api/contacts')
}
