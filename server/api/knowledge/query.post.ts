import { fixedKnowledgeQuery, knowledgeQuery } from '../../../shared/schemas/knowledge'
import { answerQuestion, demoQuestion } from '../../services/knowledge'
import { requireStaff } from '../../utils/auth'
import { defineApiHandler } from '../../utils/errors'
import { readKnowledgeBody } from '../../utils/knowledge-body'

export default defineApiHandler(async (event) => {
  const staff = await requireStaff(event)
  const body = await readKnowledgeBody(event, 4096)
  if (staff.profile.demo) return await demoQuestion(event, staff, fixedKnowledgeQuery.parse(body).topic)
  return await answerQuestion(event, staff, knowledgeQuery.parse(body).question)
})
