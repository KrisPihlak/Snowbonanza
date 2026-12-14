import { describe, expect, it } from 'vitest'
import { handleWins, type WinsDatabase } from '../../worker/wins'

function memoryDb(): WinsDatabase & { rows: { name: string; win: number; bet: number }[] } {
  const rows: { name: string; win: number; bet: number }[] = []
  return {
    rows,
    prepare(query: string) {
      const statement = {
        bind(...values: unknown[]) {
          return {
            ...statement,
            async run() {
              if (query.startsWith('INSERT')) {
                rows.push({
                  name: String(values[0]),
                  win: Number(values[1]),
                  bet: Number(values[2]),
                })
              }
              if (query.startsWith('UPDATE')) {
                for (const row of rows) {
                  if (row.name === String(values[1]) && row.bet === Number(values[2])) row.win = Number(values[0])
                }
              }
            },
            async all<T>() {
              if (query.startsWith('SELECT MAX(win)')) {
                const found = rows.filter(
                  (row) => row.name === String(values[0]) && row.bet === Number(values[1]),
                )
                const best = found.reduce((max, row) => Math.max(max, row.win), 0)
                return { results: [{ win: found.length === 0 ? null : best }] as T[] }
              }
              const matching = query.includes('WHERE bet = ?')
                ? rows.filter((row) => row.bet === Number(values[0]))
                : rows
              const grouped = new Map<string, { name: string; win: number; bet: number }>()
              for (const row of matching) {
                const key = query.includes('GROUP BY name, bet') ? `${row.name}\0${row.bet}` : row.name
                const current = grouped.get(key)
                if (!current || row.win > current.win) grouped.set(key, { ...row })
              }
              const results = [...grouped.values()].sort((a, b) => b.win - a.win || b.bet - a.bet).slice(0, 10)
              return { results: results as T[] }
            },
          }
        },
        async all<T>() {
          return statement.bind().all<T>()
        },
        async run() {
          return undefined
        },
      }
      return statement
    },
  }
}

describe('shared wins', () => {
  it('stores a win and returns the top ten with the bet', async () => {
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
