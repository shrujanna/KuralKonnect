import { Navigate, Route, Routes } from 'react-router-dom';
import SetupForm from './setup/SetupForm.jsx';
import CallerScreen from './caller/CallerScreen.jsx';
import ChatScreen from './caller/ChatScreen.jsx';
import OwnerScreen from './owner/OwnerScreen.jsx';

export default function App() {
  return (
    <Routes>
      <Route path="/caller" element={<CallerScreen />} />
      <Route path="/chat" element={<ChatScreen />} />
      <Route
        path="*"
        element={
          <div className="shell">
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
