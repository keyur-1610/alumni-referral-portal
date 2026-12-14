import type { Adapter, AdapterUser } from "next-auth/adapters";
import type { User } from "@/generated/prisma/client";
import type { DbClient } from "@/lib/db";
import { consumeRateLimit, RATE_LIMITS, resetRateLimit } from "@/lib/rate-limit";

function toAdapterUser(user: User): AdapterUser {
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    emailVerified: user.emailVerifiedAt,
    role: user.role,
  };
}

export function loginAttemptsKey(identifier: string): string {
  return `login-code-attempts:${identifier.trim().toLowerCase()}`;
}

/**
 * Auth.js adapter over our snake_case tables. Only the methods the email
 * provider with database sessions needs. Soft-deleted users get no session.
 */
export function createAuthAdapter(client: DbClient, adminEmails: readonly string[]): Adapter {
  return {
    async createUser({ email, name, emailVerified }) {
      const normalized = email.trim().toLowerCase();
      const user = await client.user.create({
        data: {
          email: normalized,
          name: name ?? null,
          emailVerifiedAt: emailVerified,
          role: adminEmails.includes(normalized) ? "ADMIN" : null,
        },
      });
      return toAdapterUser(user);
    },

    async getUser(id) {
      const user = await client.user.findFirst({ where: { id, deletedAt: null } });
      return user ? toAdapterUser(user) : null;
    },

    async getUserByEmail(email) {
      const user = await client.user.findUnique({ where: { email: email.trim().toLowerCase() } });
      return user ? toAdapterUser(user) : null;
    },

    async getUserByAccount() {
      return null; // No OAuth accounts in this app.
    },

    async updateUser({ id, name, emailVerified }) {
      const user = await client.user.update({
        where: { id },
        data: {
          ...(name !== undefined && { name }),
          ...(emailVerified !== undefined && { emailVerifiedAt: emailVerified }),
        },
      });
      return toAdapterUser(user);
    },

    async createSession({ sessionToken, userId, expires }) {
      await client.session.create({ data: { sessionToken, userId, expires } });
      return { sessionToken, userId, expires };
    },

    async getSessionAndUser(sessionToken) {
      const session = await client.session.findUnique({
        where: { sessionToken },
        include: { user: true },
      });
      if (!session || session.user.deletedAt) return null;
      return {
        session: {
          sessionToken: session.sessionToken,
          userId: session.userId,
          expires: session.expires,
        },
        user: toAdapterUser(session.user),
      };
    },

    async updateSession({ sessionToken, expires }) {
      const result = await client.session.updateMany({
        where: { sessionToken },
        data: { ...(expires && { expires }) },
      });
      if (result.count === 0) return null;
      const session = await client.session.findUnique({ where: { sessionToken } });
      return session
        ? { sessionToken: session.sessionToken, userId: session.userId, expires: session.expires }
        : null;
    },

    async deleteSession(sessionToken) {
      await client.session.deleteMany({ where: { sessionToken } });
    },

    async createVerificationToken({ identifier, token, expires }) {
      const normalized = identifier.trim().toLowerCase();
      // Only the newest code works: requesting a new code cancels older ones.
      await client.$transaction([
        client.verificationToken.deleteMany({ where: { identifier: normalized } }),
        client.verificationToken.create({ data: { identifier: normalized, token, expires } }),
      ]);
      return { identifier: normalized, token, expires };
    },

    /**
     * Called once per sign-in attempt. Every attempt is counted *before* the
     * code is checked, so parallel guesses cannot get past the limit.
     * After too many attempts, outstanding codes for the address are cancelled.
     */
    async useVerificationToken({ identifier, token }) {
      if (!identifier) return null;
      const normalized = identifier.trim().toLowerCase();
      const key = loginAttemptsKey(normalized);

      const attempt = await consumeRateLimit(key, RATE_LIMITS.loginCodeAttempts, client);
      if (!attempt.allowed) {
        await client.verificationToken.deleteMany({ where: { identifier: normalized } });
        return null;
      }

      const found = await client.verificationToken.findUnique({ where: { token } });
      if (!found || found.identifier !== normalized) return null;

      // deleteMany makes the code single-use even if two requests race.
      const deleted = await client.verificationToken.deleteMany({
        where: { identifier: normalized, token },
      });
      if (deleted.count !== 1) return null;

      await resetRateLimit(key, client);
      return { identifier: found.identifier, token: found.token, expires: found.expires };
    },
  };
}
