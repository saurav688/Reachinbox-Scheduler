/**
 * Dashboard layout with sidebar - ReachInbox Studio
 */
import { Outlet, NavLink } from 'react-router-dom';
import { useAuth } from '../hooks/useAuth';
import { emailApi } from '../api/emails';
import { slackApi } from '../api/slack';
import { Clock, Send as SendIcon, LogOut, Mail, ChevronDown } from 'lucide-react';
import { useEffect, useState } from 'react';

export function Dashboard() {
  const { user, logout } = useAuth();
  const [counts, setCounts] = useState({ scheduled: 0, sent: 0 });
  const [showUserMenu, setShowUserMenu] = useState(false);
  const [slackStatus, setSlackStatus] = useState<{ connected: boolean; channel?: string } | null>(null);
  const [slackLoading, setSlackLoading] = useState(false);

  useEffect(() => {
    const fetchCounts = async () => {
      try {
        const data = await emailApi.getCounts();
        setCounts(data);
      } catch (error) {
        console.error('Failed to fetch counts:', error);
      }
    };
    fetchCounts();
    const interval = setInterval(fetchCounts, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    slackApi.getStatus().then(setSlackStatus).catch(console.error);
    
    const params = new URLSearchParams(window.location.search);
    if (params.get('slack_success')) {
      slackApi.getStatus().then(setSlackStatus).catch(console.error);
      window.history.replaceState({}, '', window.location.pathname);
    } else if (params.get('slack_error')) {
      alert(`Slack connection failed: ${params.get('slack_error')}`);
      window.history.replaceState({}, '', window.location.pathname);
    }
  }, []);

  const handleSlackDisconnect = async () => {
    setSlackLoading(true);
    try {
      await slackApi.disconnect();
      setSlackStatus({ connected: false });
    } catch (error) {
      alert('Failed to disconnect Slack');
    } finally {
      setSlackLoading(false);
    }
  };

  return (
    <div className="flex h-screen bg-app-bg">
      {/* Sidebar */}
      <aside className="w-60 bg-surface border-r border-border flex flex-col">
        {/* Logo */}
        <div className="p-6 border-b border-border">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 bg-emerald rounded-lg flex items-center justify-center">
              <Mail className="w-5 h-5 text-white" />
            </div>
            <span className="text-lg font-semibold text-midnight">ReachInbox Studio</span>
          </div>
        </div>

        {/* User Card */}
        <div className="px-4 py-4 border-b border-border">
          <div className="relative">
            <button
              onClick={() => setShowUserMenu(!showUserMenu)}
              className="w-full flex items-center gap-3 p-2 rounded-lg hover:bg-app-bg transition-colors"
            >
              {user?.avatar ? (
                <img src={user.avatar} alt={user.name} className="w-10 h-10 rounded-full" />
              ) : (
                <div className="w-10 h-10 rounded-full bg-emerald text-white flex items-center justify-center font-medium">
                  {user?.name?.charAt(0) || 'U'}
                </div>
              )}
              <div className="flex-1 text-left min-w-0">
                <div className="text-sm font-medium text-midnight truncate">{user?.name}</div>
                <div className="text-xs text-text-muted truncate">{user?.email}</div>
              </div>
              <ChevronDown className={`w-4 h-4 text-text-muted transition-transform ${showUserMenu ? 'rotate-180' : ''}`} />
            </button>
            {showUserMenu && (
              <div className="absolute top-full left-0 right-0 mt-1 bg-surface border border-border rounded-lg shadow-lg z-10">
                {/* Slack Connection */}
                <div className="px-4 py-3 border-b border-border">
                  <div className="text-xs font-medium text-text-muted mb-2">SLACK NOTIFICATIONS</div>
                  {slackStatus?.connected ? (
                    <div>
                      <div className="text-sm text-midnight mb-2 flex items-center gap-2">
                        <span className="w-2 h-2 rounded-full bg-success-text"></span>
                        <span className="font-medium">{slackStatus.channel}</span>
                      </div>
                      <button
                        onClick={handleSlackDisconnect}
                        disabled={slackLoading}
                        className="text-xs text-error-text hover:underline disabled:opacity-50"
                      >
                        {slackLoading ? 'Disconnecting...' : 'Disconnect'}
                      </button>
                    </div>
                  ) : (
                    <button
                      onClick={() => {
                        slackApi.connect();
                        setShowUserMenu(false);
                      }}
                      className="text-sm text-emerald hover:underline font-medium"
                    >
                      Connect Slack
                    </button>
                  )}
                </div>
                
                <button
                  onClick={() => {
                    logout();
                    setShowUserMenu(false);
                  }}
                  className="w-full flex items-center gap-2 px-4 py-2.5 text-sm text-midnight hover:bg-app-bg transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  Logout
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Compose Button */}
        <div className="px-4 py-4">
          <NavLink
            to="/compose"
            className="flex items-center justify-center gap-2 w-full px-4 py-2.5 bg-emerald-dark text-white rounded-lg font-medium hover:bg-emerald-darker transition-colors"
          >
            <Mail className="w-4 h-4" />
            Compose
          </NavLink>
        </div>

        {/* Navigation */}
        <nav className="flex-1 px-4 py-2">
          <NavLink
            to="/scheduled"
            className={({ isActive }) =>
              `flex items-center justify-between px-3 py-2.5 rounded-lg mb-1 transition-colors ${
                isActive
                  ? 'bg-nav-active text-emerald-dark'
                  : 'text-text-secondary hover:bg-app-bg'
              }`
            }
          >
            <div className="flex items-center gap-3">
              <Clock className="w-5 h-5" />
              <span className="text-sm font-medium">Scheduled</span>
            </div>
            {counts.scheduled > 0 && (
              <span className="px-2 py-0.5 bg-scheduled-bg text-scheduled-text rounded-pill text-xs font-medium">
                {counts.scheduled}
              </span>
            )}
          </NavLink>
          <NavLink
            to="/sent"
            className={({ isActive }) =>
              `flex items-center justify-between px-3 py-2.5 rounded-lg mb-1 transition-colors ${
                isActive
                  ? 'bg-nav-active text-emerald-dark'
                  : 'text-text-secondary hover:bg-app-bg'
              }`
            }
          >
            <div className="flex items-center gap-3">
              <SendIcon className="w-5 h-5" />
              <span className="text-sm font-medium">Sent</span>
            </div>
            {counts.sent > 0 && (
              <span className="px-2 py-0.5 bg-sent-bg text-sent-text rounded-pill text-xs font-medium">
                {counts.sent}
              </span>
            )}
          </NavLink>
        </nav>
      </aside>

      {/* Main Content */}
      <main className="flex-1 overflow-auto">
        <Outlet />
      </main>
    </div>
  );
}
