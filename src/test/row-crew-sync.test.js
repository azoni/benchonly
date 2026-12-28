// @vitest-environment node
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// The database and the accounts, in memory. create() refuses an id that is taken, as Firestore does.
const db = vi.hoisted(() => ({ workouts: new Map(), accounts: [] }))
vi.mock('../../netlify/functions/utils/auth.js', () => {
  const firestore = () => ({
    collection: (name) => ({
      doc: (id) => ({
        create: async (data) => {
          const key = `${name}/${id}`
          if (db.workouts.has(key)) throw Object.assign(new Error('6 ALREADY_EXISTS'), { code: 6 })
          db.workouts.set(key, data)
        },
      }),
    }),
  })
  firestore.FieldValue = { serverTimestamp: () => 'now' }
  const getUserByEmail = async (email) => {
    const account = db.accounts.find((one) => one.email === email)
    if (!account) throw Object.assign(new Error('no such account'), { code: 'auth/user-not-found' })
    return account
  }
  return { admin: { auth: () => ({ getUserByEmail }), firestore } }
})

const FUNCTION = fileURLToPath(new URL('../../netlify/functions/log-external-cardio.js', import.meta.url))
const { handler } = await import('../../netlify/functions/log-external-cardio.js')

const KEY = 'a-key-for-this-test'
const ROW = { rowId: '1766900000000_member1', email: 'rower@example.com', meters: 5000, time: 1215, calories: 310, date: '2026-12-28T17:00:00.000Z' }
const send = async (body, httpMethod = 'POST') => {
  const answer = await handler({ httpMethod, headers: {}, body: typeof body === 'string' ? body : JSON.stringify(body) })
  return { status: answer.statusCode, headers: answer.headers || {}, ...(answer.body ? JSON.parse(answer.body) : {}) }
}

describe('rows from Row Crew', () => {
  beforeEach(() => {
    db.workouts.clear()
    db.accounts = [{ uid: 'bench1', email: 'rower@example.com', emailVerified: true }]
    vi.stubEnv('CROSS_APP_SYNC_SECRET', KEY)
    vi.spyOn(console, 'error').mockImplementation(() => {})
  })
  afterEach(() => { vi.unstubAllEnvs(); vi.restoreAllMocks() })

  it('adds a row to the account with the same address, once', async () => {
    expect(await send({ ...ROW, secret: KEY })).toMatchObject({ status: 200, ok: true, synced: true })
    expect([...db.workouts]).toEqual([['workouts/rowcrew_1766900000000_member1', {
      userId: 'bench1',
      workoutType: 'cardio',
      name: 'Rowing Machine',
      activityType: 'rowing_machine',
      duration: 20,
      distance: 5000,
      estimatedCalories: 310,
      notes: 'Synced from Row Crew — 5,000m in 20:15',
      date: new Date('2026-12-28T17:00:00.000Z'),
      status: 'completed',
      completedAt: 'now',
      createdAt: 'now',
      updatedAt: 'now',
      syncSource: 'rowcrew',
    }]])

    expect(await send({ ...ROW, meters: 9000, secret: KEY })).toMatchObject({ status: 200, ok: true, synced: false })
    expect(db.workouts.size).toBe(1)
    expect([...db.workouts.values()][0].distance).toBe(5000)
  })

  it('estimates the minutes and calories a row came without', async () => {
    await send({ rowId: 'r1', email: ROW.email, meters: 2000, time: null, calories: null, secret: KEY })
    expect(db.workouts.get('workouts/rowcrew_r1')).toMatchObject({ duration: 20, estimatedCalories: 154, notes: 'Synced from Row Crew — 2,000m' })
  })

  it('refuses every other key, and every key while the setting is missing', async () => {
    for (const secret of [undefined, null, '', 'wrong', `${KEY} `, 7, { a: 1 }, [KEY]]) {
      expect((await send({ ...ROW, secret })).status, JSON.stringify(secret)).toBe(403)
    }
    for (const setting of ['', undefined]) {
      vi.stubEnv('CROSS_APP_SYNC_SECRET', setting)
      for (const secret of [undefined, '', 'undefined', KEY]) expect((await send({ ...ROW, secret })).status).toBe(403)
    }
    expect(db.workouts.size).toBe(0)
    expect(readFileSync(FUNCTION, 'utf-8')).not.toMatch(/CROSS_APP_SYNC_SECRET\s*(\|\||\?\?)/)
  })

  it('refuses a row that is not one', async () => {
    for (const wrong of [
      { rowId: undefined }, { rowId: '' }, { rowId: '../users/bench1' }, { rowId: 'a'.repeat(200) }, { rowId: 5 },
      { email: undefined }, { email: 'no address' }, { email: { a: 1 } },
      { meters: undefined }, { meters: 0 }, { meters: -5000 }, { meters: '5000' }, { meters: 5_000_000 }, { meters: null },
    ]) expect((await send({ ...ROW, ...wrong, secret: KEY })).status, JSON.stringify(wrong)).toBe(400)
    for (const body of ['', 'null', '[]', '"text"', '{"a":']) expect((await send(body)).status, body).toBeGreaterThanOrEqual(400)
    expect(db.workouts.size).toBe(0)
  })

  it('leaves out details that make no sense', async () => {
    await send({ rowId: 'r2', email: ROW.email, meters: 2000, time: '20 minutes', calories: -50, date: 'yesterday', secret: KEY })
    const saved = db.workouts.get('workouts/rowcrew_r2')
    expect(saved).toMatchObject({ duration: 20, estimatedCalories: 154, notes: 'Synced from Row Crew — 2,000m' })
    expect(Math.abs(saved.date - new Date())).toBeLessThan(5000)
  })

  it('adds nothing for an address without an account, or one that was never confirmed', async () => {
    expect(await send({ ...ROW, email: 'someone@example.com', secret: KEY })).toMatchObject({ status: 200, ok: true, synced: false })
    db.accounts[0].emailVerified = false
    expect(await send({ ...ROW, secret: KEY })).toMatchObject({ status: 200, ok: true, synced: false })
    expect(db.workouts.size).toBe(0)
  })

  it('is for servers: no web page may call it', async () => {
    for (const method of ['OPTIONS', 'GET']) expect((await send('', method)).status).toBe(405)
    const { headers } = await send({ ...ROW, secret: KEY })
    expect(Object.keys(headers).filter((name) => /access-control/i.test(name))).toEqual([])
  })
})
