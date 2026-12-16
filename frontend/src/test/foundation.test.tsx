import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import '../i18n'
import { AppProvider } from '../store'
import { Disclaimer } from '../components/Shell'
import Companion from '../companion/Companion'
import RequireRole from '../guards/RequireRole'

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

  it('sends a guest from a protected page to /login', () => {
    render(
      <AppProvider>
        <MemoryRouter initialEntries={['/home']}>
          <Routes>
            <Route element={<RequireRole allow={['user']} />}>
              <Route path="/home" element={<p>private</p>} />
            </Route>
            <Route path="/login" element={<p>login page</p>} />
          </Routes>
        </MemoryRouter>
      </AppProvider>,
    )
    expect(screen.getByText('login page')).toBeInTheDocument()
    expect(screen.queryByText('private')).not.toBeInTheDocument()
  })
})
