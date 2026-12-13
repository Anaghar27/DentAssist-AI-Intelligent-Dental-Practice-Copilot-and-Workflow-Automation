import { educationSlug } from '../../../shared/schemas/knowledge'
import { publicArticles } from '../../services/education'
import { defineApiHandler } from '../../utils/errors'

export default defineApiHandler(async event => await publicArticles(event, educationSlug.parse(getRouterParam(event, 'slug')), { offset: 0 }))
