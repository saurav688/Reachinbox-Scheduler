import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import { emailApi, Email } from '../api/emails';
import DOMPurify from 'dompurify';

export function EmailDetail() {
  const { id } = useParams<{ id: string }>();
  const [email, setEmail] = useState<Email | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    if (!id) return;
    emailApi
      .getById(id)
      .then(setEmail)
      .catch(console.error)
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) {
    return <div className="p-8 text-center text-text-muted">Loading...</div>;
  }

  if (!email) {
    return <div className="p-8 text-center text-text-muted">Email not found</div>;
  }

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-4 mb-6">
        <button onClick={() => navigate(-1)} className="p-2 hover:bg-muted-bg rounded-full">
          <ArrowLeft size={20} />
        </button>
        <h1 className="text-xl font-medium">{email.subject}</h1>
      </div>

      <div className="bg-white rounded-card p-6">
        <div className="mb-4 pb-4 border-b border-border">
          <div className="text-sm text-text-muted mb-2">From: {email.senderEmail}</div>
          <div className="text-sm text-text-muted mb-2">To: {email.recipient}</div>
          <div className="text-sm text-text-muted mb-2">
            Scheduled: {new Date(email.scheduledAt).toLocaleString()}
          </div>
          {email.sentAt && (
            <div className="text-sm text-text-muted">Sent: {new Date(email.sentAt).toLocaleString()}</div>
          )}
        </div>
        <div className="prose max-w-none" dangerouslySetInnerHTML={{ __html: DOMPurify.sanitize(email.body || '') }} />
      </div>
    </div>
  );
}
