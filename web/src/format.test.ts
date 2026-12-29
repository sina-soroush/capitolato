import { describe, expect, it } from 'vitest'
import { daysUntil, inDays, money } from './format'

describe('daysUntil', () => {
  it.each([
    ['2026-12-29T22:00:00Z', 0],
    ['2026-12-29T23:30:00Z', 1],
    ['2027-01-15T11:00:00Z', 17],
    ['2026-12-28T11:00:00Z', -1],
  ])('counts Italian days until %s', (moment, days) => {
    expect(daysUntil(moment, new Date('2026-12-29T15:00:00Z'))).toBe(days)
  })

  it('is not confused by the change to summer time', () => {
    expect(daysUntil('2027-04-01T10:00:00Z', new Date('2027-03-20T11:00:00Z'))).toBe(12)
  })
})

it('writes days and money the way each language does', () => {
  expect([0, 1, 2].map((days) => inDays(days, 'it'))).toEqual(['oggi', 'domani', 'tra 2 giorni'])
  expect([0, 1, 2].map((days) => inDays(days, 'en'))).toEqual(['today', 'tomorrow', 'in 2 days'])
  expect(money('942600.40', 'EUR', 'it')).toBe('942.600\u00a0€')
  expect(money('942600.40', null, 'en')).toBe('€942,600')
})
