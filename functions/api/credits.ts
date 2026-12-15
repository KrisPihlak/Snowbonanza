import { handleCreditRequest, type CreditEmailEnv } from '../../worker/credits'
import type { WinsDatabase } from '../../worker/wins'

export const onRequest = (context: { request: Request; env: CreditEmailEnv & { DB?: WinsDatabase } }) =>
  handleCreditRequest(context.request, context.env.DB, context.env)
