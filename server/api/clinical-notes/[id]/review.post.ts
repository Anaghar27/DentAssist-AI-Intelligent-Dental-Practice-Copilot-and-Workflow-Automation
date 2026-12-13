import { mutateReview } from '../../../services/reviews'

export default defineApiHandler(event => mutateReview(event, 'clinical', true))
