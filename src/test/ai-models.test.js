import { describe, it, expect } from 'vitest'
import { readFileSync, readdirSync } from 'fs'
import { join } from 'path'
import { STANDARD_MODEL, PREMIUM_MODEL, modelRequest, costOf } from '../../netlify/functions/utils/models.js'

const FUNCTIONS_DIR = join(__dirname, '../../netlify/functions')

const functions = readdirSync(FUNCTIONS_DIR)
  .filter(f => f.endsWith('.js'))
  .map(f => [f, readFileSync(join(FUNCTIONS_DIR, f), 'utf-8')])
const aiFunctions = functions.filter(([, code]) => code.includes('completions.create('))

// ============================================================
// Every AI request takes its model, settings and price from
// utils/models.js, so changing models is a change to one file.
// ============================================================
describe('AI requests go through utils/models.js', () => {
  it('finds the functions that use AI', () => {
    expect(aiFunctions.length).toBeGreaterThan(10)
  })

  it.each(aiFunctions)('%s builds its requests with modelRequest()', (name, code) => {
    const requests = code.match(/completions\.create\(\{\s*[^\n]*/g)
    requests.forEach(start => expect(start).toContain('...modelRequest('))
    // GPT-6 models refuse max_tokens
    expect(code).not.toContain('max_tokens')
  })

  it.each(functions)('%s does not name a model itself', (name, code) => {
    expect(code).not.toMatch(/['"`](gpt|gemini|claude)-/)
  })
})

describe('utils/models.js', () => {
  it('turns thinking off, because a temperature is refused with it on', () => {
    expect(modelRequest({ maxTokens: 500, temperature: 0.7 })).toEqual({
      model: STANDARD_MODEL,
      reasoning_effort: 'none',
      max_completion_tokens: 500,
      temperature: 0.7,
    })
    expect(modelRequest({ model: PREMIUM_MODEL, maxTokens: 500, temperature: 0.7 }).model).toBe(PREMIUM_MODEL)
  })

  it('knows what each model costs', () => {
    const million = { prompt_tokens: 1e6, completion_tokens: 1e6 }
    expect(costOf(million)).toBeCloseTo(0.60)
    expect(costOf(million, PREMIUM_MODEL)).toBeCloseTo(6.00)
    expect(costOf(undefined)).toBe(0)
  })
})
