# Synthetic patient and demonstration fixture preview

**The owner approved this staff preview for scoped hosted initialization on December 14, 2026.** This preview is fictional. It contains no patient contact information or real insurance identifiers.

## Existing fixture quality

The earlier seed used names such as `Ari Demo-001`, assigned age groups cyclically and left two age groups empty. It provided no dates or clinical histories. The prior workflow samples shared source files with evaluation fixtures and were not paired to the same named synthetic patient. This preview preserves the stable patient codes and adds a dedicated paired staff example.

## What recruiters will see

The protected staff directory and selectors will show natural names, stable patient codes and age groups for twenty staff patients after approved initialization. The existing detail page also shows the date the database record was created. Dates of birth, reference ages, registration dates, histories, allergies, medications and plan names below are local scenario material. The existing patient schema has no columns for these details, gender, contact information, occupation, emergency contacts or guardians. Displaying those data fields in the patient chart requires a separate proposal.

In the protected workflow preview, open **Clinical documentation → New clinical draft**, select **DEMO-P001 · Maya Bennett**, and choose **Maya Bennett (DEMO-P001)** from the existing sample picker. The [consultation transcript](../../data/demo/bennett-consultation.txt) appears in the editor. Generating a mock draft shows the verified source and grounded SOAP fields, keeps the diagnosis null, and requires review. In **Insurance processing → New insurance draft**, select the same patient and upload the [Cedar Harbor benefit summary](../../data/demo/cedar-harbor-benefits.pdf) through the existing staff upload. The detail screen shows the patient, independently grounded network tiers, and source evidence. The family deductible stays missing. The $1,120 remaining benefit appears in the PDF because the current extraction schema has no separate field for it.

The hosted demo has the approved expanded allowlist and admission is off. The local fixture implementation supports both exact file versions and preserves workspace isolation, expiry and mock providers.

## Separate approval required for public fixture activation

The [public fixture implementation and hosted migration report](07-public-fixtures.md) document the approved forward migration, exact allowlist, compatibility and recovery. The protected deployment and visitor admission require separate approval. The new case is selected for new workspaces. Existing workspaces and source bindings retain their original versions.

| Category | File | Bytes | SHA-256 |
| --- | --- | ---: | --- |
| Clinical | `bennett-consultation.txt` | 1,343 | `aac67ff1186c2cfb5961c8c8a69f3e5393db4ad89e10063ad5f4ddf6a645758d` |
| Insurance | `cedar-harbor-benefits.pdf` | 4,162 | `921eb83d3b3ac8b4e8e6f8d9c1dabee16775930803851915f52a6735cbe5dcfb` |

Present the fictional case name and adult age group in the existing public screens for the visitor's own temporary patient. Keep the independent patient UUID and `DEMO-P9xx` code, and scope the display to that workspace. This requires separate approval. It preserves the patient schema, storage and permission boundaries, and continues to create only temporary visitor records.

## Twenty local fixture profiles

Reference date **2026-12-14**. Ages are whole years on that date. Registration dates describe the fictional histories and are separate from the database creation timestamp. The population includes three children, two teenagers, three young adults aged 18–34, seven adults aged 35–64 and five adults aged 65 or older.

| Patient code | Fictional name | Age group | Birth date | Age | Scenario registration | Dental history or visit | Medical history | Allergies | Medications | Fictional plan |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| DEMO-P001 | Maya Bennett | adult | 1986-05-18 | 40 | 2024-03-11 | Cold sensitivity near tooth 14; existing composite filling on that tooth. | No significant conditions reported. | No known allergies reported. | No daily medicines reported. | Cedar Dental Benefits · Cedar Harbor PPO |
| DEMO-P002 | Daniel Park | adult | 1976-09-03 | 50 | 2023-10-02 | Existing lower molar crown; examination after discomfort on chewing. | Hypertension. | No known allergies reported. | Losartan. | Linden Dental Benefits · Linden Select PPO |
| DEMO-P003 | Elena Morales | senior | 1954-04-27 | 72 | 2022-02-15 | Periodontal maintenance; prior scaling and root planing. | Type 2 diabetes. | No known allergies reported. | Metformin. | Cedar Dental Benefits · Cedar Harbor PPO |
| DEMO-P004 | Omar Haddad | adult | 1998-11-13 | 28 | 2025-06-25 | Routine examination and cleaning; a prior posterior filling. | No significant conditions reported. | No known allergies reported. | None reported. | Willow Dental Cooperative · Willow Family EPO |
| DEMO-P005 | Sofia Alvarez | child | 2018-03-20 | 8 | 2025-09-08 | Preventive visit with a parent; review of first permanent molar sealants. | No significant conditions reported at intake. | No known allergies reported. | None reported. | Willow Dental Cooperative · Willow Family EPO |
| DEMO-P006 | Priya Das | adult | 1991-06-02 | 35 | 2024-05-23 | Evaluation of a possible cavity beside an older filling. | Asthma. | No known allergies reported. | Albuterol as needed. | Cedar Dental Benefits · Cedar Harbor PPO |
| DEMO-P007 | Luka Petrov | teen | 2011-12-20 | 14 | 2024-08-19 | Orthodontic consultation with a guardian for crowding. | No significant conditions reported. | No known allergies reported. | None reported. | Linden Dental Benefits · Linden Select PPO |
| DEMO-P008 | Fatima Yusuf | adult | 1981-01-29 | 45 | 2023-04-03 | Root canal consultation for a symptomatic previously restored molar. | No significant conditions reported. | Penicillin, rash reported. | No daily medicines reported. | Cedar Dental Benefits · Cedar Harbor PPO |
| DEMO-P009 | Evan Clarke | senior | 1960-12-30 | 65 | 2023-06-09 | Implant consultation for a healed site after extraction of tooth 30. | History of atrial fibrillation. | No known allergies reported. | Apixaban per patient report. | Linden Dental Benefits · Linden Select PPO |
| DEMO-P010 | Isabella Costa | adult | 2004-08-18 | 22 | 2025-01-13 | Retainer follow-up after completing orthodontic treatment. | No significant conditions reported. | No known allergies reported. | None reported. | Willow Dental Cooperative · Willow Family EPO |
| DEMO-P011 | Nolan Reyes | child | 2016-11-03 | 10 | 2024-02-17 | Parent accompanied a visit for a cavity in a primary molar. | No significant conditions reported. | Latex, contact rash reported. | None reported. | Linden Dental Benefits · Linden Select PPO |
| DEMO-P012 | Hana Suzuki | adult | 1970-05-26 | 56 | 2024-09-30 | Discussion of replacing an older crown after recurrent decay was suspected. | Hypothyroidism. | No known allergies reported. | Levothyroxine. | Cedar Dental Benefits · Cedar Harbor PPO |
| DEMO-P013 | Noah Iyer | child | 2013-12-28 | 12 | 2025-03-07 | Parent accompanied a mixed-dentition examination. | No significant conditions reported. | No known allergies reported. | None reported. | Willow Dental Cooperative · Willow Family EPO |
| DEMO-P014 | Yara Nasser | adult | 1967-07-10 | 59 | 2022-11-03 | Periodontal reevaluation for bleeding on brushing. | Seasonal allergies. | No known medication allergies reported. | Cetirizine as needed. | Linden Dental Benefits · Linden Select PPO |
| DEMO-P015 | Rosa Valdez | senior | 1948-02-17 | 78 | 2022-05-19 | Lower partial denture assessment and adjustment. | Osteoarthritis. | No known allergies reported. | Acetaminophen as needed, per report. | Self-pay |
| DEMO-P016 | Theo Martin | adult | 2001-02-22 | 25 | 2025-08-12 | Sensitivity assessment near exposed root surfaces. | No significant conditions reported. | No known allergies reported. | None reported. | Self-pay |
| DEMO-P017 | Leila Chen | teen | 2009-07-07 | 17 | 2024-01-22 | Fixed orthodontic appliance follow-up with a parent. | No significant conditions reported. | No known allergies reported. | None reported. | Willow Dental Cooperative · Willow Family EPO |
| DEMO-P018 | Camille Okafor | adult | 1989-12-13 | 37 | 2025-07-10 | Routine hygiene visit and monitoring of existing restorations. | No significant conditions reported. | No known allergies reported. | None reported. | Cedar Dental Benefits · Cedar Harbor PPO |
| DEMO-P019 | Samuel Mensah | senior | 1958-09-21 | 68 | 2023-01-26 | Review of prior root canal and crown; no current pain reported. | Hypertension. | No known allergies reported. | Amlodipine. | Linden Dental Benefits · Linden Select PPO |
| DEMO-P020 | Beatrice Laurent | senior | 1961-10-06 | 65 | 2022-09-16 | Examination after loss of a lower premolar; review of replacement options. | No significant conditions reported. | No known allergies reported. | None reported. | Willow Dental Cooperative · Willow Family EPO |

## Paired demo sources

Both example sources identify Maya Bennett, adult age 40, and use December 10, 2026. The encounter follows the fictional March 11, 2024 registration and falls within the insurance benefit period. The clinical record describes cold sensitivity and the clinician's observed composite on Universal tooth 14, the upper left first molar. No radiographs or diagnosis are claimed. The reported absence of daily medicines and known allergies agrees with the local scenario. [ADA Universal Tooth Designation System](https://www.ada.org/-/media/project/ada-organization/ada/ada-org/files/publications/cdt/universal_tooth_designation_system_valueset_2.pdf#page=2)

The Cedar Harbor PPO PDF uses a single unique fictional member ID, separate in-network and out-of-network columns, $1,500/$1,000 annual maximums and $50/$100 individual deductibles. The $1,120 remaining in-network benefit is within the annual maximum. Both orthodontic tiers show 0% in line with the document's orthodontic exclusion. The source footer identifies the document as fictional.

## Hosted record scope for approval

The preview was prepared locally. The owner subsequently approved it, and the [scoped initialization](../deployment/hosted-verification.md#exact-hosted-write-scope-for-approval) retains one restricted writer login per project, five staff Auth users and profiles only on staff, twenty permanent staff patients, ten staff mock source/chunk pairs and eight demo public mock pairs. The demo retains zero permanent Auth users, profiles or patients. Disabling paid inference on both projects was the first approved mutation. Transcripts, PDFs and derived workflow records are outside this initialization's hosted writes.

## Files changed for this preview

| Area | Files |
| --- | --- |
| Fixture data and patient seed wiring | `scripts/lib/patient-fixtures.ts`, `scripts/lib/demo-data.ts`, `data/demo/bennett-consultation.txt`, `data/demo/cedar-harbor-benefits.pdf` |
| PDF regeneration | `scripts/generate-demo-benefit-pdf.py` |
| Existing workflow | `pages/clinical-notes/new.vue` |
| Regression coverage | `tests/unit/demo-patient-fixtures.test.ts`, `tests/e2e/clinical.spec.ts`, `tests/e2e/insurance.spec.ts` |
| Documentation | `README.md`, `docs/milestones/07-fixture-preview.md`, `docs/milestones/07.md`, `docs/deployment/hosted-verification.md`, `docs/deployment/environment-matrix.md`, `docs/deployment/readiness.md` |

## Local verification

The full regression run used unique disposable Supabase instances and mock providers, with a second clean browser instance in place of the gate's normal database reset. It left the development database untouched. Fixture validation covered stable unique codes, real calendar dates, birthday boundaries, encounter and coverage ordering, the paired patient's documented history, evidence offsets, separate insurance tiers, and null fields. Regenerating the PDF reproduced identical bytes. The frozen clinical and insurance inputs, evaluation datasets, keys and historical reports match the accepted M6 source. All 16 M7 gates retain their prior status. Infrastructure spend and paid OpenAI usage for this preview were both $0.

| Check | Actual result |
| --- | --- |
| Unit tests | 137 passed, including three new fixture checks |
| Database | 172 pgTAP assertions passed, and generated public types matched |
| Local integration | 138 passed |
| Chromium | 25 passed on a clean rerun, including both new staff workflows and the existing public visitor flow. The first run passed 24 of 25 when the existing cross-tab dashboard refresh assertion timed out. Assertions and thresholds were unchanged on rerun. |
| Other automated checks | Lint, typecheck, seed and corpus repeat, clinical and insurance evaluations, knowledge evaluations, performance, dependency audits, Node and Vercel builds, and secret and artifact checks passed. |

The latest results across the local runs total 472 passing checks. See the [hosted execution report](../deployment/hosted-verification.md#execution-results) for the writer, Auth, JWT and corpus results. The separate demo database migration is complete. The protected deployment and visitor admission still await their respective approvals.
