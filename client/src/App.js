import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate, Link } from 'react-router-dom';
import { useAuth } from './context/AuthContext';

import Login from './pages/Login';
import Register from './pages/Register';
import ForgotPassword from './pages/ForgotPassword';
import Home from './pages/Home';
import Contacts from './pages/Contacts';
import DangerMap from './pages/DangerMap';
import SafeJourney from './pages/SafeJourney';
import FakeCall from './pages/FakeCall';
import Chatbot from './pages/Chatbot';
import Settings from './pages/Settings';
import EmergencyBar from './components/EmergencyBar';
import SosOverlay from './components/SosOverlay';
import NearbyAlerts from './components/NearbyAlerts';
import { SosProvider } from './context/SosContext';

const ProtectedRoute = ({ children }) => {
  const { token, loading } = useAuth();
  if (loading) return <div style={styles.loading}>Loading...</div>;
  return token ? (
    <>
      {children}
      <EmergencyBar />
    </>
  ) : (
    <Navigate to="/login" replace />
  );
};

const NotFound = () => (
  <div className="page">
    <div className="empty-state">
      <p>Page not found</p>
      <Link to="/">Go to the home page</Link>
    </div>
  </div>
);

function App() {
  return (
    <Router>
      <SosProvider>
      <SosOverlay />
      <NearbyAlerts />
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/" element={<ProtectedRoute><Home /></ProtectedRoute>} />
        <Route path="/contacts" element={<ProtectedRoute><Contacts /></ProtectedRoute>} />
        <Route path="/map" element={<ProtectedRoute><DangerMap /></ProtectedRoute>} />
        <Route path="/journey" element={<ProtectedRoute><SafeJourney /></ProtectedRoute>} />
        <Route path="/fakecall" element={<ProtectedRoute><FakeCall /></ProtectedRoute>} />
        <Route path="/chatbot" element={<ProtectedRoute><Chatbot /></ProtectedRoute>} />
        <Route path="/settings" element={<ProtectedRoute><Settings /></ProtectedRoute>} />
        <Route path="*" element={<NotFound />} />
      </Routes>
      </SosProvider>
    </Router>
  );
}

const styles = {
  loading: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    height: '100vh',
    color: 'var(--color-gray)',
    fontSize: 'var(--font-md)'
  }
};

export default App;
