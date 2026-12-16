import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppProvider } from './store'
import Shell from './components/Shell'
import RequireRole, { GuestOnly, RequireMfa } from './guards/RequireRole'

// Guest pages
import Landing from './pages/guest/Landing'
import About from './pages/guest/About'
import Help from './pages/guest/Help'
import Register from './pages/guest/Register'
import VerifyEmail from './pages/guest/VerifyEmail'
import Login from './pages/guest/Login'
import ForgotPassword from './pages/guest/ForgotPassword'
import ResetPassword from './pages/guest/ResetPassword'
import Legal from './pages/guest/Legal'

// User pages
import Onboarding from './pages/user/Onboarding'
import Home from './pages/user/Home'
import MoodTrends from './pages/user/MoodTrends'
import Breathing from './pages/user/Breathing'
import Grounding from './pages/user/Grounding'
import { JournalList, JournalEditor } from './pages/user/Journal'
import Reminders from './pages/user/Reminders'
import Todos from './pages/user/Todos'
import Routines from './pages/user/Routines'
import PrivacyCentre from './pages/user/PrivacyCentre'
import Settings from './pages/user/Settings'
import Reactivate from './pages/user/Reactivate'

// Counsellor pages
import Activate from './pages/counsellor/Activate'
import TwoFactor from './pages/counsellor/TwoFactor'
import { ClientList, ClientSummary } from './pages/counsellor/Clients'
import CounsellorSettings from './pages/counsellor/CounsellorSettings'

// Admin pages
import AdminDashboard from './pages/admin/Dashboard'
import Accounts from './pages/admin/Accounts'
import Counsellors from './pages/admin/Counsellors'
import Content from './pages/admin/Content'
import Audit from './pages/admin/Audit'
import Health from './pages/admin/Health'

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Routes>
          <Route element={<Shell />}>
            {/* Public pages – reachable in every state */}
            <Route path="/" element={<Landing />} />
            <Route path="/about" element={<About />} />
            <Route path="/help" element={<Help />} />
            <Route path="/privacy" element={<Legal kind="privacy" />} />
            <Route path="/terms" element={<Legal kind="terms" />} />

            {/* Guest-only auth pages */}
            <Route element={<GuestOnly />}>
              <Route path="/register" element={<Register />} />
              <Route path="/verify-email/sent" element={<VerifyEmail sent />} />
              <Route path="/verify-email" element={<VerifyEmail />} />
              <Route path="/login" element={<Login />} />
              <Route path="/forgot-password" element={<ForgotPassword />} />
              <Route path="/reset-password" element={<ResetPassword />} />
              <Route path="/reactivate" element={<Reactivate />} />
              <Route path="/activate" element={<Activate />} />
            </Route>

            {/* Two-factor: only straight after the password step, for counsellors and admins */}
            <Route element={<RequireMfa stage="setup" />}>
              <Route path="/2fa/setup" element={<TwoFactor setup />} />
            </Route>
            <Route element={<RequireMfa stage="verify" />}>
              <Route path="/2fa" element={<TwoFactor />} />
            </Route>

            {/* User pages */}
            <Route element={<RequireRole allow={['user']} />}>
              <Route path="/onboarding" element={<Onboarding />} />
              <Route path="/home" element={<Home />} />
              <Route path="/mood" element={<MoodTrends />} />
              <Route path="/mood/check-in" element={<Navigate to="/mood" replace />} />
              <Route path="/coping/breathing" element={<Breathing />} />
              <Route path="/coping/grounding" element={<Grounding />} />
              <Route path="/journal" element={<JournalList />} />
              <Route path="/journal/new" element={<JournalEditor />} />
              <Route path="/journal/:id" element={<JournalEditor />} />
              <Route path="/assistant/reminders" element={<Reminders />} />
              <Route path="/assistant/todos" element={<Todos />} />
              <Route path="/assistant/routines" element={<Routines />} />
              <Route path="/privacy-centre" element={<PrivacyCentre />} />
              <Route path="/settings" element={<Settings />} />
            </Route>

            {/* Counsellor pages */}
            <Route element={<RequireRole allow={['counsellor']} />}>
              <Route path="/counsellor" element={<ClientList />} />
              <Route path="/counsellor/clients/:grantId" element={<ClientSummary />} />
              <Route path="/counsellor/settings" element={<CounsellorSettings />} />
            </Route>

            {/* Admin pages */}
            <Route element={<RequireRole allow={['admin']} />}>
              <Route path="/admin" element={<AdminDashboard />} />
              <Route path="/admin/accounts" element={<Accounts />} />
              <Route path="/admin/counsellors" element={<Counsellors />} />
              <Route path="/admin/content" element={<Content />} />
              <Route path="/admin/audit" element={<Audit />} />
              <Route path="/admin/health" element={<Health />} />
            </Route>

            <Route path="*" element={<Navigate to="/" replace />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AppProvider>
  )
}
