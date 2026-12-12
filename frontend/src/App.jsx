import { useEffect, useState } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useLocation, useParams } from 'react-router-dom'
import useStore from './store/index.js'
import api from './utils/api.js'
import PageWrapper from './components/layout/PageWrapper.jsx'
import ScrollToTop from './components/ScrollToTop.jsx'
import LocationExplainer from './components/location/LocationExplainer.jsx'
import TripDraftWatcher from './components/trips/TripDraftWatcher.jsx'

import LandingPage from './pages/LandingPage.jsx'
import PrivacyPage from './pages/PrivacyPage.jsx'
import TermsPage from './pages/TermsPage.jsx'
import HowPackEarnsPage from './pages/HowPackEarnsPage.jsx'
import ContactPage from './pages/ContactPage.jsx'
import AuthPage from './pages/AuthPage.jsx'
import OnboardingPage from './pages/OnboardingPage.jsx'
import DashboardPage from './pages/DashboardPage.jsx'
import WardrobePage from './pages/WardrobePage.jsx'
import PlanPage from './pages/PlanPage.jsx'
import NewTripPage from './pages/NewTripPage.jsx'
import TripDetailPage from './pages/TripDetailPage.jsx'
import ProfilePage from './pages/ProfilePage.jsx'
import SettingsPage from './pages/SettingsPage.jsx'
import StyleDNAPage from './pages/StyleDNAPage.jsx'
import PackingPage from './pages/PackingPage.jsx'
import SwipeReviewPage from './pages/SwipeReviewPage.jsx'
import WardrobeItemDetailPage from './pages/WardrobeItemDetailPage.jsx'
import AvatarBuilder from './pages/AvatarBuilder.jsx'
import RegisterPage from './pages/RegisterPage.jsx'
import TweakLookPage from './pages/TweakLookPage.jsx'
import ExtensionLoginPage from './pages/ExtensionLoginPage.jsx'
import ShopPage from './pages/ShopPage.jsx'
import ShoppingAnalysisPage from './pages/ShoppingAnalysisPage.jsx'
import BulkUploadPage from './pages/BulkUploadPage.jsx'

// Old shopping links (the extension and older emails use them) land on the same check under Shop
function OldShoppingCheckRedirect() {
  const { analysis_id } = useParams()
  return <Navigate to={`/shop/checks/${analysis_id}`} replace />
}

// Pages someone can be on while onboarding: the steps themselves, reviewing the photos
// they added, and building their avatar
const ONBOARDING_PATHS = ['/onboarding', '/wardrobe/review', '/profile/build-avatar']

// Every signed-in page goes through here. Anyone who hasn't finished onboarding is
// taken back to it, on any device and however they arrived (signing in, an
// already-signed-in phone, a password reset), except on the pages onboarding uses.
function PrivateRoute({ children }) {
  const token = useStore((s) => s.token)
  const user = useStore((s) => s.user)
  const setUser = useStore((s) => s.setUser)
  const location = useLocation()
  const [accountFailed, setAccountFailed] = useState(false)

  useEffect(() => {
    if (!token || user) return
    api.get('/api/v1/auth/me')
      .then(({ data }) => setUser(data.data))
      // Can't reach the server: show the page rather than a blank screen
      .catch(() => setAccountFailed(true))
  }, [token, user, setUser])

  if (!token) return <Navigate to="/auth" replace />
  if (!user && !accountFailed) return null
  if (user?.onboarded === false && !ONBOARDING_PATHS.some((p) => location.pathname.startsWith(p))) {
    return <Navigate to="/onboarding" replace />
  }
  return children
}

// Authenticated pages that use the sidebar layout
function WithLayout({ children }) {
  return (
    <PrivateRoute>
      <PageWrapper>{children}</PageWrapper>
    </PrivateRoute>
  )
}

export default function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <LocationExplainer />
      <TripDraftWatcher />
      <Routes>
        <Route path="/" element={<LandingPage />} />
        <Route path="/register" element={<RegisterPage />} />
        <Route path="/auth" element={<AuthPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />
        <Route path="/terms" element={<TermsPage />} />
        <Route path="/how-pack-earns" element={<HowPackEarnsPage />} />
        <Route path="/contact" element={<ContactPage />} />
        {/* Onboarding: full screen, no sidebar, private */}
        <Route
          path="/onboarding"
          element={<PrivateRoute><OnboardingPage /></PrivateRoute>}
        />
        <Route path="/dashboard" element={<WithLayout><DashboardPage /></WithLayout>} />
        <Route path="/wardrobe" element={<WithLayout><WardrobePage /></WithLayout>} />
        <Route path="/wardrobe/review" element={<WithLayout><BulkUploadPage /></WithLayout>} />
        <Route path="/wardrobe/upload" element={<Navigate to="/wardrobe/review" replace />} />
        <Route path="/wardrobe/:item_id" element={<WithLayout><WardrobeItemDetailPage /></WithLayout>} />
        <Route path="/plan" element={<WithLayout><PlanPage /></WithLayout>} />
        <Route path="/plan/today" element={<WithLayout><TweakLookPage /></WithLayout>} />
        <Route path="/trips" element={<Navigate to="/plan" replace />} />
        <Route path="/daily" element={<Navigate to="/plan" replace />} />
        <Route path="/trips/new" element={<WithLayout><NewTripPage /></WithLayout>} />
        <Route path="/trips/:id" element={<WithLayout><TripDetailPage /></WithLayout>} />
        <Route path="/profile" element={<WithLayout><ProfilePage /></WithLayout>} />
        <Route path="/settings" element={<WithLayout><SettingsPage /></WithLayout>} />
        <Route path="/profile/style-dna" element={<WithLayout><StyleDNAPage /></WithLayout>} />
        <Route path="/profile/build-avatar" element={<PrivateRoute><AvatarBuilder /></PrivateRoute>} />
        <Route path="/trips/:id/review" element={<WithLayout><SwipeReviewPage /></WithLayout>} />
        <Route path="/trips/:id/pack" element={<WithLayout><PackingPage /></WithLayout>} />
        {/* Extension auth bridge — no sidebar, full page */}
        <Route path="/auth/extension-login" element={<ExtensionLoginPage />} />
        {/* Shop and its purchase checks */}
        <Route path="/shop" element={<WithLayout><ShopPage /></WithLayout>} />
        <Route path="/shop/checks/:analysis_id" element={<WithLayout><ShoppingAnalysisPage /></WithLayout>} />
        <Route path="/profile/shopping" element={<Navigate to="/shop" replace />} />
        <Route path="/profile/shopping/:analysis_id" element={<OldShoppingCheckRedirect />} />
      </Routes>
    </BrowserRouter>
  )
}
