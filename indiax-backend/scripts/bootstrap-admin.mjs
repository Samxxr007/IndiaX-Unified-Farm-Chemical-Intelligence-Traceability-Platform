// Run from a trusted host against the intended database. Never grant by email alone.
import 'dotenv/config';
import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { randomBytes } from 'node:crypto';
import { z } from 'zod';
const db = new PrismaClient();
try {
  const email = z.string().email().parse(process.argv[2]);
  const password = randomBytes(30).toString('base64url');
  const passwordHash = await bcrypt.hash(password, 12);
  await db.$transaction(
    async (tx) => {
      if (await tx.user.count({ where: { role: 'ADMIN' } }))
        throw Error('An administrator already exists.');
      await tx.user.create({
        data: {
          email,
          role: 'ADMIN',
          fullName: 'IndiaX administrator',
          passwordHash,
        },
      });
    },
    { isolationLevel: 'Serializable' },
  );
  console.log('Save this password now. It is displayed once.');
  console.log(password);
} finally {
  await db.$disconnect();
}
