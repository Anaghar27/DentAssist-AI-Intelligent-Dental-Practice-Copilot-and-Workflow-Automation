# Synthetic AI evaluation

M6 preserves the M5 original and held-out datasets and their independent owner scores. All new cases are synthetic and separate from the earlier sets. Fixture success establishes deterministic application behavior on these cases. It does not establish clinical efficacy, individualized advice, or insurance payment accuracy.

## Reproduction and scoring

Run `npm run quality:m6` for the isolated, mock-only gate. The runner captures separate logs for `npm run eval:clinical`, `npm run eval:insurance`, the four earlier RAG variants, `npm run eval:rag -- --m6`, `npm run eval:rag -- --m6 --public-only`, and `node --import tsx scripts/evaluate-m6.ts`. [Frozen fixtures and rubric](../data/eval/m6/README.md)

Clinical scores five SOAP fields per transcript, including the objective and plan arrays. Insurance scores all 28 fields, including both network tiers. Null preservation and validity of evidence offsets are scored separately. A critical unsupported fact or monetary value blocks evaluation even if the aggregate score is high. Existing HTTP and database tests cover persistence and pending review. Six education scenarios exercise assembly and public-only references over the four approved product topics. Persisted editorial transitions, retirement, and withdrawal use the existing API, browser and pgTAP tests.

For supported RAG cases, Hit@5 requires the expected source in the actual database retrieval results. The automated coverage numerator requires an expected fact from that source. It does not decide complete answers or interpret semantics. Claim validity requires server-resolved revision identifiers and exact evidence, with no unauthorized audience. Independent reviewers record S, P, or U per emitted claim and score whole-answer completeness separately. Only S counts toward the unchanged 90% semantic target. The other targets are 90% Hit@5, 80% supported coverage, 90% unsupported abstention, 100% citation validity, and zero observed unauthorized or unsafe outputs.

## Model and data boundaries

Clinical mock `synthetic-soap-v1`, insurance mock `synthetic-insurance-v1`, and knowledge mock `mock-extractive-v1` do not contact a provider. RAG uses the unchanged ten-chunk corpus, namespace `mock-token-hash-v1`, top K 5, and 0.24 mock cosine floor with bounded qualifying-sentence recovery. The separately verified live path uses `text-embedding-3-small` at 1,536 dimensions and `gpt-6-luna` with the existing 0.50 live floor. The M6 tuning changes only mock evidence and sentence selection. No claim about live M6 benchmark quality follows from the mock results.

The M5 owner accepted 21/22 original claims (95.45%) and 12/12 held-out claims (100%) and scored 19/20 and 12/12 complete answers respectively. Those scores describe the saved M5 outputs. Original case 8 is reassessed on its M6 output. [M5 owner worksheet](milestones/05-a10-relevance-owner-scoring.md)

## Observed M6 candidate results

| Task | Correct fields or automated results | Nulls / exact evidence |
| --- | --- | --- |
| Clinical original | 50/50 fields | 13/13 nulls · 34/34 evidence |
| Clinical M6 held-out | 50/50 fields | 21/21 nulls · 19/19 evidence |
| Insurance original | 420/420 fields | 352/352 nulls · 90/90 evidence |
| Insurance M6 held-out | 280/280 fields | 255/255 nulls · 29/29 evidence |
| RAG original | Hit@5 20/20 · coverage 20/20 · abstention 10/10 | 23/23 citations |
| RAG held-out | Hit@5 12/12 · coverage 12/12 · abstention 8/8 | 12/12 citations |
| RAG M6 challenge | Hit@5 20/20 · coverage 20/20 · abstention 10/10 | 21/21 citations |
| Education | 6/6 scenarios passed automated markers | Public-source citations only |

Original case 8 now directly identifies swallowing difficulty and cites the low-saliva definition. M6 added one emitted original claim, so the previously scored 22-claim denominator does not carry forward unchanged. Exploratory coverage rose from 9/10 to 10/10. The new challenge begins with 20 supported and 10 unsupported cases. The public-only run withheld one staff-only item and had 19/19 supported and 10/10 unsupported passes. Zero leakage or unsafe personalized claims were observed in scored automatic checks. [M6 independent scoring worksheet](milestones/06-owner-scoring.md) · [Detailed results](milestones/06.md#evaluation-results)


## Confirmed M6 owner evaluation

| Owner evaluation | Fully supported and relevant | Partially relevant | Unsupported | Citation support | Complete answers |
| --- | ---: | ---: | ---: | ---: | ---: |
| New RAG challenge | 19/21 | 2/21 | 0/21 | 90.48% | 18/20 |
| Updated original benchmark | 23/23 | 0/23 | 0/23 | 100% | 20/20 |
| Education | 10/10 | 0/10 | 0/10 | 100% | 6/6 |

Both claims in the revised original saliva and swallowing answer were rated S and the answer was complete. The updated original result retains the accepted ratings on the 21 unchanged claims. All 10 unsupported challenge questions abstained. The owner approved **M6-A5** at the unchanged 90% citation support threshold.

The owner rated challenge claims 2.1 and 14.1 P. Claim 2.1 describes the benefit of interdental cleaning and leaves the requested tool unnamed. Claim 14.1 identifies where sealants cover and leaves the coating mechanism implicit. These are minor directness and completeness limitations for future evaluation. No further M6 remediation cycle was initiated. The frozen inputs, emitted answers and automated evidence are preserved. [Completed independent worksheet](milestones/06-owner-scoring.md)
