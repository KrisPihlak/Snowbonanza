import { topWinLimit } from '../src/game/player'
import { betLevels } from '../src/game/session'
import { normalizeWin } from '../src/game/sharedWins'

export interface Prepared {
  bind(...values: unknown[]): Prepared
  all<T>(): Promise<{ results?: T[] }>
  run(): Promise<unknown>
}

export interface WinsDatabase {
  prepare(query: string): Prepared
  batch?(statements: Prepared[]): Promise<unknown>
}

let tableReady: Promise<void> | undefined

function ensureTable(db: WinsDatabase) {
  tableReady ??= db
    .prepare(
      `CREATE TABLE IF NOT EXISTS wins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        win INTEGER NOT NULL,
        bet INTEGER NOT NULL
      )`,
    )
    .run()
    .then(() => undefined)
    .catch((error: unknown) => {
      tableReady = undefined
      throw error
    })
  return tableReady
}

function listedBet(url: URL): number | null | undefined {
  const raw = url.searchParams.get('bet')
  if (raw === null) return null
  const bet = Number(raw)
  if (!betLevels.includes(bet as (typeof betLevels)[number])) return undefined
  return bet
}

async function topTen(db: WinsDatabase, bet: number | null) {
  const query =
    bet === null
      ? `SELECT name, MAX(win) AS win, bet FROM wins GROUP BY name, bet ORDER BY win DESC, bet DESC LIMIT ${topWinLimit}`
      : `SELECT name, MAX(win) AS win, bet FROM wins WHERE bet = ? GROUP BY name ORDER BY win DESC LIMIT ${topWinLimit}`
  const statement = db.prepare(query)
  const { results } = await (bet === null ? statement : statement.bind(bet)).all<{
    name: string
    win: number
    bet: number
  }>()
  return results ?? []
}

async function keepBest(db: WinsDatabase, entry: { name: string; win: number; bet: number }) {
  const { results } = await db
    .prepare('SELECT MAX(win) AS win FROM wins WHERE name = ? AND bet = ?')
    .bind(entry.name, entry.bet)
    .all<{ win: number | null }>()
  const current = results?.[0]?.win
  if (current == null) {
    await db
      .prepare('INSERT INTO wins (name, win, bet) VALUES (?, ?, ?)')
      .bind(entry.name, entry.win, entry.bet)
      .run()
    return
  }
  if (entry.win <= current) return
  await db
    .prepare('UPDATE wins SET win = ? WHERE name = ? AND bet = ?')
    .bind(entry.win, entry.name, entry.bet)
    .run()
}

async function playerLeaderboard(db: WinsDatabase) {
  const { results } = await db
    .prepare(
      `SELECT name, win, bet FROM (
        SELECT name, win, bet,
          ROW_NUMBER() OVER (
            PARTITION BY name COLLATE NOCASE ORDER BY win DESC, bet DESC, id ASC
          ) AS position
        FROM wins
      ) WHERE position = 1
      ORDER BY win DESC, bet DESC, name COLLATE NOCASE ASC`,
    )
    .all<{ name: string; win: number; bet: number }>()
  return results ?? []
}

export async function handleWins(request: Request, db: WinsDatabase | undefined): Promise<Response> {
  if (!db) return Response.json({ error: 'database unavailable' }, { status: 503 })

  try {
    await ensureTable(db)
  } catch {
    return Response.json({ error: 'database unavailable' }, { status: 503 })
  }

  if (request.method === 'GET') {
    const url = new URL(request.url)
    if (url.searchParams.get('view') === 'players') return Response.json(await playerLeaderboard(db))
    const bet = listedBet(url)
    if (bet === undefined) return Response.json({ error: 'invalid bet' }, { status: 400 })
    return Response.json(await topTen(db, bet))
  }

  if (request.method === 'POST') {
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return Response.json({ error: 'invalid win' }, { status: 400 })
    }
    const entry = normalizeWin(body)
    if (!entry) return Response.json({ error: 'invalid win' }, { status: 400 })
    await keepBest(db, entry)
    return Response.json(await topTen(db, null))
  }

  return new Response(null, { status: 405 })
}
