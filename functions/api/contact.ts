import { handleContact, type ContactEnv } from '../../worker/contact'
import type { WinsDatabase } from '../../worker/wins'

export const onRequest = (context: { request: Request; env: ContactEnv & { DB?: WinsDatabase } }) =>
  handleContact(context.request, context.env.DB, context.env)
