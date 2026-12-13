import { z } from 'zod'
import { educationTopics } from '../knowledge/catalog'

export const topic = z.enum(educationTopics)
export const knowledgeQuery = z.object({ question: z.string().trim().min(3).max(500) }).strict()
export const fixedKnowledgeQuery = z.object({ topic }).strict()
export const pagination = z.object({ offset: z.coerce.number().int().min(0).max(500).default(0) }).strict()
export const publicEducationQuery = pagination.extend({
  q: z.string().trim().max(100).optional(),
  category: topic.optional(),
})
export const educationSlug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100)
export const educationRequest = z.object({ topic, idempotencyKey: z.uuid() }).strict()
const plain = (min: number, max: number) => z.string().trim().min(min).max(max)
export const evidenceRef = z.object({ chunkId: z.uuid(), quote: plain(12, 600) }).strict()
export const answerModel = z.object({
  status: z.enum(['answered', 'abstained']),
  claims: z.array(z.object({ text: plain(12, 600), evidence: z.array(evidenceRef).min(1).max(3) }).strict()).max(4),
  reason: z.enum(['insufficient_evidence']).nullable(),
}).strict()

export const articleContent = z.object({
  title: plain(4, 120),
  summary: plain(10, 400),
  sections: z.array(z.object({
    heading: plain(3, 100),
    paragraphs: z.array(plain(10, 1000)).min(1).max(5),
    citationRefs: z.array(evidenceRef).min(1).max(5),
  }).strict()).min(1).max(6),
}).strict()
export const expectedVersion = z.object({ expectedVersion: z.number().int().positive().max(2147483646) }).strict()
export const educationEdit = expectedVersion.extend({ content: articleContent })
export const educationReview = z.discriminatedUnion('decision', [
  expectedVersion.extend({ decision: z.literal('approve') }),
  expectedVersion.extend({ decision: z.literal('reject'), reason: plain(3, 500) }),
])
export type Topic = z.infer<typeof topic>
export type ArticleContent = z.infer<typeof articleContent>
export type AnswerModel = z.infer<typeof answerModel>

export interface KnowledgeChunk {
  chunk_id: string
  source_id: string
  source_key: string
  source_revision: number
  title: string
  section: string | null
  source_url: string | null
  publisher: string
  retrieved_at: string
  audience: string
  content: string
  similarity: number
}

export interface Citation {
  number: number
  chunkId: string
  sourceRevisionId: string
  revision: number
  title: string
  publisher: string
  section: string | null
  url: string | null
  accessedAt: string
  quote: string
}

export interface KnowledgeAnswer {
  status: 'answered' | 'abstained'
  claims: { text: string, citations: Citation[] }[]
}

export interface PublicArticleSummary {
  slug: string
  title: string
  category: Topic
  summary: string
  publishedAt: string
}
export interface PublicArticle {
  slug: string
  category: Topic
  version: number
  publishedAt: string
  reviewedAt: string
  content: ArticleContent
  citations: Omit<Citation, 'number'>[]
}
export interface EducationDraftRow {
  id: string
  title: string
  category: Topic
  status: 'draft' | 'pending_review' | 'approved' | 'rejected' | 'published'
  version: number
}
export interface EducationDraft extends Omit<EducationDraftRow, 'title'> {
  slug: string
  owner: string
  original: ArticleContent
  content: ArticleContent
  citations: Omit<Citation, 'number'>[]
  publishedVersion: number | null
  history: { version: number, action: string, reason: string | null, date: string }[]
}
