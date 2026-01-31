
import React from 'react';
import { HashRouter as Router, Routes, Route, Navigate, useLocation } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Towns from './pages/Towns';
import Groups from './pages/Groups';
import LoansHub from './pages/Loans';
import Borrowers from './pages/Borrowers';
import Payments from './pages/Payments';
import Reports from './pages/Reports';
import ActivityLogPage from './pages/ActivityLog';
import EmiTracker from './pages/EmiTracker';
import CollectionHub from './pages/CollectionHub';
import RiskAssessment from './pages/RiskAssessment';
import Login from './pages/Login';
import { dataStore } from './services/dataStore';

const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  const authenticated = dataStore.isAuthenticated();
  
  if (!authenticated) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }
  
  return <>{children}</>;
};

const App: React.FC = () => {
  return (
    <Router>
      <Routes>
        <Route path="/login" element={<Login />} />
        
        <Route path="/" element={
          <ProtectedRoute>
            <Layout>
              <Dashboard />
            </Layout>
          </ProtectedRoute>
        } />
        
        <Route path="/emi-tracker" element={
          <ProtectedRoute>
            <Layout>
              <EmiTracker />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/collection-hub" element={
          <ProtectedRoute>
            <Layout>
              <CollectionHub />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/risk-assessment" element={
          <ProtectedRoute>
            <Layout>
              <RiskAssessment />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/towns" element={
          <ProtectedRoute>
            <Layout>
              <Towns />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/borrowers" element={
          <ProtectedRoute>
            <Layout>
              <Borrowers />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/groups" element={
          <ProtectedRoute>
            <Layout>
              <Groups />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/loans" element={
          <ProtectedRoute>
            <Layout>
              <LoansHub />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/payments" element={
          <ProtectedRoute>
            <Layout>
              <Payments />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/reports" element={
          <ProtectedRoute>
            <Layout>
              <Reports />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="/activity" element={
          <ProtectedRoute>
            <Layout>
              <ActivityLogPage />
            </Layout>
          </ProtectedRoute>
        } />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Router>
  );
};

export default App;
