import type { StaffRole } from './roles'

export interface StaffProfile {
  id: string
  fullName: string
  role: StaffRole
  isActive: boolean
  demo?: boolean
}

export const AGE_GROUPS = ['child', 'teen', 'adult', 'senior'] as const
export type AgeGroup = (typeof AGE_GROUPS)[number]

export interface PatientSummary {
  id: string
  patientCode: string
  displayName: string
  ageGroup: AgeGroup | null
  isSynthetic: true
  createdAt: string
}

export interface Pagination {
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export interface PatientListData {
  items: PatientSummary[]
  pagination: Pagination
}

export interface HealthData {
  status: 'ok'
  service: 'dentassist-ai'
  time: string
}

export interface DashboardMetrics {
  pendingReviews: number
  documentsInProgress: number
  approvedThisWeek: number
  needsRevision: number
}
