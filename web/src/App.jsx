import { NavLink, Navigate, Route, Routes } from 'react-router-dom';
import SetupForm from './setup/SetupForm.jsx';
import CallerScreen from './caller/CallerScreen.jsx';
import OwnerScreen from './owner/OwnerScreen.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/caller" element={<CallerScreen />} />
      <Route
        path="*"
        element={
          <div className="shell">
            <nav className="topnav">
              <strong className="brand">KuralKonnect</strong>
              <NavLink to="/owner">Owner</NavLink>
              <NavLink to="/setup">Setup</NavLink>
              <NavLink to="/caller" target="_blank">Caller (open on phone / new tab)</NavLink>
            </nav>
            <Routes>
              <Route path="/" element={<Navigate to="/owner" replace />} />
              <Route path="/setup" element={<SetupForm />} />
              <Route path="/owner" element={<OwnerScreen />} />
            </Routes>
          </div>
        }
      />
    </Routes>
  );
}
