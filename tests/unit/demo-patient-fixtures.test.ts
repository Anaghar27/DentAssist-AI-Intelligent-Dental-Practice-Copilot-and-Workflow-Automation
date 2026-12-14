import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DEMO_PATIENTS, PATIENT_FIXTURE_REFERENCE_DATE, ageOn } from '../../scripts/lib/patient-fixtures'
import { createMockClinicalProvider } from '../../server/providers/clinical-ai'
import { createMockInsuranceProvider } from '../../server/providers/insurance-ai'
import { groundInsurance } from '../../server/services/insurance-grounding'
import { parseInsurancePdf } from '../../server/services/insurance-pdf'
import { groundDraft } from '../../server/services/soap'

function asset(filename: string) {
  return readFileSync(new URL(`../../data/demo/${filename}`, import.meta.url))
}

describe('portfolio patient and source fixtures', () => {
  it('retains twenty unique patient codes with reproducible ages and valid dates', () => {
    expect(DEMO_PATIENTS.map(p => p.patientCode)).toEqual(Array.from({ length: 20 }, (_, i) => `DEMO-P${String(i + 1).padStart(3, '0')}`))
    expect(new Set(DEMO_PATIENTS.map(p => p.displayName)).size).toBe(20)
    expect(DEMO_PATIENTS.map(p => p.age)).toEqual([40, 50, 72, 28, 8, 35, 14, 45, 65, 22, 10, 56, 12, 59, 78, 25, 17, 37, 68, 65])
    for (const patient of DEMO_PATIENTS) {
      expect(patient.displayName).toMatch(/^\p{L}+ \p{L}+$/u)
      expect(patient.displayName).not.toMatch(/test|dummy|fake/i)
      for (const date of [patient.birthDate, patient.registeredOn]) {
        expect(new Date(date).toISOString().slice(0, 10)).toBe(date)
      }
      expect(patient.birthDate < patient.registeredOn && patient.registeredOn <= PATIENT_FIXTURE_REFERENCE_DATE).toBe(true)
      expect(patient.ageGroup).toBe(patient.age < 13 ? 'child' : patient.age < 18 ? 'teen' : patient.age < 65 ? 'adult' : 'senior')
    }
    expect(ageOn('2011-12-20', '2026-12-19')).toBe(14)
    expect(ageOn('2011-12-20', '2026-12-20')).toBe(15)
  })

  it('grounds the consultation in the case history and leaves the diagnosis open', async () => {
    const transcript = asset('bennett-consultation.txt').toString('utf8')
    const patient = DEMO_PATIENTS[0]!
    expect(patient).toMatchObject({
      displayName: 'Maya Bennett', ageGroup: 'adult',
      medicalHistory: 'No significant conditions reported.',
      allergies: 'No known allergies reported.',
      medications: 'No daily medicines reported.',
    })
    expect(transcript).toContain(`Patient: ${patient.displayName}`)
    const encounterDate = /^Encounter date: (\d{4}-\d{2}-\d{2})$/m.exec(transcript)![1]!
    expect(patient.registeredOn <= encounterDate && encounterDate <= PATIENT_FIXTURE_REFERENCE_DATE).toBe(true)
    expect(ageOn(patient.birthDate, encounterDate)).toBe(40)
    expect(patient.dentalHistory).toMatch(/tooth 14/i)
    expect(transcript).toContain('Universal numbering system')
    expect(transcript).toContain('no daily medicines, and no known allergies')
    const { raw } = await createMockClinicalProvider().extract(transcript, AbortSignal.timeout(5000))
    const { note, evidence } = groundDraft(raw, transcript)
    expect(note).toMatchObject({
      subjective: { chiefComplaint: 'Cold sensitivity in an upper left back tooth.', duration: 'Three days.' },
      objective: ['Tooth 14 has an existing occlusal composite restoration.', 'Tooth 14 was not tender to percussion.'],
      assessment: null,
      requiresReview: true,
    })
    expect(note.missingInformation).toContain('Assessment not stated')
    expect(evidence).toHaveLength(6)
    expect(evidence.every(item => transcript.slice(item.start, item.end) === item.quote)).toBe(true)
  })

  it('extracts the matching benefit summary without inventing a family deductible', async () => {
    const pages = await parseInsurancePdf(asset('cedar-harbor-benefits.pdf'))
    expect(pages).toHaveLength(1)
    const { text } = pages[0]!
    expect(text).toContain('Fictional portfolio sample.')
    expect(text).toContain('Remaining in-network annual benefit as of issue date: $1,120.')
    expect(text).toContain('Out-of-network coverage is based on the plan allowance.')
    const { raw } = await createMockInsuranceProvider().extract(pages, AbortSignal.timeout(5000))
    const { draft, evidence, warnings } = groundInsurance(raw, pages)
    expect(`${draft.provider} · ${draft.planName}`).toBe(DEMO_PATIENTS[0]!.insurancePlan)
    expect(draft).toMatchObject({
      memberName: DEMO_PATIENTS[0]!.displayName,
      memberId: 'DEMO-CEDAR-MB-001',
      groupNumber: 'DEMO-CEDAR-G26',
      planType: 'PPO',
      effectiveDate: '2026-01-01',
      benefitPeriod: { start: '2026-01-01', end: '2026-12-31' },
      currency: 'USD',
      inNetwork: { annualMaximumCents: 150000, individualDeductibleCents: 5000, familyDeductibleCents: null, preventivePct: 100, basicPct: 80, majorPct: 50, orthodonticPct: 0 },
      outOfNetwork: { annualMaximumCents: 100000, individualDeductibleCents: 10000, familyDeductibleCents: null, preventivePct: 80, basicPct: 60, majorPct: 40, orthodonticPct: 0 },
      waitingPeriod: 'Six months from enrollment for major services.',
      frequencyLimits: ['Two routine exams and two cleanings per calendar year.', 'One set of bitewings per calendar year.'],
      exclusions: ['Cosmetic whitening and elective orthodontics.'],
    })
    expect(draft.benefitPeriod.start! <= '2026-12-10' && draft.benefitPeriod.end! >= '2026-12-10').toBe(true)
    expect(112000).toBeLessThan(draft.inNetwork.annualMaximumCents!)
    expect(warnings).toEqual([])
    expect(evidence['inNetwork.annualMaximumCents']).toHaveLength(2)
    for (const entries of Object.values(evidence)) {
      for (const entry of entries) expect(text.slice(entry.startOffset, entry.endOffset)).toBe(entry.quote)
    }
  })
})
