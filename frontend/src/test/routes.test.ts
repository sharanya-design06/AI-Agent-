import { describe, expect, it } from 'vitest'
import { DASHBOARD, landingPath, safeNext } from '../guards/routes'

describe('safeNext (TC-23: no open redirects)', () => {
  it.each([
    'https://evil.example',
    'https://evil.example/home',
    '//evil.example',
    '//evil.example/home',
    '/\\evil.example',
    'javascript:alert(1)',
    'home',
    '',
    '/home\nSet-Cookie: x=1',
    '/not-a-real-page',
    '/home/../admin',
  ])('ignores %j', (next) => {
    expect(safeNext(next, 'user')).toBeNull()
  })

  it('allows a real page for the role that may open it', () => {
    expect(safeNext('/mood', 'user')).toBe('/mood')
    expect(safeNext('/journal/new', 'user')).toBe('/journal/new')
    expect(safeNext('/journal/6d3f-ab12', 'user')).toBe('/journal/6d3f-ab12')
    expect(safeNext('/admin/audit', 'admin')).toBe('/admin/audit')
    expect(safeNext('/counsellor/clients/g-3F9A', 'counsellor')).toBe('/counsellor/clients/g-3F9A')
  })

  it("ignores another role's page", () => {
    expect(safeNext('/admin', 'user')).toBeNull()
    expect(safeNext('/home', 'admin')).toBeNull()
    expect(safeNext('/counsellor', 'user')).toBeNull()
  })

  it('never redirects a guest', () => {
    expect(safeNext('/home', 'guest')).toBeNull()
  })
})

describe('landingPath (spec Section 6.1)', () => {
  it('sends a new user to onboarding before anything else', () => {
    expect(landingPath('user', false, '/mood')).toBe('/onboarding')
  })
  it('then honours a safe next, otherwise the dashboard', () => {
    expect(landingPath('user', true, '/mood')).toBe('/mood')
    expect(landingPath('user', true, 'https://evil.example')).toBe('/home')
    expect(landingPath('user', true)).toBe('/home')
  })
  it('uses each role’s own dashboard', () => {
    expect(landingPath('counsellor', true)).toBe(DASHBOARD.counsellor)
    expect(landingPath('admin', true)).toBe('/admin')
  })
})
