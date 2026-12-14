import type { H3Event } from 'h3'
import { z } from 'zod'
import type { Json } from '../../shared/types/database'
import type { EducationDraft, EducationDraftRow, PublicArticle, PublicArticleSummary } from '../../shared/schemas/knowledge'
import { articleContent, educationEdit, educationReview, expectedVersion } from '../../shared/schemas/knowledge'
import { requireStaff, scopedDataClient } from '../utils/auth'
import { defineApiHandler, forbidden, notFound } from '../utils/errors'
import { readKnowledgeBody } from '../utils/knowledge-body'
import { readPublicDemoLibrary } from './clinical-writer'
import { knowledgeDatabaseError } from './knowledge'

export async function publicArticles(event: H3Event, slug: string | null, query: { q?: string, category?: string, offset: number }) {
  if (useRuntimeConfig(event).public.demoEnabled) {
    const result = slug === null && query.offset > 0 ? [] : await readPublicDemoLibrary(event, slug, query.q || null, query.category ?? null)
    if (slug && !result) throw notFound()
    return result as PublicArticle | PublicArticleSummary[]
  }
  const client = await scopedDataClient(event)
  const { data, error } = await client.rpc('education_public', {
    article_slug: slug as string, search_text: (query.q || null) as string,
    article_category: (query.category ?? null) as string, page_offset: query.offset,
  })
  if (error) knowledgeDatabaseError(error.code)
  if (slug && !data) throw notFound()
  return data as unknown as PublicArticle | PublicArticleSummary[]
}

export type ArticleAction = 'edit' | 'submit' | 'approve' | 'reject' | 'revise' | 'publish' | 'unpublish'
export function educationAction(route: ArticleAction | 'review') {
  return defineApiHandler(async (event) => {
    const staff = await requireStaff(event)
    if (staff.profile.demo || (route === 'review' && staff.profile.role !== 'dentist')
      || ((route === 'publish' || route === 'unpublish') && staff.profile.role !== 'practice_admin')) throw forbidden()
    const id = z.uuid().parse(getRouterParam(event, 'id'))
    const body = await readKnowledgeBody(event, route === 'edit' ? 40000 : 4096)
    const decision = route === 'review' ? educationReview.parse(body) : null
    const parsed = decision ?? (route === 'edit' ? educationEdit : expectedVersion).parse(body)
    const operation = decision?.decision ?? route
    const { data, error } = await staff.client.rpc('mutate_education', {
      target_id: id, operation, expected_version: parsed.expectedVersion,
      payload: 'content' in parsed ? articleContent.parse(parsed.content) : null as unknown as Json,
      reason: ('reason' in parsed ? parsed.reason : null) as string,
    })
    if (error) knowledgeDatabaseError(error.code)
    return { version: data }
  })
}

export async function staffArticles(event: H3Event, id: string | null, offset: number) {
  const staff = await requireStaff(event)
  if (staff.profile.demo) throw forbidden()
  const { data, error } = await staff.client.rpc('education_drafts', { article_id: id as string, page_offset: offset })
  if (error) knowledgeDatabaseError(error.code)
  if (id && !data) throw notFound()
  return data as unknown as EducationDraft | EducationDraftRow[]
}
