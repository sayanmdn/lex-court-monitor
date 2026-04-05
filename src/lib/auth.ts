import NextAuth from 'next-auth';
import { PrismaAdapter } from '@auth/prisma-adapter';
import Credentials from 'next-auth/providers/credentials';
import { prisma } from '@/lib/prisma';
import { z } from 'zod';

export const { handlers, signIn, signOut, auth } = NextAuth({
  adapter: PrismaAdapter(prisma),
  session: { strategy: 'jwt' },
  pages: {
    signIn: '/login',
  },
  providers: [
    Credentials({
      name: 'Phone OTP',
      credentials: {
        phone: { label: 'Phone', type: 'tel' },
        otp: { label: 'OTP', type: 'text' },
      },
      async authorize(credentials) {
        const phone = typeof credentials?.phone === 'string' ? credentials.phone.trim() : '';
        const otp = typeof credentials?.otp === 'string' ? credentials.otp : '';

        if (phone.length < 10) return null;

        // Static admin bypass — checked server-side only, never exposed to FE
        const adminPhone = process.env.STATIC_ADMIN_PHONE;
        const adminPassword = process.env.STATIC_ADMIN_PASSWORD;
        // Normalize both sides to bare 10-digit Indian number for comparison
        const normalize = (p: string) => p.replace(/^\+?91/, '').replace(/\D/g, '');
        if (adminPhone && adminPassword && normalize(phone) === normalize(adminPhone)) {
          if (otp !== adminPassword) return null;
          const user = await prisma.user.upsert({
            where: { phone },
            update: {},
            create: { phone },
          });
          return { id: user.id, name: user.name, email: user.email ?? undefined, phone: user.phone };
        }

        // Normal OTP flow
        const parsed = z
          .object({ phone: z.string().min(10), otp: z.string().length(6) })
          .safeParse({ phone, otp });

        if (!parsed.success) return null;

        const stored = await prisma.otpToken.findUnique({
          where: { phone: parsed.data.phone },
        });

        if (!stored || stored.expiresAt < new Date() || stored.otp !== parsed.data.otp) return null;

        // OTP is correct — delete it (single-use)
        await prisma.otpToken.delete({ where: { phone: parsed.data.phone } });

        // Upsert user
        const user = await prisma.user.upsert({
          where: { phone: parsed.data.phone },
          update: {},
          create: { phone: parsed.data.phone },
        });

        return {
          id: user.id,
          name: user.name,
          email: user.email ?? undefined,
          phone: user.phone,
        };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id;
        token.phone = (user as { phone?: string }).phone;
      }
      return token;
    },
    session({ session, token }) {
      if (token && session.user) {
        session.user.id = token.id as string;
        (session.user as { phone?: string }).phone = token.phone as string;
      }
      return session;
    },
  },
});
