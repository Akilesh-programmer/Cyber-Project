/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useState } from 'react';
import { apiFetch, setAuthToken } from './api/client';
import { Layout } from './components/Layout';
import { LoginPage } from './pages/LoginPage';
import { DashboardPage } from './pages/DashboardPage';
import { FirListPage } from './pages/FirListPage';
import { FirCreatePage } from './pages/FirCreatePage';
import { FirDetailPage } from './pages/FirDetailPage';
import { EvidenceListPage } from './pages/EvidenceListPage';
import { EvidenceVerifyPage } from './pages/EvidenceVerifyPage';
import { EntitiesPage } from './pages/EntitiesPage';
import { CrossCasePage } from './pages/CrossCasePage';
import { AlertsPage } from './pages/AlertsPage';
import { GraphPage } from './pages/GraphPage';
import { AiAssistantPage } from './pages/AiAssistantPage';
import { ReportsPage } from './pages/ReportsPage';
import { UsersPage } from './pages/UsersPage';
import { AuditLogsPage } from './pages/AuditLogsPage';
import { SettingsPage } from './pages/SettingsPage';
import type { AuthUser, PageId } from './types';

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [currentPage, setCurrentPage] = useState<PageId>('dashboard');
  const [selectedFirId, setSelectedFirId] = useState<number>(1);
  const [selectedFirLabel, setSelectedFirLabel] = useState<string>('');

  const handleNavigate = (page: PageId, firId?: number) => {
    if (firId !== undefined) {
      setSelectedFirId(firId);
    }
    setCurrentPage(page);
  };

  const handleLogout = async () => {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore network error on logout
    }
    setAuthToken(null);
    setUser(null);
    setCurrentPage('dashboard');
  };

  if (!user) {
    return <LoginPage onAuthenticated={(authUser) => setUser(authUser)} />;
  }

  return (
    <Layout
      user={user}
      currentPage={currentPage}
      selectedFirLabel={selectedFirLabel}
      onNavigate={handleNavigate}
      onLogout={handleLogout}
    >
      {currentPage === 'dashboard' && <DashboardPage onNavigate={handleNavigate} />}
      {currentPage === 'firs' && <FirListPage user={user} onNavigate={handleNavigate} />}
      {currentPage === 'fir-create' && <FirCreatePage user={user} onNavigate={handleNavigate} />}
      {currentPage === 'fir-detail' && (
        <FirDetailPage
          user={user}
          firId={selectedFirId}
          onNavigate={handleNavigate}
          onFirLoaded={setSelectedFirLabel}
        />
      )}
      {currentPage === 'evidence' && <EvidenceListPage user={user} onNavigate={handleNavigate} />}
      {currentPage === 'evidence-verify' && <EvidenceVerifyPage />}
      {currentPage === 'entities' && <EntitiesPage onNavigate={handleNavigate} />}
      {currentPage === 'cross-case' && <CrossCasePage onNavigate={handleNavigate} />}
      {currentPage === 'alerts' && <AlertsPage onNavigate={handleNavigate} />}
      {currentPage === 'graph' && <GraphPage onNavigate={handleNavigate} />}
      {currentPage === 'ai-assistant' && <AiAssistantPage />}
      {currentPage === 'reports' && <ReportsPage user={user} />}
      {currentPage === 'users' && user.role === 'ADMINISTRATOR' && <UsersPage />}
      {currentPage === 'audit-logs' &&
        (user.role === 'ADMINISTRATOR' || user.role === 'SUPERVISOR') && <AuditLogsPage />}
      {currentPage === 'settings' && <SettingsPage user={user} />}
    </Layout>
  );
}
