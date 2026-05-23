import { Routes, Route, Navigate } from "react-router-dom";
import TicketRouter from "./pages/TicketRouter";
import ChatPage from "./pages/ChatPage";
import NfcRelay from "./pages/NfcRelay";
import AdminPage from "./pages/AdminPage";

export default function App() {
  return (
    <Routes>
      <Route path="/ticket" element={<TicketRouter />} />
      <Route path="/chat" element={<ChatPage />} />
      <Route path="/nfc-relay" element={<NfcRelay />} />
      <Route path="/admin" element={<AdminPage />} />
      <Route path="*" element={<Navigate to="/admin" replace />} />
    </Routes>
  );
}
