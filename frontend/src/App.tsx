import { lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom'
import { AppProvider } from './store'
import Shell from './components/Shell'
import RequireRole, { GuestOnly, RequireMfa } from './guards/RequireRole'
import PageSkeleton from './components/PageSkeleton'

// Guest pages
const Landing = lazy(() => import('./pages/guest/Landing'))
const About = lazy(() => import('./pages/guest/About'))
const Help = lazy(() => import('./pages/guest/Help'))
const Register = lazy(() => import('./pages/guest/Register'))
const VerifyEmail = lazy(() => import('./pages/guest/VerifyEmail'))
const Login = lazy(() => import('./pages/guest/Login'))
const ForgotPassword = lazy(() => import('./pages/guest/ForgotPassword'))
const ResetPassword = lazy(() => import('./pages/guest/ResetPassword'))
const Legal = lazy(() => import('./pages/guest/Legal'))

// User pages
const Onboarding = lazy(() => import('./pages/user/Onboarding'))
const Home = lazy(() => import('./pages/user/Home'))
const MoodTrends = lazy(() => import('./pages/user/MoodTrends'))
const Breathing = lazy(() => import('./pages/user/Breathing'))
const Grounding = lazy(() => import('./pages/user/Grounding'))
const JournalList = lazy(() =>
  import('./pages/user/Journal').then((module) => ({ default: module.JournalList })),
)
const JournalEditor = lazy(() =>
  import('./pages/user/Journal').then((module) => ({ default: module.JournalEditor })),
)
const Reminders = lazy(() => import('./pages/user/Reminders'))
const Todos = lazy(() => import('./pages/user/Todos'))
const Routines = lazy(() => import('./pages/user/Routines'))
const PrivacyCentre = lazy(() => import('./pages/user/PrivacyCentre'))
const Settings = lazy(() => import('./pages/user/Settings'))
const Reactivate = lazy(() => import('./pages/user/Reactivate'))

// Counsellor pages
const Activate = lazy(() => import('./pages/counsellor/Activate'))
const TwoFactor = lazy(() => import('./pages/counsellor/TwoFactor'))
const ClientList = lazy(() =>
  import('./pages/counsellor/Clients').then((module) => ({ default: module.ClientList })),
)
const ClientSummary = lazy(() =>
  import('./pages/counsellor/Clients').then((module) => ({ default: module.ClientSummary })),
)
const CounsellorSettings = lazy(() => import('./pages/counsellor/CounsellorSettings'))

// Admin pages
const AdminDashboard = lazy(() => import('./pages/admin/Dashboard'))
const Accounts = lazy(() => import('./pages/admin/Accounts'))
const Counsellors = lazy(() => import('./pages/admin/Counsellors'))
const Content = lazy(() => import('./pages/admin/Content'))
const Audit = lazy(() => import('./pages/admin/Audit'))
const Health = lazy(() => import('./pages/admin/Health'))

export default function App() {
  return (
    <AppProvider>
      <BrowserRouter basename={import.meta.env.BASE_URL}>
        <Suspense fallback={<PageSkeleton />}>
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
        </Suspense>
      </BrowserRouter>
    </AppProvider>
  )
}
