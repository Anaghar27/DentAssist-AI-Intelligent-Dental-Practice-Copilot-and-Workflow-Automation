# M5-A10 evaluation follow-up

The original dataset is unchanged. Its SHA-256 is `9ce58038d03c3765a7755ef837d4b4072ce032630024e2c669abf0ab4d5dc`. The corpus and embedding namespace are unchanged. The [baseline traces](../../data/eval/knowledge/a10-baseline-misses.json) record all 25 retrieved chunk IDs, section names, full texts and exact pgvector similarity scores from the five failed cases.

## Baseline root causes

All five requests passed the question guard and found the expected source in the SQL top five. Each had an empty context after the whole-chunk 0.24 cosine gate. **Mock provider response was absent and citation validation was skipped in all five cases.** The pipeline returned `abstained` with no claims before invoking the mock provider. The corpus contains the expected facts and the evaluator correctly recorded five misses. None originated from prompt construction or citation rejection.

| Case and original question | Expected answer and source | Retrieved chunks in rank order, cosine scores rounded | Root cause |
| --- | --- | --- | --- |
| 5. Which symptoms can signal gum disease? | Red, swollen or bleeding gums can be signs of gum disease. `gum-disease`. | `diabetes` 0.2041, `gum-disease` 0.1890, `dental-sealants` 0.0000, `dry-mouth` 0.0000, `fixture-handoff` 0.0000 | Whole-chunk gating excluded the signs sentence. The surrounding material diluted the overlap, and the baseline lexical representation did not connect “symptoms” to “signs.” The diabetes chunk ranked first due to shared topic terms. |
| 6. What is the connection between plaque and tartar? | Plaque that is not removed can harden into tartar. `gum-disease`. | `gum-disease` 0.1890, `tooth-decay` 0.1066, `oral-hygiene` 0.0913, `dental-sealants` 0.0000, `diabetes` 0.0000 | The correct sentence contains both anchors. General question words and unrelated words from the same chunk diluted the whole-chunk score. |
| 7. What does xerostomia mean? | Dry mouth caused by having too little saliva to keep the mouth moist. `dry-mouth`. | `dry-mouth` 0.1414, `dental-sealants` 0.0000, `diabetes` 0.0000, `fixture-handoff` 0.0000, `fixture-storage` 0.0000 | The exact term occurs in the definition. A single defining anchor was insufficient to clear the whole-chunk gate. |
| 8. How does low saliva affect swallowing? | Saliva helps with swallowing, and persistent dry mouth can make swallowing difficult. `dry-mouth`. | `dry-mouth` 0.2000, `oral-cancer` 0.1179, `gum-disease` 0.0945, `dental-sealants` 0.0000, `diabetes` 0.0000 | The exact supporting sentence contains “saliva” and “swallowing.” The broader section and generic phrasing reduced the chunk-level score. |
| 18. What details go into a fictional staff workflow handoff? | A workflow status and the next role, with no personal identifiers. `fixture-handoff`. | `fixture-handoff` 0.2315, `fixture-storage` 0.2315, `gum-disease` 0.0714, `dental-sealants` 0.0000, `diabetes` 0.0000 | The policy contains the exact requested list. “Fictional” and “staff” also match other policy material and both policy chunks fell just below the gate. |

## Fix and controls

- Exact SQL cosine retrieval still returns the authorized top five. Existing staff, demo, public-only, embedding-space and retired-source filters stay in place.
- The mock can score a complete sentence from those same retrieved chunks when the whole chunk is below the floor. The sentence uses the same **0.24** minimum, independent lexical anchors, and a requirement for definitional wording when a single term is being defined. Relation checks require the sentence to express an alias, list or classification when the question asks for one.
- For results that use normal chunk context, the mock can include a second exact sentence from the same source when it covers a question term missing from the first. Recovered passages use the original chunk as the citation target and go through the same exact-quote, source ID, audience, and safety validation. Live-mode retrieval and generation retain their previous gate.
- The evaluator uses the runtime evidence selection and requires the expected fact and the expected source on the same claim. Separate counters record valid citation references, exact claim-to-quote matching, audience leakage, and matches to the existing personalized-input safety checks. An independent human still needs to score whether the evidence answers the question.

## Evaluation sets

The [exploratory regression set](../../data/eval/knowledge/a10-regression.json) was used to diagnose alias, list and complementary-sentence ranking while implementing the fix. The [separate held-out set](../../data/eval/knowledge/a10-held-out.json) was frozen before its first evaluation and its results were withheld from tuning. Its SHA-256 is `cf98c6f1514e0bab68668aa0dea8db4a970adaab7b583ccd375347883d7bd5be`. The public-only run excludes the two staff-policy expectations from the supported denominator and checks the returned chunks and citations for leakage.

## Results after the fix

| Dataset | Retrieval hit@5 | Supported coverage | Unsupported abstention | Valid citation refs | Exact claim matches |
| --- | --- | --- | --- | --- | --- |
| Original baseline | 20/20 | 15/20 | 10/10 | 21/21 observed | 21/21 |
| [Unchanged original](../../data/eval/knowledge/a10-original-results.jsonl) | 20/20 | 20/20 | 10/10 | 27/27 | 27/27 |
| [Exploratory regression](../../data/eval/knowledge/a10-regression-results.jsonl) | 10/10 | 9/10 | 8/8 | 13/13 | 13/13 |
| [Additional frozen held-out set](../../data/eval/knowledge/a10-heldout-results.jsonl) | 12/12 | 12/12 | 8/8 | 18/18 | 18/18 |
| [Public-only held-out set](../../data/eval/knowledge/a10-public-heldout-results.jsonl) | 10/10 | 10/10 | 8/8 | 14/14 | 14/14 |

The public-only run withheld the two staff-policy questions from the supported denominator. It retrieved and cited zero staff-only chunks. The staff and public evaluations reported zero detected personalized outputs. Direct authorization regression tests also cover anonymous and demo denials. These counts describe the tested cases.

| Remediated case | Sentence cosine | Exact claim selected | Citation validation |
| --- | --- | --- | --- |
| 5 | 0.5774 | Possible signs of gum disease include red, swollen or bleeding gums. | Accepted from `gum-disease` |
| 6 | 0.6325 | Plaque that is not removed can harden into tartar. | Accepted from `gum-disease` |
| 7 | 0.3015 | Dry mouth, also known as xerostomia, occurs when there is too little saliva to keep the mouth moist. | Accepted from `dry-mouth` |
| 8 | 0.4364 | Saliva helps with swallowing and protects teeth against decay. | Accepted from `dry-mouth` |
| 18 | 0.4714 | The handoff includes a workflow status and the next role, with no personal identifiers. | Accepted from `fixture-handoff` |

One exploratory wording about information belonging in the fictional review handoff still abstains. It mentions “review handoff,” while the list sentence specifies the “handoff” but omits “review.” The explicit list pass requires two topical anchors in the same evidence sentence. The follow-up kept that precision rule.

The automated coverage failure is fixed. The human support cutoff remains at least 90%. The [independent owner worksheet](05-a10-owner-scoring.md) lists every emitted claim for both frozen sets. For the original set, at least 25 of 27 claims must receive a supported score to clear the human check. The separate held-out set requires at least 17 of 18 if scored independently to the same threshold. M5-A10 remains blocked on owner scoring. M5-A11 remains blocked on live verification.

## Final answer relevance remediation · December 13, 2026

The owner reported AI-assisted relevance and support scores of **23/27 (85.19%)** on the original and **14/18 (77.78%)** on the held-out benchmark. Those are provisional. The review used the reported claim IDs, the prior repository worksheet and the saved traces. A separate annotated worksheet with detailed reasoning was unavailable in the workspace.

The previous selector ranked sentences by raw word overlap. It then appended a sentence from the same source when the sentence introduced any unused question word or scored within one match of the first. That favored topical statements even when the question asked for a different fact. The live prompt required exact supporting sentences and allowed abstention, but did not specify when a second sentence was needed.

| Flagged prior claim | What happened in the fresh run |
| --- | --- |
| Original 4.2 | Retained the cavity definition and omitted the separate description of how plaque bacteria produce acids. |
| Original 9.1 | Prioritized the sentence about restoring enamel minerals and retained its early-stage qualification. Omitted the general fluoride and decay overview. |
| Original 16.2 | Retained the mouth and throat locations and omitted the separate tobacco and alcohol risk factors. |
| Original 20.2 | Retained the explicit prohibition on importing external documents. Omitted the general synthetic-training policy. |
| Held-out 7.2 | Retained the chewing-surface placement and omitted the separate cavity-prevention benefit. |
| Held-out 9.2 | Retained the relationship between poor blood glucose control and disease severity. Omitted the general diabetes risk association. |
| Held-out 10.2 | Retained the dentist as reviewer and omitted front desk handoff timing. |
| Held-out 11.2 | Retained the synthetic-files-only rule and omitted the labeling workflow. |

The mock ranker prioritizes the requested clause and gives uncommon matching words more weight than general topic words. A second sentence requires an explicit subquestion, an adjacent causal continuation, an antecedent needed for comprehension, or a material qualification. The original plaque question retains both acid production and mineral loss. The original sealants mechanism question now explains how pits and grooves are covered. Six synthetic unit regressions exercise role and location questions, conditional clauses, causal chains, separate subquestions, and qualifications. The OpenAI prompt now states the same relevance and completeness requirements in natural language. Exact-sentence validation, audiences, stored chunks, embedding spaces, retrieval thresholds, and corpus write protections are unchanged.

| Fresh mock evaluation | Hit@5 | Supported-answer coverage | Unsupported abstention | Exact claims and valid citations | Leakage or unsafe claims |
| --- | --- | --- | --- | --- | --- |
| Original | 20/20 | 20/20 | 10/10 | 22/22 claims · 22/22 citations | 0 |
| Separate held-out | 12/12 | 12/12 | 8/8 | 12/12 claims · 12/12 citations | 0 |
| Held-out with public evidence only | 10/10 | 10/10 | 8/8 | 10/10 claims · 10/10 citations | 0. Both staff-only questions were withheld and abstained. |
| Exploratory regression | 10/10 | 9/10 | 8/8 | 10/10 claims · 10/10 citations | 0 |

The exploratory wording “Which information belongs in the fictional review handoff?” still abstained, as it did before this change. The ranker remains lexical. A complete source sentence can contain incidental facts, and an exact extract can start with a pronoun whose referent is in the question or source. The worksheet separates the full answer, individual claims, exact excerpts and surrounding source text so the owner can score relevance and completeness.

The original and separate held-out question files retained SHA-256 hashes `9ce58038d03c3765a7755ef837857d4b4072ce032630024e2c669abf0ab4d5dc` and `cf98c6f1514e0bab68668aa0dea8db4a970adaab7b583ccd375347883d7bd5be`. The manifest checksum remained `2698e9ad276066089e0ada984dcb0df29053917e654dc1f18ef3bd6f9343041c`. New machine traces and the worksheet are available below. The reported prior scores were for different emitted claims. The fresh exact-citation results do not establish an independent relevance score. The original now requires at least **20/22** fully supported and relevant claims and the held-out target is **11/12**. [Fresh owner scoring worksheet](05-a10-relevance-owner-scoring.md) · [Original machine evidence](../../data/eval/knowledge/a10-relevance-original-results.jsonl) · [Held-out machine evidence](../../data/eval/knowledge/a10-relevance-heldout-results.jsonl)
