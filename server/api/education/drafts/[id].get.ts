import { z } from 'zod'
import { staffArticles } from '../../../services/education'
import { defineApiHandler } from '../../../utils/errors'

export default defineApiHandler(async event => await staffArticles(event, z.uuid().parse(getRouterParam(event, 'id')), 0))
