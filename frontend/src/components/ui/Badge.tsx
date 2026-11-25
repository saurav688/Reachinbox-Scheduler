/**
 * Reusable Status Badge Component
 */
import { ReactNode } from 'react';

interface BadgeProps {
  variant: 'scheduled' | 'sent' | 'processing' | 'failed' | 'rate_limited';
  children: ReactNode;
  className?: string;
}

export function Badge({ variant, children, className = '' }: BadgeProps) {
  const variantStyles = {
    scheduled: 'bg-scheduled-bg text-scheduled-text',
    sent: 'bg-sent-bg text-sent-text',
    processing: 'bg-info-bg text-info-text',
    failed: 'bg-error-bg text-error-text',
    rate_limited: 'bg-rate-limited-bg text-rate-limited-text',
  };

  return (
    <span
      className={`inline-flex items-center px-2.5 py-0.5 rounded-pill text-xs font-medium ${variantStyles[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
