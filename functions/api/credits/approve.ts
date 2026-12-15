import { handleCreditApproval } from '../../../worker/credits'
import type { WinsDatabase } from '../../../worker/wins'

export const onRequest = (context: { request: Request; env: { DB?: WinsDatabase } }) =>
  handleCreditApproval(context.request, context.env.DB)
