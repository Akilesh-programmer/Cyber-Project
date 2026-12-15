import { useState, type ReactNode } from 'react';
import {
  LayoutDashboard,
  FileText,
  FilePlus2,
  FolderLock,
  ShieldCheck,
  Fingerprint,
  GitCompareArrows,
  BellRing,
  Share2,
  Bot,
  FileSpreadsheet,
  Users,
  ClipboardList,
  Settings,
  LogOut,
  Menu,
  X,
  Shield,
} from 'lucide-react';
import type { AuthUser, PageId } from '../types';

interface LayoutProps {
  user: AuthUser;
  currentPage: PageId;
  selectedFirLabel?: string;
  onNavigate: (page: PageId) => void;
  onLogout: () => void;
  children: ReactNode;
}

interface NavItem {
  id: PageId;
  label: string;
  icon: typeof LayoutDashboard;
  roles?: AuthUser['role'][];
}

const NAV_GROUPS: { heading: string; items: NavItem[] }[] = [
  {
    heading: 'Command & Cases',
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
      { id: 'firs', label: 'FIR Management', icon: FileText },
      {
        id: 'fir-create',
        label: 'Register FIR',
        icon: FilePlus2,
        roles: ['ADMINISTRATOR', 'INVESTIGATION_OFFICER'],
      },
    ],
  },
  {
    heading: 'Evidence & Forensics',
    items: [
      { id: 'evidence', label: 'Evidence Vault', icon: FolderLock },
      { id: 'evidence-verify', label: 'SHA-256 Verification', icon: ShieldCheck },
      { id: 'entities', label: 'Extracted Entities', icon: Fingerprint },
    ],
  },
  {
    heading: 'Intelligence & Graph',
    items: [
      { id: 'cross-case', label: 'Cross-Case Links', icon: GitCompareArrows },
      { id: 'alerts', label: 'Investigation Alerts', icon: BellRing },
      { id: 'graph', label: 'Relationship Graph', icon: Share2 },
      { id: 'ai-assistant', label: 'AI Assistant (RAG)', icon: Bot },
    ],
  },
  {
    heading: 'Reporting & Governance',
    items: [
      { id: 'reports', label: 'PDF Reports', icon: FileSpreadsheet },
      { id: 'users', label: 'User Management', icon: Users, roles: ['ADMINISTRATOR'] },
      {
        id: 'audit-logs',
        label: 'Audit Logs',
        icon: ClipboardList,
        roles: ['ADMINISTRATOR', 'SUPERVISOR'],
      },
      { id: 'settings', label: 'Settings', icon: Settings },
    ],
  },
];

const PAGE_TITLES: Record<PageId, string> = {
  dashboard: 'Command Dashboard',
  firs: 'FIR Case Registry',
  'fir-create': 'Register New FIR',
  'fir-detail': 'FIR Case Dossier',
  evidence: 'Digital Evidence Vault',
  'evidence-verify': 'SHA-256 Integrity Verification',
  entities: 'Hybrid Entity Extraction Results',
  'cross-case': 'Cross-Case Link Analysis',
  alerts: 'Investigation Alerts',
  graph: 'Interactive Relationship Graph',
  'ai-assistant': 'AI Investigation Assistant',
  reports: 'Forensic PDF Reports',
  users: 'User & Role Management',
  'audit-logs': 'Security & Activity Audit Logs',
  settings: 'Platform Settings & Integrations',
};

export function Layout({
  user,
  currentPage,
  selectedFirLabel,
  onNavigate,
  onLogout,
  children,
}: LayoutProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const canCreateFir = user.role === 'ADMINISTRATOR' || user.role === 'INVESTIGATION_OFFICER';

  const handleNavClick = (page: PageId) => {
    onNavigate(page);
    setMobileOpen(false);
  };

  const renderSidebarContent = () => (
    <div className="flex h-full flex-col bg-[#0B1220] border-r border-slate-800/80">
      <div className="flex items-center gap-3 px-5 py-5 border-b border-slate-800/80">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-emerald-400">
          <Shield className="h-5 w-5" />
        </div>
        <div className="min-w-0">
          <p className="font-display text-sm font-semibold tracking-tight text-slate-100 truncate">
            CyberSentinel
          </p>
          <p className="text-xs text-slate-400 truncate">Investigation Command</p>
        </div>
      </div>

      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-6">
        {NAV_GROUPS.map((group) => {
          const visibleItems = group.items.filter(
            (item) => !item.roles || item.roles.includes(user.role)
          );
          if (visibleItems.length === 0) return null;
          return (
            <div key={group.heading}>
              <p className="px-3 mb-2 text-xs font-medium text-slate-500">{group.heading}</p>
              <div className="space-y-1">
                {visibleItems.map((item) => {
                  const Icon = item.icon;
                  const active =
                    currentPage === item.id ||
                    (item.id === 'firs' && currentPage === 'fir-detail');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => handleNavClick(item.id)}
                      className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                        active
                          ? 'bg-emerald-500/12 text-emerald-300 border border-emerald-500/25'
                          : 'text-slate-300 hover:bg-slate-800/60 hover:text-white border border-transparent'
                      }`}
                    >
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          active ? 'text-emerald-400' : 'text-slate-400'
                        }`}
                      />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          );
        })}
      </nav>

      <div className="p-4 border-t border-slate-800/80 bg-[#080E1A]">
        <div className="mb-3">
          <p className="text-sm font-medium text-slate-100 truncate">{user.full_name}</p>
          <p className="text-xs text-slate-400 truncate">
            {user.role.replace('_', ' ')} · <span className="font-mono">{user.badge_number}</span>
          </p>
        </div>
        <button
          type="button"
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-slate-800/70 hover:bg-slate-800 hover:text-white border border-slate-700/70 transition-colors"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#060B14] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {renderSidebarContent()}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/70 backdrop-blur-xs"
            onClick={() => setMobileOpen(false)}
          />
          <div className="relative z-10 w-72 max-w-[85vw] h-full">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute top-4 right-4 p-2 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
            >
              <X className="h-5 w-5" />
            </button>
            {renderSidebarContent()}
          </div>
        </div>
      )}

      {/* Main Content Shell */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb Context — Nav Quick Links — 1 Primary Action */}
        <header className="sticky top-0 z-30 h-16 bg-[#0B1220]/90 backdrop-blur-md border-b border-slate-800/80 px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-slate-800"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">
                CyberSentinel
              </span>
              <span className="text-slate-600 hidden sm:inline">/</span>
              <h1 className="font-display font-semibold text-slate-100 truncate">
                {PAGE_TITLES[currentPage]}
                {currentPage === 'fir-detail' && selectedFirLabel
                  ? ` · ${selectedFirLabel}`
                  : ''}
              </h1>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-5 text-sm font-medium text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('firs')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              FIRs
            </button>
            <button
              type="button"
              onClick={() => onNavigate('alerts')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Alerts
            </button>
            <button
              type="button"
              onClick={() => onNavigate('graph')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Graph
            </button>
            <button
              type="button"
              onClick={() => onNavigate('ai-assistant')}
              className="hover:text-slate-100 transition-colors whitespace-nowrap shrink-0"
            >
              Assistant
            </button>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {canCreateFir ? (
              <button
                type="button"
                onClick={() => onNavigate('fir-create')}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-emerald-500 text-slate-950 hover:bg-emerald-400 transition-colors whitespace-nowrap shrink-0"
              >
                New FIR
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate('reports')}
                className="px-4 py-2 rounded-lg text-xs font-semibold bg-cyan-500 text-slate-950 hover:bg-cyan-400 transition-colors whitespace-nowrap shrink-0"
              >
                Export Reports
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
