import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './hooks/useAuth';
import { ProtectedRoute } from './components/ProtectedRoute';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Scheduled } from './pages/Scheduled';
import { Sent } from './pages/Sent';
import { Compose } from './pages/Compose';
import { EmailDetail } from './pages/EmailDetail';

function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <Dashboard />
              </ProtectedRoute>
            }
          >
            <Route index element={<Navigate to="/scheduled" replace />} />
            <Route path="scheduled" element={<Scheduled />} />
            <Route path="sent" element={<Sent />} />
            <Route path="compose" element={<Compose />} />
            <Route path="email/:id" element={<EmailDetail />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}

export default App;
