import { afterEach, describe, expect, it } from 'vitest'
import { DatabaseSync } from 'node:sqlite'
import { handleWins, type WinsDatabase } from '../../worker/wins'
import { sqliteDb } from './helpers/database'
import { betLevels } from '../game/session'

const databases: DatabaseSync[] = []

function memoryDb() {
  const { db, sqlite } = sqliteDb()
  sqlite.exec('CREATE TABLE wins (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, win INTEGER, bet INTEGER)')
  databases.push(sqlite)
  return {
    ...db,
    sqlite,
    get rows() {
      return sqlite.prepare('SELECT name, win, bet FROM wins').all()
    },
  }
}

describe('shared wins', () => {
  afterEach(() => databases.splice(0).forEach(db => db.close()))

  it('selects one winner per bet from existing records and ranks by multiplier, not euros', async () => {
    const db = memoryDb()
    const insert = db.sqlite.prepare('INSERT INTO wins (name, win, bet) VALUES (?, ?, ?)')
    insert.run('Small bet', 100_000, 20)
    insert.run('Small bet', 90_000, 20)
    insert.run('Later tie', 100_000, 20)
    insert.run('Big bet', 200_000, 500)
    insert.run('Same multiplier', 20_000, 50)

    const response = await handleWins(new Request('https://snowbonanza.test/api/wins'), db)
    expect(await response.json()).toEqual([
      { name: 'Small bet', win: 100_000, bet: 20 },
      { name: 'Big bet', win: 200_000, bet: 500 },
      { name: 'Same multiplier', win: 20_000, bet: 50 },
    ])
    const filtered = await handleWins(new Request('https://snowbonanza.test/api/wins?bet=20'), db)
    expect(await filtered.json()).toEqual([{ name: 'Small bet', win: 100_000, bet: 20 }])

    // Every player's result is retained for the separate monetary leaderboard.
    const players = await handleWins(new Request('https://snowbonanza.test/api/wins?view=players'), db)
    expect(await players.json()).toEqual([
      { name: 'Big bet', win: 200_000, bet: 500 },
      { name: 'Later tie', win: 100_000, bet: 20 },
      { name: 'Small bet', win: 100_000, bet: 20 },
      { name: 'Same multiplier', win: 20_000, bet: 50 },
    ])
  })

  it('compares fractional multipliers without integer division', async () => {
    const db = memoryDb()
    db.sqlite.prepare('INSERT INTO wins (name, win, bet) VALUES (?, ?, ?)').run('Higher ratio', 31, 20)
    db.sqlite.prepare('INSERT INTO wins (name, win, bet) VALUES (?, ?, ?)').run('Higher payout', 77, 50)
    const response = await handleWins(new Request('https://snowbonanza.test/api/wins'), db)
    expect(await response.json()).toEqual([
      { name: 'Higher ratio', win: 31, bet: 20 },
      { name: 'Higher payout', win: 77, bet: 50 },
    ])
  })

  it('keeps every bet represented when thirty players have records at each bet', async () => {
    const db = memoryDb()
    const insert = db.sqlite.prepare('INSERT INTO wins (name, win, bet) VALUES (?, ?, ?)')
    betLevels.forEach((bet, betIndex) => {
      for (let player = 0; player < 30; player++) insert.run(`Player ${player}`, bet * (player + 1 + betIndex), bet)
    })
    const response = await handleWins(new Request('https://snowbonanza.test/api/wins'), db)
    const rows = await response.json() as { name: string; win: number; bet: number }[]
    expect(rows).toEqual(betLevels.map((bet, index) => ({ name: 'Player 29', win: bet * (30 + index), bet })).toReversed())
  })

  it('lists every player once with the bet from their biggest win', async () => {
    const sqlite = new DatabaseSync(':memory:')
    try {
      sqlite.exec('CREATE TABLE wins (id INTEGER PRIMARY KEY, name TEXT, win INTEGER, bet INTEGER)')
      const insert = sqlite.prepare('INSERT INTO wins (name, win, bet) VALUES (?, ?, ?)')
      insert.run('Ada', 900, 20)
      insert.run('Ada', 100, 160)
      insert.run('ada', 900, 40)
      insert.run('Bo', 900, 10)
      for (let index = 0; index < 12; index++) insert.run(`Player ${index}`, 80 - index, 10)
      const db: WinsDatabase = {
        prepare(query) {
          return {
            bind() {
              throw new Error('No bindings expected')
            },
            async run() {
              sqlite.exec(query)
            },
            async all<T>() {
              return { results: sqlite.prepare(query).all() as T[] }
            },
          }
        },
      }
      const response = await handleWins(new Request('https://snowbonanza.test/api/wins?view=players'), db)
      expect(response.status).toBe(200)
      const rows = (await response.json()) as { name: string; win: number; bet: number }[]
      expect(rows).toHaveLength(14)
      expect(rows.slice(0, 2)).toEqual([
        { name: 'ada', win: 900, bet: 40 },
        { name: 'Bo', win: 900, bet: 10 },
      ])
      expect(rows.at(-1)).toEqual({ name: 'Player 11', win: 69, bet: 10 })
    } finally {
      sqlite.close()
    }
  })

  it('stores personal bests and returns the best win per bet after a submission', async () => {
    const db = memoryDb()
    const posted = await handleWins(
      new Request('https://snowbonanza.test/api/wins', {
        method: 'POST',
        body: JSON.stringify({ name: 'Kris', win: 480, bet: 20 }),
      }),
      db,
    )
    expect(posted.status).toBe(200)
    expect(await posted.json()).toEqual([{ name: 'Kris', win: 480, bet: 20 }])

    await handleWins(
      new Request('https://snowbonanza.test/api/wins', {
        method: 'POST',
        body: JSON.stringify({ name: 'Ada', win: 90, bet: 10 }),
      }),
      db,
    )
    const listed = await handleWins(new Request('https://snowbonanza.test/api/wins'), db)
    expect(await listed.json()).toEqual([
      { name: 'Kris', win: 480, bet: 20 },
      { name: 'Ada', win: 90, bet: 10 },
    ])

    const filtered = await handleWins(new Request('https://snowbonanza.test/api/wins?bet=20'), db)
    expect(filtered.status).toBe(200)
    expect(await filtered.json()).toEqual([{ name: 'Kris', win: 480, bet: 20 }])

    const rejected = await handleWins(new Request('https://snowbonanza.test/api/wins?bet=15'), db)
    expect(rejected.status).toBe(400)

    await handleWins(
      new Request('https://snowbonanza.test/api/wins', {
        method: 'POST',
        body: JSON.stringify({ name: 'Kris', win: 100, bet: 20 }),
      }),
      db,
    )
    await handleWins(
      new Request('https://snowbonanza.test/api/wins', {
        method: 'POST',
        body: JSON.stringify({ name: 'Kris', win: 900, bet: 20 }),
      }),
      db,
    )
    const best = await handleWins(new Request('https://snowbonanza.test/api/wins?bet=20'), db)
    expect(await best.json()).toEqual([{ name: 'Kris', win: 900, bet: 20 }])

    const rival = await handleWins(new Request('https://snowbonanza.test/api/wins', {
      method: 'POST', body: JSON.stringify({ name: 'Bo', win: 1_000, bet: 20 }),
    }), db)
    expect(await rival.json()).toEqual([
      { name: 'Bo', win: 1_000, bet: 20 },
      { name: 'Ada', win: 90, bet: 10 },
    ])
    expect(db.rows).toContainEqual({ name: 'Kris', win: 900, bet: 20 })
  })

  it('rejects a blank name and stays quiet when the database is missing', async () => {
    const db = memoryDb()
    const rejected = await handleWins(
      new Request('https://snowbonanza.test/api/wins', {
        method: 'POST',
        body: JSON.stringify({ name: '   ', win: 10, bet: 10 }),
      }),
      db,
    )
    expect(rejected.status).toBe(400)
    expect(db.rows).toHaveLength(0)

    const missing = await handleWins(new Request('https://snowbonanza.test/api/wins'), undefined)
    expect(missing.status).toBe(503)
  })
})
