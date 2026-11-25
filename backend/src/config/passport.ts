/**
 * Passport Google OAuth 2.0 configuration
 */
import passport from 'passport';
import { Strategy as GoogleStrategy, Profile, VerifyCallback } from 'passport-google-oauth20';
import { env } from './env.js';
import { prisma } from './db.js';

passport.use(
  new GoogleStrategy(
    {
      clientID: env.GOOGLE_CLIENT_ID,
      clientSecret: env.GOOGLE_CLIENT_SECRET,
      callbackURL: env.GOOGLE_CALLBACK_URL,
    },
    async (
      _accessToken: string,
      _refreshToken: string,
      profile: Profile,
      done: VerifyCallback,
    ) => {
      try {
        // Extract profile data
        const googleId = profile.id;
        const email = profile.emails?.[0]?.value;
        const name = profile.displayName || email || 'Unknown';
        const avatar = profile.photos?.[0]?.value;

        if (!email) {
          return done(new Error('No email found in Google profile'), undefined);
        }

        // Find or create user
        let user = await prisma.user.findUnique({
          where: { googleId },
        });

        if (!user) {
          // Create new user
          user = await prisma.user.create({
            data: {
              googleId,
              email,
              name,
              avatar: avatar || null,
            },
          });
          console.log(`✅ Created new user: ${email}`);
        } else {
          // Update existing user (name or avatar may have changed)
          user = await prisma.user.update({
            where: { id: user.id },
            data: {
              name,
              avatar: avatar || user.avatar,
            },
          });
        }

        return done(null, user);
      } catch (error) {
        console.error('OAuth error:', error);
        return done(error as Error, undefined);
      }
    },
  ),
);

// Serialize user to session
passport.serializeUser((user: any, done) => {
  done(null, user.id);
});

// Deserialize user from session
passport.deserializeUser(async (id: string, done) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id },
    });
    done(null, user);
  } catch (error) {
    done(error, null);
  }
});

export { passport };
