import { Outlet, Route, Routes } from 'react-router-dom';
import Navbar from './components/Navbar';
import Footer from './components/Footer';
import SessionWarning from './components/SessionWarning';
import SellFab from './components/SellFab';
import AssistantFab from './components/ai/AssistantFab';
import { GuestRoute, ProtectedRoute } from './components/RouteGuards';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Dashboard from './pages/Dashboard';
import AdminVerifications from './pages/AdminVerifications';
import AdminCategories from './pages/AdminCategories';
import Categories from './pages/Categories';
import Listings from './pages/Listings';
import NewListing from './pages/NewListing';
import MyListings from './pages/MyListings';
import ListingDetail from './pages/ListingDetail';
import Messages from './pages/Messages';
import Conversation from './pages/Conversation';
import Profile from './pages/Profile';
import Wallet from './pages/Wallet';
import Orders from './pages/Orders';
import Support from './pages/Support';
import AdminWallets from './pages/AdminWallets';
import AdminComplaints from './pages/AdminComplaints';
import AdminReports from './pages/AdminReports';
import UserProfile from './pages/UserProfile';
import AdminAi from './pages/AdminAi';
import AdminTeam from './pages/AdminTeam';
import AdminMessages from './pages/AdminMessages';
import { AboutPage, ContactPage } from './pages/SitePages';
import NotFound from './pages/NotFound';
import ForgotPassword from './pages/ForgotPassword';
import PickupMap from './pages/PickupMap';
import SupportChat from './pages/SupportChat';
import AdminSupport from './pages/AdminSupport';
import { E2EEProvider } from './context/E2EEContext';

function Layout() {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[80] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2 focus:font-semibold"
      >
        Skip to content
      </a>
      <div className="flex min-h-screen flex-col">
        <Navbar />
        <main id="main" className="flex-1">
          <Outlet />
        </main>
        <Footer />
      </div>
      <SellFab />
      <AssistantFab />
      <SessionWarning />
    </>
  );
}

export default function App() {
  return (
    <E2EEProvider>
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/about" element={<AboutPage />} />
        <Route path="/contact" element={<ContactPage />} />
        <Route
          path="/login"
          element={
            <GuestRoute>
              <Login />
            </GuestRoute>
          }
        />
        <Route
          path="/register"
          element={
            <GuestRoute>
              <Register />
            </GuestRoute>
          }
        />
        <Route
          path="/dashboard"
          element={
            <ProtectedRoute roles={['student']}>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/categories"
          element={
            <ProtectedRoute roles={['student']}>
              <Categories />
            </ProtectedRoute>
          }
        />
        <Route
          path="/listings"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <Listings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/listings/new"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <NewListing />
            </ProtectedRoute>
          }
        />
        <Route
          path="/listings/mine"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <MyListings />
            </ProtectedRoute>
          }
        />
        <Route
          path="/listings/:id/edit"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <NewListing />
            </ProtectedRoute>
          }
        />
        <Route
          path="/listings/:id"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <ListingDetail />
            </ProtectedRoute>
          }
        />
        <Route
          path="/messages"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <Messages />
            </ProtectedRoute>
          }
        />
        <Route
          path="/messages/:id"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <Conversation />
            </ProtectedRoute>
          }
        />
        <Route
          path="/profile"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <Profile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminVerifications />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/categories"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminCategories />
            </ProtectedRoute>
          }
        />
        <Route
          path="/wallet"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <Wallet />
            </ProtectedRoute>
          }
        />
        <Route
          path="/orders"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <Orders />
            </ProtectedRoute>
          }
        />
        <Route
          path="/support"
          element={
            <ProtectedRoute roles={['student']}>
              <Support />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/wallets"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminWallets />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/complaints"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminComplaints />
            </ProtectedRoute>
          }
        />
        <Route
          path="/users/:id"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <UserProfile />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/reports"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminReports />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/admins"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminTeam />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/messages"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminMessages />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/ai"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminAi />
            </ProtectedRoute>
          }
        />
        <Route
          path="/forgot-password"
          element={
            <GuestRoute>
              <ForgotPassword />
            </GuestRoute>
          }
        />
        <Route
          path="/map"
          element={
            <ProtectedRoute roles={['student', 'admin']}>
              <PickupMap />
            </ProtectedRoute>
          }
        />
        <Route
          path="/support/chat"
          element={
            <ProtectedRoute roles={['student']}>
              <SupportChat />
            </ProtectedRoute>
          }
        />
        <Route
          path="/admin/support"
          element={
            <ProtectedRoute roles={['admin']}>
              <AdminSupport />
            </ProtectedRoute>
          }
        />
        {/* opened on a phone from the QR code: no login there, the one-time link is the permission */}
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
    </E2EEProvider>
  );
}