/**
 * Reusable Input Component
 */
import { InputHTMLAttributes, forwardRef } from 'react';

interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
}

export const Input = forwardRef<HTMLInputElement, InputProps>(
  ({ label, error, className = '', ...props }, ref) => {
    return (
      <div className="w-full">
        {label && (
          <label className="block text-sm font-medium text-midnight mb-1.5">
            {label}
          </label>
        )}
        <input
          ref={ref}
          className={`w-full px-3 py-2 bg-surface border border-border rounded-lg text-base text-midnight placeholder-text-muted focus:outline-none focus:ring-2 focus:ring-emerald focus:border-transparent transition-all ${
            error ? 'border-error-text' : ''
          } ${className}`}
          {...props}
        />
        {error && (
          <p className="mt-1 text-xs text-error-text">{error}</p>
        )}
      </div>
    );
  }
);

Input.displayName = 'Input';
