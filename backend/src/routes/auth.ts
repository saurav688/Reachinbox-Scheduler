/**
 * Authentication routes - Google OAuth
 */
import { Router } from 'express';
import { passport } from '../config/passport.js';
import { env } from '../config/env.js';

const router = Router();

/**
 * GET /auth/google
 * Initiate Google OAuth flow
 */
router.get(
  '/google',
  passport.authenticate('google', {
    scope: ['profile', 'email'],
  }),
);

/**
 * GET /auth/google/callback
 * Google OAuth callback
 */
router.get(
  '/google/callback',
  passport.authenticate('google', {
    failureRedirect: `${env.FRONTEND_URL}/login?error=auth_failed`,
  }),
  (_req, res) => {
    // Successful authentication, redirect to frontend dashboard
    res.redirect(`${env.FRONTEND_URL}/`);
  },
);

/**
 * GET /auth/me
 * Get current authenticated user
 */
router.get('/me', (req, res) => {
  if (!req.isAuthenticated() || !req.user) {
    return res.status(401).json({ error: 'Not authenticated' });
  }

  return res.json({
    user: {
      id: req.user.id,
      name: req.user.name,
      email: req.user.email,
      avatar: req.user.avatar,
    },
  });
});

/**
 * POST /auth/logout
 * Logout current user
 */
router.post('/logout', (req, res) => {
  req.logout((err) => {
    if (err) {
      return res.status(500).json({ error: 'Logout failed' });
    }
    
    return req.session.destroy((destroyErr) => {
      if (destroyErr) {
        return res.status(500).json({ error: 'Session destruction failed' });
      }
      return res.json({ success: true });
    });
  });
});

export default router;
