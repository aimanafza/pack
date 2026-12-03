import { BrowserRouter, Routes, Route, Navigate, useParams } from 'react-router-dom'
import useStore from './store/index.js'
import PageWrapper from './components/layout/PageWrapper.jsx'
import ScrollToTop from './components/ScrollToTop.jsx'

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

function PrivateRoute({ children }) {
  const token = useStore((s) => s.token)
  return token ? children : <Navigate to="/auth" replace />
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
        <Route path="/profile/style-dna" element={<WithLayout><StyleDNAPage /></WithLayout>} />
        <Route path="/profile/build-avatar" element={<PrivateRoute><AvatarBuilder /></PrivateRoute>} />
        {/* Swipe review + packing: no sidebar, distraction-free full-width */}
        <Route path="/trips/:id/review" element={<PrivateRoute><SwipeReviewPage /></PrivateRoute>} />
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
