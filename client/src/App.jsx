import { Suspense, lazy } from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { ErrorBoundary } from './components/ErrorBoundary.jsx';
import {
  CardFormSkeleton,
  ConsoleSkeleton,
  ProjectorSkeleton,
  TournamentViewSkeleton,
} from './components/PageSkeletons.jsx';
import { HomePortal } from './pages/HomePortal.jsx';

const TournamentViewPage = lazy(() =>
  import('./pages/TournamentViewPage.jsx').then((m) => ({ default: m.TournamentViewPage }))
);
const AuctioneerConsole = lazy(() =>
  import('./pages/AuctioneerConsole.jsx').then((m) => ({ default: m.AuctioneerConsole }))
);
const ProjectorView = lazy(() =>
  import('./pages/ProjectorView.jsx').then((m) => ({ default: m.ProjectorView }))
);
const ObsOverlayView = lazy(() =>
  import('./pages/ObsOverlayView.jsx').then((m) => ({ default: m.ObsOverlayView }))
);
const PlayerRegistrationPage = lazy(() =>
  import('./pages/PlayerRegistrationPage.jsx').then((m) => ({ default: m.PlayerRegistrationPage }))
);
const JoinPanelPage = lazy(() =>
  import('./pages/JoinPanelPage.jsx').then((m) => ({ default: m.JoinPanelPage }))
);
const TeamPaddlePage = lazy(() =>
  import('./pages/TeamPaddlePage.jsx').then((m) => ({ default: m.TeamPaddlePage }))
);
const SuperAdminPage = lazy(() =>
  import('./pages/SuperAdminPage.jsx').then((m) => ({ default: m.SuperAdminPage }))
);
const LegalPage = lazy(() =>
  import('./pages/LegalPage.jsx').then((m) => ({ default: m.LegalPage }))
);

function withRouteBoundary(element, fallback) {
  return (
    <ErrorBoundary>
      <Suspense fallback={fallback}>{element}</Suspense>
    </ErrorBoundary>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<HomePortal />} />
          <Route path="/privacy" element={withRouteBoundary(<LegalPage mode="privacy" />, <CardFormSkeleton />)} />
          <Route path="/terms" element={withRouteBoundary(<LegalPage mode="terms" />, <CardFormSkeleton />)} />
          <Route path="/super-admin" element={withRouteBoundary(<SuperAdminPage />, <ConsoleSkeleton />)} />
          <Route path="/t/:code" element={withRouteBoundary(<TournamentViewPage />, <TournamentViewSkeleton />)} />
          <Route path="/public/mobile/:code" element={withRouteBoundary(<TournamentViewPage />, <TournamentViewSkeleton />)} />
          <Route path="/t/:code/register" element={withRouteBoundary(<PlayerRegistrationPage />, <CardFormSkeleton />)} />
          <Route path="/t/:code/join-panel" element={withRouteBoundary(<JoinPanelPage />, <CardFormSkeleton />)} />
          <Route path="/t/:code/console" element={withRouteBoundary(<AuctioneerConsole />, <ConsoleSkeleton />)} />
          <Route path="/t/:code/projector" element={withRouteBoundary(<ProjectorView />, <ProjectorSkeleton />)} />
          <Route path="/t/:code/overlay" element={withRouteBoundary(<ObsOverlayView />, <div className="min-h-screen bg-transparent" />)} />
          <Route path="/t/:code/paddle/:teamId" element={withRouteBoundary(<TeamPaddlePage />, <CardFormSkeleton />)} />
          <Route path="/t/:code/:slug" element={withRouteBoundary(<TournamentViewPage />, <TournamentViewSkeleton />)} />
          <Route path="/t/:code/:slug/register" element={withRouteBoundary(<PlayerRegistrationPage />, <CardFormSkeleton />)} />
          <Route path="/t/:code/:slug/projector" element={withRouteBoundary(<ProjectorView />, <ProjectorSkeleton />)} />
          <Route path="/t/:code/:slug/overlay" element={withRouteBoundary(<ObsOverlayView />, <div className="min-h-screen bg-transparent" />)} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ErrorBoundary>
  );
}
