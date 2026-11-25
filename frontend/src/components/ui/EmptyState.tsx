/**
 * Reusable Empty State Component
 */
import { ReactNode } from 'react';
import { LucideIcon } from 'lucide-react';

interface EmptyStateProps {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: ReactNode;
}

export function EmptyState({ icon: Icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4">
      <div className="w-12 h-12 rounded-full bg-app-bg flex items-center justify-center mb-4">
        <Icon className="w-6 h-6 text-text-muted" />
      </div>
      <h3 className="text-base font-medium text-midnight mb-1">{title}</h3>
      {description && (
        <p className="text-sm text-text-secondary mb-4 text-center max-w-md">
          {description}
        </p>
      )}
      {action}
    </div>
  );
}
