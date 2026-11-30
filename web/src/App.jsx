import { Navigate, Route, Routes } from 'react-router-dom';
import SetupForm from './setup/SetupForm.jsx';
import CallerScreen from './caller/CallerScreen.jsx';
import ChatScreen from './caller/ChatScreen.jsx';
import OwnerScreen from './owner/OwnerScreen.jsx';
import EntryPage from './EntryPage.jsx';
import CustomerDirectory from './CustomerDirectory.jsx';
import OwnerAccess from './OwnerAccess.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/call/:shop" element={<CallerScreen />} />
      <Route path="/chat/:shop" element={<ChatScreen />} />
      <Route path="/customer" element={<CustomerDirectory />} />
      <Route path="/" element={<EntryPage />} />
      <Route
        path="*"
        element={
          <div className="shell">
            <Routes>
              <Route path="/setup" element={<OwnerAccess><SetupForm /></OwnerAccess>} />
              <Route path="/owner" element={<OwnerAccess><OwnerScreen /></OwnerAccess>} />
              <Route path="*" element={<Navigate to="/customer" replace />} />
            </Routes>
          </div>
        }
      />
    </Routes>
  );
}
