/**
 * Database Seed Script
 * Creates the default Admin user
 * Run: npm run db:seed
 */

import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('');
  console.log('🌱 Seeding database...');
  console.log('');

  // Check if admin already exists
  const existingAdmin = await prisma.user.findUnique({
    where: { username: 'Admin' }
  });

  if (existingAdmin) {
    console.log('✅ Admin user already exists');
    console.log('');
    return;
  }

  // Create Admin user
  // Password: admin@123 (matches your frontend hardcoded password)
  const passwordHash = await bcrypt.hash('admin@123', 12);
  
  await prisma.user.create({
    data: {
      username: 'Admin',
      password_hash: passwordHash
    }
  });

  console.log('✅ Admin user created successfully');
  console.log('');
  console.log('   ┌────────────────────────────────┐');
  console.log('   │  Username: Admin               │');
  console.log('   │  Password: admin@123           │');
  console.log('   └────────────────────────────────┘');
  console.log('');
  console.log('⚠️  IMPORTANT: Change this password after first login!');
  console.log('');
}

main()
  .catch((e) => {
    console.error('');
    console.error('❌ Seed failed:', e.message);
    console.error('');
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
