import type { AgeGroup, PatientSummary } from '../../shared/types/domain'
import { AGE_GROUPS } from '../../shared/types/domain'

export const PATIENT_SUMMARY_COLUMNS = 'id, patient_code, display_name, age_group, is_synthetic, created_at'

export interface PatientRow {
  id: string
  patient_code: string
  display_name: string
  age_group: string | null
  is_synthetic: boolean
  created_at: string
}

export function mapPatientRow(row: PatientRow): PatientSummary {
  const ageGroup = (AGE_GROUPS as readonly string[]).includes(row.age_group ?? '')
    ? (row.age_group as AgeGroup)
    : null
  return {
    id: row.id,
    patientCode: row.patient_code,
    displayName: row.display_name,
    ageGroup,
    isSynthetic: true,
    createdAt: row.created_at,
  }
}

export function totalPages(total: number, pageSize: number): number {
  return total === 0 ? 0 : Math.ceil(total / pageSize)
}
