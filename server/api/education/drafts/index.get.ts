import { pagination } from '../../../../shared/schemas/knowledge'
import { staffArticles } from '../../../services/education'
import { defineApiHandler } from '../../../utils/errors'

export default defineApiHandler(async event => await staffArticles(event, null, pagination.parse(getQuery(event)).offset))
