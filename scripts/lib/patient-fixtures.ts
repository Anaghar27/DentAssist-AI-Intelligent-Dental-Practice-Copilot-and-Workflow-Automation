import type { AgeGroup } from '../../shared/types/domain'

export const PATIENT_FIXTURE_REFERENCE_DATE = '2026-12-14'

export interface DemoPatient {
  patientCode: string
  displayName: string
  birthDate: string
  registeredOn: string
  age: number
  ageGroup: AgeGroup
  dentalHistory: string
  medicalHistory: string
  allergies: string
  medications: string
  insurancePlan: string
}

export function ageOn(birthDate: string, onDate: string) {
  const birthYear = Number(birthDate.slice(0, 4))
  const year = Number(onDate.slice(0, 4))
  return year - birthYear - Number(onDate.slice(5) < birthDate.slice(5))
}

function ageGroup(age: number): AgeGroup {
  if (age < 13) return 'child'
  if (age < 18) return 'teen'
  if (age < 65) return 'adult'
  return 'senior'
}

const cedar = 'Cedar Dental Benefits · Cedar Harbor PPO'
const willow = 'Willow Dental Cooperative · Willow Family EPO'
const linden = 'Linden Dental Benefits · Linden Select PPO'
const uninsured = 'Self-pay'

type PatientDetails = Pick<DemoPatient, 'patientCode' | 'displayName' | 'birthDate' | 'registeredOn' | 'dentalHistory' | 'medicalHistory' | 'allergies' | 'medications' | 'insurancePlan'>
const patients = [
  {
    patientCode: 'DEMO-P001', displayName: 'Maya Bennett', birthDate: '1986-05-18', registeredOn: '2024-03-11',
    dentalHistory: 'Cold sensitivity near tooth 14; existing composite filling on that tooth.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'No daily medicines reported.', insurancePlan: cedar,
  },
  {
    patientCode: 'DEMO-P002', displayName: 'Daniel Park', birthDate: '1976-09-03', registeredOn: '2023-10-02',
    dentalHistory: 'Existing lower molar crown; examination after discomfort on chewing.',
    medicalHistory: 'Hypertension.', allergies: 'No known allergies reported.', medications: 'Losartan.', insurancePlan: linden,
  },
  {
    patientCode: 'DEMO-P003', displayName: 'Elena Morales', birthDate: '1954-04-27', registeredOn: '2022-02-15',
    dentalHistory: 'Periodontal maintenance; prior scaling and root planing.',
    medicalHistory: 'Type 2 diabetes.', allergies: 'No known allergies reported.', medications: 'Metformin.', insurancePlan: cedar,
  },
  {
    patientCode: 'DEMO-P004', displayName: 'Omar Haddad', birthDate: '1998-11-13', registeredOn: '2025-06-25',
    dentalHistory: 'Routine examination and cleaning; a prior posterior filling.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: willow,
  },
  {
    patientCode: 'DEMO-P005', displayName: 'Sofia Alvarez', birthDate: '2018-03-20', registeredOn: '2025-09-08',
    dentalHistory: 'Preventive visit with a parent; review of first permanent molar sealants.',
    medicalHistory: 'No significant conditions reported at intake.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: willow,
  },
  {
    patientCode: 'DEMO-P006', displayName: 'Priya Das', birthDate: '1991-06-02', registeredOn: '2024-05-23',
    dentalHistory: 'Evaluation of a possible cavity beside an older filling.',
    medicalHistory: 'Asthma.', allergies: 'No known allergies reported.', medications: 'Albuterol as needed.', insurancePlan: cedar,
  },
  {
    patientCode: 'DEMO-P007', displayName: 'Luka Petrov', birthDate: '2011-12-20', registeredOn: '2024-08-19',
    dentalHistory: 'Orthodontic consultation with a guardian for crowding.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: linden,
  },
  {
    patientCode: 'DEMO-P008', displayName: 'Fatima Yusuf', birthDate: '1981-01-29', registeredOn: '2023-04-03',
    dentalHistory: 'Root canal consultation for a symptomatic previously restored molar.',
    medicalHistory: 'No significant conditions reported.', allergies: 'Penicillin, rash reported.', medications: 'No daily medicines reported.', insurancePlan: cedar,
  },
  {
    patientCode: 'DEMO-P009', displayName: 'Evan Clarke', birthDate: '1960-12-30', registeredOn: '2023-06-09',
    dentalHistory: 'Implant consultation for a healed site after extraction of tooth 30.',
    medicalHistory: 'History of atrial fibrillation.', allergies: 'No known allergies reported.', medications: 'Apixaban per patient report.', insurancePlan: linden,
  },
  {
    patientCode: 'DEMO-P010', displayName: 'Isabella Costa', birthDate: '2004-08-18', registeredOn: '2025-01-13',
    dentalHistory: 'Retainer follow-up after completing orthodontic treatment.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: willow,
  },
  {
    patientCode: 'DEMO-P011', displayName: 'Nolan Reyes', birthDate: '2016-11-03', registeredOn: '2024-02-17',
    dentalHistory: 'Parent accompanied a visit for a cavity in a primary molar.',
    medicalHistory: 'No significant conditions reported.', allergies: 'Latex, contact rash reported.', medications: 'None reported.', insurancePlan: linden,
  },
  {
    patientCode: 'DEMO-P012', displayName: 'Hana Suzuki', birthDate: '1970-05-26', registeredOn: '2024-09-30',
    dentalHistory: 'Discussion of replacing an older crown after recurrent decay was suspected.',
    medicalHistory: 'Hypothyroidism.', allergies: 'No known allergies reported.', medications: 'Levothyroxine.', insurancePlan: cedar,
  },
  {
    patientCode: 'DEMO-P013', displayName: 'Noah Iyer', birthDate: '2013-12-28', registeredOn: '2025-03-07',
    dentalHistory: 'Parent accompanied a mixed-dentition examination.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: willow,
  },
  {
    patientCode: 'DEMO-P014', displayName: 'Yara Nasser', birthDate: '1967-07-10', registeredOn: '2022-11-03',
    dentalHistory: 'Periodontal reevaluation for bleeding on brushing.',
    medicalHistory: 'Seasonal allergies.', allergies: 'No known medication allergies reported.', medications: 'Cetirizine as needed.', insurancePlan: linden,
  },
  {
    patientCode: 'DEMO-P015', displayName: 'Rosa Valdez', birthDate: '1948-02-17', registeredOn: '2022-05-19',
    dentalHistory: 'Lower partial denture assessment and adjustment.',
    medicalHistory: 'Osteoarthritis.', allergies: 'No known allergies reported.', medications: 'Acetaminophen as needed, per report.', insurancePlan: uninsured,
  },
  {
    patientCode: 'DEMO-P016', displayName: 'Theo Martin', birthDate: '2001-02-22', registeredOn: '2025-08-12',
    dentalHistory: 'Sensitivity assessment near exposed root surfaces.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: uninsured,
  },
  {
    patientCode: 'DEMO-P017', displayName: 'Leila Chen', birthDate: '2009-07-07', registeredOn: '2024-01-22',
    dentalHistory: 'Fixed orthodontic appliance follow-up with a parent.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: willow,
  },
  {
    patientCode: 'DEMO-P018', displayName: 'Camille Okafor', birthDate: '1989-12-13', registeredOn: '2025-07-10',
    dentalHistory: 'Routine hygiene visit and monitoring of existing restorations.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: cedar,
  },
  {
    patientCode: 'DEMO-P019', displayName: 'Samuel Mensah', birthDate: '1958-09-21', registeredOn: '2023-01-26',
    dentalHistory: 'Review of prior root canal and crown; no current pain reported.',
    medicalHistory: 'Hypertension.', allergies: 'No known allergies reported.', medications: 'Amlodipine.', insurancePlan: linden,
  },
  {
    patientCode: 'DEMO-P020', displayName: 'Beatrice Laurent', birthDate: '1961-10-06', registeredOn: '2022-09-16',
    dentalHistory: 'Examination after loss of a lower premolar; review of replacement options.',
    medicalHistory: 'No significant conditions reported.', allergies: 'No known allergies reported.', medications: 'None reported.', insurancePlan: willow,
  },
] satisfies PatientDetails[]

export const DEMO_PATIENTS: readonly DemoPatient[] = patients.map((patient) => {
  const age = ageOn(patient.birthDate, PATIENT_FIXTURE_REFERENCE_DATE)
  return { ...patient, age, ageGroup: ageGroup(age) }
})
