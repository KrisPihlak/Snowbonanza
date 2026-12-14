import { handleWins, type WinsDatabase } from '../../worker/wins'

interface Env {
  DB?: WinsDatabase
}

export const onRequest = (context: { request: Request; env: Env }) =>
  handleWins(context.request, context.env.DB)
