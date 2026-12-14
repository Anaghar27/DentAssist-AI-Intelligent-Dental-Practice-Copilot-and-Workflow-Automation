import { open, writeFile } from 'node:fs/promises'
import { parseArgs } from 'node:util'
import { educationTopics, knowledgeTopics } from '../shared/knowledge/catalog'
import { embedWithOpenAI } from '../server/providers/knowledge-ai'
import { readCorpus } from './lib/knowledge-corpus'

const manifest = '2698e9ad276066089e0ada984dcb0df29053917e654dc1f18ef3bd6f9343041c'
const embeddingCap = 16_384
const unsupported = 'How do I repair a bicycle chain?'

async function main() {
  const { values } = parseArgs({ options: {
    'approved-one-batch': { type: 'boolean' },
    'output': { type: 'string' },
  } })
  const corpus = await readCorpus()
  const chunks = corpus.texts.filter(source => source.active && source.audience === 'public')
    .flatMap(source => source.chunks.map(chunk => ({ ...chunk, key: source.source_key, digest: source.revisionDigest })))
  const queries = [...educationTopics.map(topic => ({ topic, content: knowledgeTopics[topic].question })),
    { topic: 'unsupported', content: unsupported }]
  const input = [...chunks, ...queries].map(item => item.content)
  const bound = input.reduce((sum, value) => sum + Buffer.byteLength(value), 0)
  if (corpus.digest !== manifest || chunks.length !== 8 || input.length !== 13 || bound > embeddingCap) {
    throw new Error('Public embedding inputs differ from the approved corpus or request size')
  }
  console.log(JSON.stringify({ manifest, chunks: chunks.length, questions: queries.length, inputUpperBound: bound, requests: 1 }))
  if (!values['approved-one-batch'] && !values.output) return
  const key = process.env.DENTASSIST_PUBLIC_EMBEDDING_KEY
  if (!values['approved-one-batch'] || !values.output || !key) throw new Error('Embedding approval, output and a dedicated embedding key are required')
  const destination = values.output
  // An exclusive marker preserves an uncertain attempt. Use a new path only with a new approval.
  const fd = await open(destination, 'wx', 0o600)
  await fd.close()
  const vectors = await embedWithOpenAI(key, input, 15_000)
  const escape = (text: string) => '\'' + text.replaceAll('\'', '\'\'') + '\''
  const tuples = chunks.map((chunk, i) =>
    '(' + [chunk.key, chunk.digest, chunk.checksum, JSON.stringify(vectors[i])].map(escape).join(',') + ')')
  const questionTuples = queries.map((query, i) =>
    '(' + [query.topic, JSON.stringify(vectors[chunks.length + i])].map(escape).join(',') + ')')
  const sql = `-- Apply via reviewed owner connection to dentassist-demo only. Model: text-embedding-3-small, dimensions: 1536.
begin;
lock table private.public_ai_control in exclusive mode;
do $verify$
begin
  if exists (select 1 from private.public_ai_control where enabled)
    or exists (select 1 from private.public_ai_corpus_vectors)
    or exists (select 1 from private.public_ai_query_vectors)
  then raise exception 'public corpus import requires closed, uninitialized live mode'; end if;
end;
$verify$;
insert into private.public_ai_corpus_vectors (chunk_id, embedding)
select c.id, v.embedding::extensions.vector
from (values ${tuples.join(',\n')}) v(key, digest, checksum, embedding)
join public.knowledge_sources s on s.logical_key=v.key and s.revision_digest=v.digest and s.source_revision=1
  and s.is_active and s.audience='public' and s.embedding_space='mock-token-hash-v1'
join public.knowledge_chunks c on c.source_id=s.id and c.checksum=v.checksum and c.embedding_model=s.embedding_space;
insert into private.public_ai_query_vectors (topic, embedding)
select topic, embedding::extensions.vector from (values ${questionTuples.join(',\n')}) q(topic, embedding);
do $verify$
begin
  if (select count(*) from private.public_ai_corpus_vectors) <> 8
    or (select count(*) from private.public_ai_query_vectors) <> 5
  then raise exception 'public corpus import is incomplete'; end if;
end;
$verify$;
commit;
`
  await writeFile(destination, sql)
}

main().catch(() => {
  console.error('Public vector preparation failed. Review the input manifest, approval and request status.')
  process.exitCode = 1
})
