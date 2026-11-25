import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, RefreshCw, Clock } from 'lucide-react';
import { emailApi, Email } from '../api/emails';
import { getEmailPreview } from '../utils/htmlToText';

export function Scheduled() {
  const [emails, setEmails] = useState<Email[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const navigate = useNavigate();

  // Debounce search query
  useEffect(() => {
    const timer = setTimeout(() => setDebouncedQuery(searchQuery), 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const fetchEmails = async () => {
    try {
      setLoading(true);
      if (debouncedQuery) {
        // Use Elasticsearch search with multi-status filter
        const response = await emailApi.search({
          q: debouncedQuery,
          limit: 50,
        });
        // Filter for scheduled and rate_limited on client side since backend doesn't support multi-status
        setEmails(response.emails.filter((e: Email) => e.status === 'scheduled' || e.status === 'rate_limited'));
      } else {
        // Use regular list API - no status filter to get all emails, then filter client-side
        const response = await emailApi.list({ limit: 50 });
        setEmails(response.emails.filter((e: Email) => e.status === 'scheduled' || e.status === 'rate_limited'));
      }
    } catch (error) {
      console.error('Failed to fetch emails:', error);
      setEmails([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchEmails();
    
    // Auto-refresh every 10 seconds
    const interval = setInterval(fetchEmails, 10000);
    return () => clearInterval(interval);
  }, [debouncedQuery]);

  return (
    <div className="p-6">
      <div className="flex items-center gap-4 mb-6">
        <div className="flex-1 relative">
          <label htmlFor="search-scheduled" className="sr-only">Search emails</label>
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-text-muted" size={18} />
          <input
            id="search-scheduled"
            type="text"
            placeholder="Search emails..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-12 pr-4 py-2.5 bg-muted-bg border-0 rounded-pill text-sm"
          />
        </div>
        <button
          onClick={fetchEmails}
          className="p-2.5 hover:bg-muted-bg rounded-full transition-colors"
          title="Refresh"
          aria-label="Refresh emails"
        >
          <RefreshCw size={18} className="text-text-muted" />
        </button>
      </div>

      <div className="bg-white rounded-card">
        {loading ? (
          <div className="p-8 text-center text-text-muted">Loading...</div>
        ) : emails.length === 0 ? (
          <div className="p-12 text-center">
            <Clock size={48} className="mx-auto text-text-muted mb-4" />
            <p className="text-text-muted">{searchQuery ? 'No emails found' : 'No scheduled emails'}</p>
          </div>
        ) : (
          <div>
            {emails.map((email, index) => (
              <div
                key={email.id}
                onClick={() => navigate(`/email/${email.id}`)}
                className={`p-4 hover:bg-muted-bg cursor-pointer transition-colors ${
                  index !== 0 ? 'border-t border-border' : ''
                }`}
              >
                <div className="flex items-start justify-between">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-sm text-text-muted">To:</span>
                      <span className="text-sm text-text font-medium">{email.recipient}</span>
                      {email.status === 'rate_limited' ? (
                        <span className="px-2 py-0.5 bg-orange-100 text-orange-700 rounded-pill text-xs font-medium">
                          Rate Limited
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 bg-badge-scheduled-bg text-badge-scheduled-text rounded-pill text-xs font-medium flex items-center gap-1">
                          <Clock size={12} />
                          Scheduled
                        </span>
                      )}
                    </div>
                    <div className="text-sm font-medium text-text mb-1">{email.subject}</div>
                    <div className="text-sm text-text-muted truncate">
                      {getEmailPreview(email.bodyPreview || email.body || '')}
                    </div>
                    <div className="text-xs text-text-muted mt-1">
                      {new Date(email.scheduledAt).toLocaleString()}
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
