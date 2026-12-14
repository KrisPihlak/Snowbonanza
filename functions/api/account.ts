import { handleAccount } from '../../worker/account'
import type { WinsDatabase } from '../../worker/wins'

interface Env {
  DB?: WinsDatabase
}

export const onRequest = (context: { request: Request; env: Env }) =>
  handleAccount(context.request, context.env.DB)
