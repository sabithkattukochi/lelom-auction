import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { HomePortal } from './pages/HomePortal.jsx';
import { TournamentViewPage } from './pages/TournamentViewPage.jsx';
import { AuctioneerConsole } from './pages/AuctioneerConsole.jsx';
import { ProjectorView } from './pages/ProjectorView.jsx';
import { PlayerRegistrationPage } from './pages/PlayerRegistrationPage.jsx';
import { JoinPanelPage } from './pages/JoinPanelPage.jsx';
import { TeamPaddlePage } from './pages/TeamPaddlePage.jsx';
import { SuperAdminPage } from './pages/SuperAdminPage.jsx';

export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<HomePortal />} />
        <Route path="/super-admin" element={<SuperAdminPage />} />
        <Route path="/t/:code" element={<TournamentViewPage />} />
        <Route path="/public/mobile/:code" element={<TournamentViewPage />} />
        <Route path="/t/:code/register" element={<PlayerRegistrationPage />} />
        <Route path="/t/:code/join-panel" element={<JoinPanelPage />} />
        <Route path="/t/:code/console" element={<AuctioneerConsole />} />
        <Route path="/t/:code/projector" element={<ProjectorView />} />
        <Route path="/t/:code/paddle/:teamId" element={<TeamPaddlePage />} />
        <Route path="/t/:code/:slug" element={<TournamentViewPage />} />
        <Route path="/t/:code/:slug/register" element={<PlayerRegistrationPage />} />
        <Route path="/t/:code/:slug/projector" element={<ProjectorView />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
