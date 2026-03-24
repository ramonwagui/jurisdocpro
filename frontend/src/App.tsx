import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './contexts/AuthContext';
import { PrivateRoute } from './components/PrivateRoute';
import { RoleRoute } from './components/RoleRoute';
import { Layout } from './components/Layout';
import { Login } from './pages/Login';
import { Dashboard } from './pages/Dashboard';
import { Processes } from './pages/Processes';
import { ProcessForm } from './pages/ProcessForm';
import { ProcessDetail } from './pages/ProcessDetail';
import { ArchiveFiles } from './pages/ArchiveFiles';
import { Clients } from './pages/Clients';
import { ClientForm } from './pages/ClientForm';
import { ClientDetail } from './pages/ClientDetail';
import { UsersPage } from './pages/Users';
import { UserForm } from './pages/UserForm';
import { AdminSettings } from './pages/AdminSettings';
import { PublicProcessPortal } from './pages/PublicProcessPortal';

function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="/consulta/:token" element={<PublicProcessPortal />} />

          <Route element={<PrivateRoute />}>
            <Route element={<Layout />}>
              <Route path="/" element={<Dashboard />} />
              <Route path="/processes" element={<Processes />} />
              <Route path="/processes/new" element={<ProcessForm />} />
              <Route path="/processes/:id" element={<ProcessDetail />} />
              <Route path="/processes/:id/edit" element={<ProcessForm />} />
              <Route path="/archive" element={<ArchiveFiles />} />
              <Route path="/clients" element={<Clients />} />
              <Route path="/clients/new" element={<ClientForm />} />
              <Route path="/clients/:id" element={<ClientDetail />} />
              <Route element={<RoleRoute allowedRoles={['ADMIN']} />}>
                <Route path="/users" element={<UsersPage />} />
                <Route path="/users/new" element={<UserForm />} />
                <Route path="/users/:id/edit" element={<UserForm />} />
                <Route path="/admin/settings" element={<AdminSettings />} />
              </Route>
            </Route>
          </Route>

          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}

export default App;
