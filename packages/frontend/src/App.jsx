import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { LanguageProvider } from './lib/i18n.jsx';
import LandingPage from './pages/LandingPage.jsx';
import HostPage from './pages/HostPage.jsx';
import StagePage from './pages/StagePage.jsx';
import PlayPage from './pages/PlayPage.jsx';
import AdminPage from './pages/AdminPage.jsx';

export default function App() {
  return (
    <LanguageProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/host" element={<HostPage />} />
          <Route path="/stage/:sessionId" element={<StagePage />} />
          <Route path="/play/:sessionId" element={<PlayPage />} />
          <Route path="/admin/:sessionId" element={<AdminPage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </LanguageProvider>
  );
}
