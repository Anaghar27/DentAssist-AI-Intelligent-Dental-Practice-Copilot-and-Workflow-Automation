import { articleContent, educationRequest, fixedKnowledgeQuery } from '../../../../shared/schemas/knowledge'
import { knowledgeTopics } from '../../../../shared/knowledge/catalog'
import { saveEducationDraft } from '../../../services/clinical-writer'
import { answerQuestion, demoQuestion, knowledgeDatabaseError, makeArticle } from '../../../services/knowledge'
import { requireStaff } from '../../../utils/auth'
import { defineApiHandler } from '../../../utils/errors'
import { readKnowledgeBody } from '../../../utils/knowledge-body'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  const body: unknown = await readKnowledgeBody(event, 4096)
  if (staff.profile.demo) {
    const { topic } = fixedKnowledgeQuery.parse(body)
    const answer = await demoQuestion(event, staff, topic, true)
    return { simulation: answer.provider === 'mock', provider: answer.provider, content: makeArticle(topic, answer), citations: answer.claims.flatMap(claim => claim.citations) }
  }
  const { topic, idempotencyKey } = educationRequest.parse(body)
  const existing = await staff.client.rpc('education_request_replay', { request_key: idempotencyKey, topic })
  if (existing.error) knowledgeDatabaseError(existing.error.code)
  if (existing.data) return { id: existing.data }
  const answer = await answerQuestion(event, staff, knowledgeTopics[topic].question, topic)
  const content = articleContent.parse(makeArticle(topic, answer))
  return { id: await saveEducationDraft(event, staff.profile.id, idempotencyKey, topic, content) }
})
