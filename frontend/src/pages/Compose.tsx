import { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, Clock, Upload, X, Check, Plus } from 'lucide-react';
import { senderApi, Sender } from '../api/senders';
import { emailApi } from '../api/emails';
import Papa from 'papaparse';
import { useEditor, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

export function Compose() {
  const [senders, setSenders] = useState<Sender[]>([]);
  const [sendersLoading, setSendersLoading] = useState(true);
  const [sendersError, setSendersError] = useState('');
  const [selectedSender, setSelectedSender] = useState('');
  const [recipients, setRecipients] = useState<string[]>([]);
  const [recipientInput, setRecipientInput] = useState('');
  const [subject, setSubject] = useState('');
  const [delay, setDelay] = useState(1000);
  const [hourlyLimit, setHourlyLimit] = useState(50);
  const [showSchedulePopover, setShowSchedulePopover] = useState(false);
  const [tempDate, setTempDate] = useState('');
  const [tempTime, setTempTime] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [validationErrors, setValidationErrors] = useState<Record<string, string>>({});
  const navigate = useNavigate();
  const scheduleButtonRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  // TipTap editor
  const editor = useEditor({
    extensions: [StarterKit],
    content: '',
    editorProps: {
      attributes: {
        class: 'prose prose-sm max-w-none focus:outline-none min-h-[200px] p-4',
      },
    },
  });

  useEffect(() => {
    setSendersLoading(true);
    setSendersError('');
    senderApi
      .list()
      .then((data) => {
        setSenders(data);
        if (data.length === 0) {
          setSendersError('No SMTP sender accounts configured. Contact administrator to set up sender accounts.');
        }
      })
      .catch((err) => {
        console.error('Failed to load senders:', err);
        setSendersError('Failed to load sender accounts. Please refresh the page.');
      })
      .finally(() => {
        setSendersLoading(false);
      });
  }, []);

  // Close popover when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (
        showSchedulePopover &&
        popoverRef.current &&
        !popoverRef.current.contains(event.target as Node) &&
        scheduleButtonRef.current &&
        !scheduleButtonRef.current.contains(event.target as Node)
      ) {
        setShowSchedulePopover(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [showSchedulePopover]);

  // Initialize temp date/time when popover opens
  useEffect(() => {
    if (showSchedulePopover) {
      // Default to tomorrow 10:00 AM
      const tomorrow = new Date();
      tomorrow.setDate(tomorrow.getDate() + 1);
      tomorrow.setHours(10, 0, 0, 0);
      const year = tomorrow.getFullYear();
      const month = String(tomorrow.getMonth() + 1).padStart(2, '0');
      const day = String(tomorrow.getDate()).padStart(2, '0');
      setTempDate(`${year}-${month}-${day}`);
      setTempTime('10:00');
    }
  }, [showSchedulePopover]);

  const addRecipient = (email: string) => {
    const trimmed = email.trim().toLowerCase();
    if (!trimmed) return;

    // Validate email format
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setValidationErrors((prev) => ({
        ...prev,
        recipientInput: `Invalid email: ${trimmed}`,
      }));
      return;
    }

    // Check for duplicates
    if (recipients.includes(trimmed)) {
      setValidationErrors((prev) => ({
        ...prev,
        recipientInput: `Email already added: ${trimmed}`,
      }));
      return;
    }

    // Add recipient
    setRecipients([...recipients, trimmed]);
    setRecipientInput('');
    
    // Clear any recipient errors
    setValidationErrors((prev) => {
      const { recipients: _, recipientInput: __, ...rest } = prev;
      return rest;
    });
  };

  const handleAddRecipient = () => {
    const input = recipientInput.trim();
    if (!input) return;

    // Handle comma-separated emails
    if (input.includes(',')) {
      const emails = input
        .split(',')
        .map((email) => email.trim().toLowerCase())
        .filter((email) => email.length > 0);

      let addedCount = 0;
      let invalidEmails: string[] = [];
      let duplicateEmails: string[] = [];

      emails.forEach((email) => {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
          invalidEmails.push(email);
        } else if (recipients.includes(email)) {
          duplicateEmails.push(email);
        } else {
          setRecipients((prev) => [...prev, email]);
          addedCount++;
        }
      });

      setRecipientInput('');

      // Show errors if any
      if (invalidEmails.length > 0 || duplicateEmails.length > 0) {
        let errorMsg = '';
        if (invalidEmails.length > 0) {
          errorMsg += `Invalid: ${invalidEmails.join(', ')}`;
        }
        if (duplicateEmails.length > 0) {
          if (errorMsg) errorMsg += '. ';
          errorMsg += `Already added: ${duplicateEmails.join(', ')}`;
        }
        setValidationErrors((prev) => ({
          ...prev,
          recipientInput: errorMsg,
        }));
      } else {
        // Clear errors if all successful
        setValidationErrors((prev) => {
          const { recipients: _, recipientInput: __, ...rest } = prev;
          return rest;
        });
      }
    } else {
      // Single email
      addRecipient(input);
    }
  };

  const handleRecipientInputKeyPress = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') {
      e.preventDefault(); // Prevent form submission
      handleAddRecipient();
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (file.name.endsWith('.csv')) {
        Papa.parse(text, {
          header: true,
          complete: (results) => {
            const emails = results.data
              .map((row: any) => row.email || row.Email || Object.values(row)[0])
              .filter((email: any) => typeof email === 'string' && email.includes('@'))
              .map((e: string) => e.trim().toLowerCase());
            setRecipients(Array.from(new Set([...recipients, ...emails])));
            setValidationErrors((prev) => {
              const { recipients, ...rest } = prev;
              return rest;
            });
          },
        });
      } else {
        const emails = text
          .split(/[\n,;]/)
          .map((e) => e.trim().toLowerCase())
          .filter((e) => e && e.includes('@'));
        setRecipients(Array.from(new Set([...recipients, ...emails])));
        setValidationErrors((prev) => {
          const { recipients, ...rest } = prev;
          return rest;
        });
      }
    };
    reader.readAsText(file);
  };

  const handleSchedulePreset = async (preset: string) => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    
    if (preset === 'Tomorrow 10:00 AM') {
      tomorrow.setHours(10, 0, 0, 0);
    } else if (preset === 'Tomorrow 11:00 AM') {
      tomorrow.setHours(11, 0, 0, 0);
    } else if (preset === 'Tomorrow 3:00 PM') {
      tomorrow.setHours(15, 0, 0, 0);
    }

    setShowSchedulePopover(false);
    await submitScheduling(tomorrow);
  };

  const handleScheduleDone = async () => {
    if (!tempDate || !tempTime) {
      setError('Please select both date and time');
      return;
    }

    const selectedDateTime = new Date(`${tempDate}T${tempTime}`);
    
    if (isNaN(selectedDateTime.getTime())) {
      setError('Invalid date or time selected');
      return;
    }

    if (selectedDateTime <= new Date()) {
      setError('Schedule time must be in the future');
      return;
    }

    // Close popover
    setShowSchedulePopover(false);
    
    // Submit immediately with the selected time
    await submitScheduling(selectedDateTime);
  };

  const handleScheduleCancel = () => {
    setShowSchedulePopover(false);
  };

  const submitScheduling = async (scheduleTime: Date) => {
    // Clear previous errors
    setError('');

    // Validate all fields
    const errors: Record<string, string> = {};

    if (!selectedSender) {
      errors.sender = 'Please select a sender';
    }

    if (recipients.length === 0) {
      errors.recipients = 'Please add at least one recipient';
    }

    if (!subject.trim()) {
      errors.subject = 'Please enter a subject';
    }

    const editorContent = editor?.getText() || '';
    if (!editorContent.trim()) {
      errors.body = 'Please enter a message';
    }

    if (!scheduleTime) {
      errors.schedule = 'Please select a schedule time';
    } else if (scheduleTime <= new Date()) {
      errors.schedule = 'Schedule time must be in the future';
    }

    if (Object.keys(errors).length > 0) {
      setValidationErrors(errors);
      setError('Please fix the validation errors');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }

    // Clear validation errors
    setValidationErrors({});

    if (submitting) {
      return;
    }

    const bodyHtml = editor?.getHTML() || '';

    const payload = {
      senderId: selectedSender,
      recipients,
      subject,
      body: bodyHtml,
      scheduledStart: scheduleTime.toISOString(),
      delayBetweenEmails: delay,
      hourlyLimit,
    };

    try {
      setSubmitting(true);
      await emailApi.schedule(payload);
      navigate('/scheduled');
    } catch (err: any) {
      const errorMessage = err?.message || err?.toString() || 'Failed to schedule emails';
      setError(errorMessage);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="p-6 max-w-4xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-4">
          <button onClick={() => navigate(-1)} className="p-2 hover:bg-muted-bg rounded-full transition">
            <ArrowLeft size={20} className="text-text" />
          </button>
          <h1 className="text-xl font-medium text-text">Compose New Email</h1>
        </div>
        <div className="relative">
          <button
            ref={scheduleButtonRef}
            onClick={() => setShowSchedulePopover(!showSchedulePopover)}
            className="px-4 py-2 border-2 border-primary text-primary rounded-pill font-medium transition flex items-center gap-2 hover:bg-primary-soft"
          >
            <Clock size={18} />
            Send Later
          </button>

          {showSchedulePopover && (
            <div
              ref={popoverRef}
              className="absolute right-0 top-full mt-2 w-80 bg-white rounded-card shadow-lg border border-border z-50 p-4"
            >
              <h3 className="text-sm font-medium text-text mb-3">Schedule Send</h3>
              
              <div className="space-y-3 mb-4">
                <div>
                  <label htmlFor="schedule-date" className="block text-xs text-text-muted mb-1">Date</label>
                  <input
                    id="schedule-date"
                    type="date"
                    value={tempDate}
                    onChange={(e) => setTempDate(e.target.value)}
                    className="w-full px-3 py-2 bg-muted-bg border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                  />
                </div>
                <div>
                  <label htmlFor="schedule-time" className="block text-xs text-text-muted mb-1">Time</label>
                  <input
                    id="schedule-time"
                    type="time"
                    value={tempTime}
                    onChange={(e) => setTempTime(e.target.value)}
                    className="w-full px-3 py-2 bg-muted-bg border border-gray-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent"
                  />
                </div>
              </div>

              <div className="space-y-1 mb-4">
                <div className="text-xs text-text-muted uppercase font-medium mb-2">Quick Select</div>
                {['Tomorrow 10:00 AM', 'Tomorrow 11:00 AM', 'Tomorrow 3:00 PM'].map((preset) => (
                  <button
                    key={preset}
                    onClick={() => handleSchedulePreset(preset)}
                    className="block w-full text-left px-3 py-2 hover:bg-muted-bg rounded text-sm text-text transition"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-border">
                <button
                  onClick={handleScheduleCancel}
                  disabled={submitting}
                  className="px-4 py-2 text-sm text-text-muted hover:text-text transition disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  onClick={handleScheduleDone}
                  disabled={submitting}
                  className="px-4 py-2 text-sm border-2 border-primary text-primary rounded-pill hover:bg-primary-soft transition font-medium disabled:opacity-50 flex items-center gap-2"
                >
                  {submitting ? (
                    <>
                      <div className="w-3 h-3 border-2 border-primary/30 border-t-primary rounded-full animate-spin"></div>
                      Scheduling {recipients.length}...
                    </>
                  ) : (
                    <>
                      <Check size={16} />
                      Schedule {recipients.length} Email{recipients.length !== 1 ? 's' : ''}
                    </>
                  )}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {error && (
        <div className="mb-4 p-4 bg-badge-failed-bg text-badge-failed-text rounded-lg text-sm flex items-start gap-2 border-2 border-badge-failed-text">
          <X size={18} className="flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <div className="font-medium mb-1">Error</div>
            <div>{error}</div>
          </div>
        </div>
      )}

      {Object.keys(validationErrors).length > 0 && (
        <div className="mb-4 p-4 bg-badge-scheduled-bg text-badge-scheduled-text rounded-lg text-sm border-2 border-badge-scheduled-text">
          <div className="font-medium mb-2">Please fix the following errors:</div>
          <ul className="list-disc list-inside space-y-1">
            {Object.entries(validationErrors).map(([field, message]) => (
              message && <li key={field}>{message}</li>
            ))}
          </ul>
        </div>
      )}

      {validationErrors.schedule && (
        <div className="mb-4 p-3 bg-badge-scheduled-bg text-badge-scheduled-text rounded-lg text-sm font-medium">
          ⚠️ {validationErrors.schedule}
        </div>
      )}

      <div className="bg-white rounded-card border border-border p-6 space-y-5">
        <div>
          <label htmlFor="sender-select" className="block text-sm font-medium text-text mb-2">From</label>
          {sendersLoading ? (
            <div className="w-full px-4 py-2.5 bg-muted-bg rounded-lg text-text-muted">Loading senders...</div>
          ) : sendersError ? (
            <div className="space-y-2">
              <div className="w-full px-4 py-2.5 bg-badge-failed-bg text-badge-failed-text rounded-lg text-sm">
                {sendersError}
              </div>
              <button
                onClick={() => window.location.reload()}
                className="text-sm text-primary hover:underline"
              >
                Retry
              </button>
            </div>
          ) : (
            <>
              <select
                id="sender-select"
                value={selectedSender}
                onChange={(e) => {
                  setSelectedSender(e.target.value);
                  setValidationErrors((prev) => {
                    const { sender, ...rest } = prev;
                    return rest;
                  });
                }}
                className={`w-full px-4 py-2.5 bg-muted-bg border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition ${
                  validationErrors.sender ? 'border-badge-failed-text' : 'border-gray-300'
                }`}
                disabled={senders.length === 0}
              >
                <option value="">
                  {senders.length === 0 ? 'No senders available' : 'Select sender'}
                </option>
                {senders.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.email}
                  </option>
                ))}
              </select>
              {validationErrors.sender && (
                <div className="mt-1 text-xs text-badge-failed-text">{validationErrors.sender}</div>
              )}
            </>
          )}
        </div>

        <div>
          <label className="block text-sm font-medium text-text mb-2">To</label>
          <div className="flex gap-2 mb-2 flex-wrap">
            {recipients.map((email, i) => (
              <span
                key={i}
                className="px-3 py-1 bg-primary-soft text-primary rounded-pill text-sm font-medium flex items-center gap-1 border border-primary/20"
              >
                {email}
                <button
                  onClick={() => setRecipients(recipients.filter((_, idx) => idx !== i))}
                  className="ml-1 hover:text-primary/70 transition"
                >
                  <X size={14} />
                </button>
              </span>
            ))}
          </div>
          {recipients.length > 0 && (
            <div className="text-xs text-text-muted mb-2">
              {recipients.length} recipient{recipients.length !== 1 ? 's' : ''}
            </div>
          )}
          <div className="flex gap-2">
            <div className="flex-1">
              <input
                id="recipient-input"
                type="email"
                value={recipientInput}
                onChange={(e) => {
                  setRecipientInput(e.target.value);
                  // Clear input-specific error when typing
                  if (validationErrors.recipientInput) {
                    setValidationErrors((prev) => {
                      const { recipientInput, ...rest } = prev;
                      return rest;
                    });
                  }
                }}
                onKeyPress={handleRecipientInputKeyPress}
                placeholder="Enter email and press Enter"
                className={`w-full px-4 py-2.5 bg-muted-bg border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition ${
                  validationErrors.recipientInput
                    ? 'border-badge-failed-text'
                    : validationErrors.recipients
                    ? 'border-badge-failed-text'
                    : 'border-gray-300'
                }`}
                aria-label="Add recipient email"
              />
              {validationErrors.recipientInput && (
                <div className="mt-1 text-xs text-badge-failed-text">{validationErrors.recipientInput}</div>
              )}
            </div>
            <button
              type="button"
              onClick={handleAddRecipient}
              disabled={!recipientInput.trim()}
              className="px-4 py-2.5 font-medium text-sm flex items-center gap-2 transition"
              style={{
                backgroundColor: !recipientInput.trim() ? '#D1D5DB' : '#059669',
                color: !recipientInput.trim() ? '#6B7280' : '#FFFFFF',
                borderRadius: '8px',
                cursor: !recipientInput.trim() ? 'not-allowed' : 'pointer',
              }}
              onMouseEnter={(e) => {
                if (recipientInput.trim()) {
                  e.currentTarget.style.backgroundColor = '#047857';
                }
              }}
              onMouseLeave={(e) => {
                if (recipientInput.trim()) {
                  e.currentTarget.style.backgroundColor = '#059669';
                }
              }}
              aria-label="Add recipient"
            >
              <Plus size={18} />
              <span>Add</span>
            </button>
            <label htmlFor="file-upload" className="px-4 py-2.5 bg-muted-bg border border-gray-300 rounded-lg cursor-pointer hover:bg-opacity-80 flex items-center gap-2 transition font-medium text-sm">
              <Upload size={18} />
              <span>Upload CSV</span>
              <input
                id="file-upload"
                type="file"
                accept=".csv,.txt"
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
          {validationErrors.recipients && (
            <div className="mt-1 text-xs text-badge-failed-text">{validationErrors.recipients}</div>
          )}
        </div>

        <div>
          <label htmlFor="subject-input" className="block text-sm font-medium text-text mb-2">Subject</label>
          <input
            id="subject-input"
            type="text"
            value={subject}
            onChange={(e) => {
              setSubject(e.target.value);
              setValidationErrors((prev) => {
                const { subject, ...rest } = prev;
                return rest;
              });
            }}
            placeholder="Email subject"
            className={`w-full px-4 py-2.5 bg-muted-bg border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition ${
              validationErrors.subject ? 'border-badge-failed-text' : 'border-gray-300'
            }`}
          />
          {validationErrors.subject && (
            <div className="mt-1 text-xs text-badge-failed-text">{validationErrors.subject}</div>
          )}
        </div>

        <div className="flex gap-4">
          <div className="flex-1">
            <label htmlFor="delay-input" className="block text-sm font-medium text-text mb-2">Delay Between Emails (ms)</label>
            <input
              id="delay-input"
              type="number"
              value={delay}
              onChange={(e) => setDelay(Number(e.target.value))}
              min="0"
              className="w-full px-4 py-2.5 bg-muted-bg border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
            />
          </div>
          <div className="flex-1">
            <label htmlFor="hourly-limit-input" className="block text-sm font-medium text-text mb-2">Hourly Limit</label>
            <input
              id="hourly-limit-input"
              type="number"
              value={hourlyLimit}
              onChange={(e) => setHourlyLimit(Number(e.target.value))}
              min="1"
              className="w-full px-4 py-2.5 bg-muted-bg border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent transition"
            />
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-text mb-2">Message</label>
          <div
            className={`bg-muted-bg border rounded-lg overflow-hidden focus-within:ring-2 focus-within:ring-primary focus-within:border-transparent transition ${
              validationErrors.body ? 'border-badge-failed-text' : 'border-gray-300'
            }`}
          >
            <EditorContent editor={editor} />
          </div>
          {validationErrors.body && (
            <div className="mt-1 text-xs text-badge-failed-text">{validationErrors.body}</div>
          )}
        </div>
      </div>
    </div>
  );
}
