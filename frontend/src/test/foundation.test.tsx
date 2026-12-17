import { render, screen } from '@testing-library/react'
import axe from 'axe-core'
import { describe, expect, it } from 'vitest'
import '../i18n'
import { Disclaimer } from '../components/Shell'
import Companion from '../companion/Companion'

describe('frontend foundation', () => {
  it('renders the AI disclaimer through i18n', () => {
    render(<Disclaimer />)
    expect(
      screen.getByText('Maxi is an AI companion, not a doctor or therapist.'),
    ).toBeInTheDocument()
  })

  it('gives the companion a text equivalent for every animation', () => {
    render(<Companion action="listen" />)
    expect(screen.getByRole('img', { name: 'Maxi is listening' })).toBeInTheDocument()
  })

  it('has no serious or critical accessibility violations in the foundation UI', async () => {
    document.documentElement.lang = 'en'
    document.title = 'Maxi'
    render(
      <>
        <Disclaimer />
        <Companion action="listen" />
      </>,
    )
    const result = await axe.run(document)
    const serious = result.violations.filter((violation) =>
      ['serious', 'critical'].includes(violation.impact ?? ''),
    )
    expect(serious.map((violation) => violation.id)).toEqual([])
  })
})
