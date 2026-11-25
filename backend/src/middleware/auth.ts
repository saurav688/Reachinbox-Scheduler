/**
 * Authentication middleware
 */
import { Request, Response, NextFunction } from 'express';

export interface AuthenticatedUser {
  id: string;
  googleId: string;
  name: string;
  email: string;
  avatar: string | null;
  createdAt: Date;
}

// Extend Express Request to include user
declare global {
  namespace Express {
    interface User extends AuthenticatedUser {}
  }
}

/**
 * Middleware to require authentication
 */
export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  if (req.isAuthenticated()) {
    return next();
  }
  
  res.status(401).json({ error: 'Authentication required' });
}

/**
 * Middleware to optionally attach user if authenticated
 */
export function optionalAuth(_req: Request, _res: Response, next: NextFunction): void {
  next();
}
