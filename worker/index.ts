import { handleAccount } from './account'
import { handleWins, type WinsDatabase } from './wins'
import { handleCreditApproval, handleCreditRequest } from './credits'
import { handleContact, type ContactEnv } from './contact'

interface Assets {
  fetch(request: Request): Promise<Response>
}

interface Env extends ContactEnv {
  DB?: WinsDatabase
  ASSETS: Assets
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/contact') return handleContact(request, env.DB, env)
    if (url.pathname === '/api/wins') return handleWins(request, env.DB)
    if (url.pathname === '/api/account') return handleAccount(request, env.DB)
    if (url.pathname === '/api/credits') return handleCreditRequest(request, env.DB, env)
    if (url.pathname === '/api/credits/approve') return handleCreditApproval(request, env.DB)
    return env.ASSETS.fetch(request)
  },
}
