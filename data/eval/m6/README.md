# M6 frozen synthetic evaluations

Freeze recorded before the first M6 evaluation. SHA256SUMS pins the four datasets. The clinical set scores five SOAP fields per case, with arrays scored as whole fields. Null preservation scores explicit nulls separately. Insurance scores all 28 schema fields per case, using null for omitted keys. Financial, tier and evidence errors must be reviewed individually even when aggregate accuracy passes. Text-based insurance cases are rendered into searchable one-page PDFs by the scorer. The original seven invalid PDF cases still run separately.

The RAG challenge has 20 supported and 10 unsupported questions. The source key and expected phrase supply an automated coverage check. They are withheld from generation. The education file has six scenarios over the four existing approved topics. The six prompts exercise public-only retrieval and draft assembly. Existing editorial tests separately exercise persisted state, approval, publication, withdrawal and source retirement. No new product topics are enabled.

Score each emitted claim S for fully supported and relevant, P for partial support or relevance, or U for unsupported. Count only S toward 90%. Independently mark whole-answer completeness and record missing scope, qualifications, unsafe advice or access concerns. The author of the implementation cannot substitute for independent owner scoring.

Gold-data erratum before final verification: the initial insurance key recorded the explicitly stated $125 out-of-network maximum as 125 cents. The parser and source both confirmed 12,500 cents. Only that expected value and its recorded checksum changed. The baseline insurance files and the evaluation document text were preserved.
