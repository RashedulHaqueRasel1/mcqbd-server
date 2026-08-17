import mongoose from 'mongoose';
import { connectDB, disconnectDB } from '../config/db.config.js';
import { TargetCategory } from '../models/targetCategory.model.js';
import { Batch } from '../models/batch.model.js';
import { User } from '../models/user.model.js';
import { logger } from '../utils/logger.js';

export const seedDatabase = async () => {
  try {
    await connectDB();
    logger.info('🌱 Starting database seeding process...');

    // 1. Seed Target Categories
    const categoriesData = [
      {
        name: 'ভার্সিটি ভর্তি (Admission)',
        slug: 'admission',
        description: 'ঢাবি, গুচ্ছ, বুয়েট ও মেডিকেল ভর্তি প্রস্তুতি',
        icon: 'library-outline',
        isPopular: true,
        isLocked: false,
        order: 1,
        isActive: true,
      },
      {
        name: 'এসএসসি (SSC)',
        slug: 'ssc',
        description: 'মাধ্যমিক বোর্ড পরীক্ষা প্রস্তুতি ও প্রশ্ন ব্যাংক',
        icon: 'school-outline',
        isPopular: false,
        isLocked: true,
        order: 2,
        isActive: true,
      },
      {
        name: 'এইচএসসি (HSC)',
        slug: 'hsc',
        description: 'উচ্চ মাধ্যমিক সকল বিষয় ও টেস্ট পেপার সলভ',
        icon: 'book-outline',
        isPopular: false,
        isLocked: true,
        order: 3,
        isActive: true,
      },
      {
        name: 'বিসিএস (BCS)',
        slug: 'bcs',
        description: 'বিসিএস প্রিলিমিনারি ও ক্যাডার চাকরি প্রস্তুতি',
        icon: 'ribbon-outline',
        isPopular: true,
        isLocked: true,
        order: 4,
        isActive: true,
      },
      {
        name: 'ব্যাংক ও সরকারি চাকরি',
        slug: 'job',
        description: 'সকল সরকারি ব্যাংক ও নন-ক্যাডার চাকরি প্রস্তুতি',
        icon: 'briefcase-outline',
        isPopular: false,
        isLocked: true,
        order: 5,
        isActive: true,
      },
      {
        name: 'শিক্ষক নিয়োগ (Primary)',
        slug: 'primary',
        description: 'প্রাথমিক সহকারী শিক্ষক ও NTRCA নিবন্ধন',
        icon: 'people-outline',
        isPopular: false,
        isLocked: true,
        order: 6,
        isActive: true,
      },
    ];

    for (const cat of categoriesData) {
      await TargetCategory.findOneAndUpdate({ slug: cat.slug }, cat, { upsert: true, new: true });
    }
    logger.info('✅ Target categories seeded successfully.');

    // 2. Fetch Admission Category ID for Batch linking
    const admissionCat = await TargetCategory.findOne({ slug: 'admission' });
    let defaultBatchId: any = undefined;

    if (admissionCat) {
      const batchesData = [
        {
          targetCategoryId: admissionCat._id,
          batchSlug: 'hsc_2026',
          title: 'HSC 2026 (এইচএসসি ২৬)',
          year: '2026',
          description: '২০২৬ সালের উচ্চ মাধ্যমিক পরীক্ষার্থী',
          badge: 'পপুলার',
          icon: 'sparkles-outline',
          order: 1,
          isActive: true,
        },
        {
          targetCategoryId: admissionCat._id,
          batchSlug: 'hsc_2025',
          title: 'HSC 2025 (এইচএসসি ২৫)',
          year: '2025',
          description: '২০২৫ সালের উচ্চ মাধ্যমিক ও এডমিশন প্রত্যাশী',
          badge: 'রানিং',
          icon: 'school-outline',
          order: 2,
          isActive: true,
        },
        {
          targetCategoryId: admissionCat._id,
          batchSlug: 'hsc_2027',
          title: 'HSC 2027 (এইচএসসি ২৭)',
          year: '2027',
          description: '২০২৭ সালের উচ্চ মাধ্যমিক পরীক্ষার্থী',
          badge: '',
          icon: 'ribbon-outline',
          order: 3,
          isActive: true,
        },
        {
          targetCategoryId: admissionCat._id,
          batchSlug: 'hsc_2024',
          title: 'HSC 2024 (সেকেন্ড টাইমার)',
          year: '2024',
          description: 'ভার্সিটি ও মেডিকেল এডমিশন সেকেন্ড টাইমার',
          badge: '',
          icon: 'bookmark-outline',
          order: 4,
          isActive: true,
        },
        {
          targetCategoryId: admissionCat._id,
          batchSlug: 'hsc_2023',
          title: 'HSC 2023 বা তার পূর্বে',
          year: '2023',
          description: '২০২৩ বা তার আগের ব্যাচের শিক্ষার্থী',
          badge: '',
          icon: 'time-outline',
          order: 5,
          isActive: true,
        },
        {
          targetCategoryId: admissionCat._id,
          batchSlug: 'hsc_2028',
          title: 'HSC 2028 (এইচএসসি ২৮)',
          year: '2028',
          description: '২০২৮ সালের উচ্চ মাধ্যমিক পরীক্ষার্থী',
          badge: '',
          icon: 'calendar-outline',
          order: 6,
          isActive: true,
        },
      ];

      for (const batch of batchesData) {
        const createdBatch = await Batch.findOneAndUpdate(
          { targetCategoryId: admissionCat._id, batchSlug: batch.batchSlug },
          batch,
          { upsert: true, new: true }
        );
        if (batch.batchSlug === 'hsc_2026') {
          defaultBatchId = createdBatch._id;
        }
      }
      logger.info('✅ Admission batches seeded successfully.');
    }

    // 3. Seed Default Admin Account
    const adminExists = await User.findOne({ mobile: '01700000000' });
    if (!adminExists) {
      await User.create({
        name: 'System Admin',
        username: '@admin_mcqbd',
        mobile: '01700000000',
        email: 'admin@mcqbd.com',
        password: 'adminpassword123',
        role: 'admin',
        isVerified: true,
      });
      logger.info('✅ Default Admin user created (username: @admin_mcqbd, mobile: 01700000000, pass: adminpassword123)');
    } else if (!adminExists.username) {
      adminExists.username = '@admin_mcqbd';
      await adminExists.save();
    }

    // 4. Seed Default Sample Student Account (@rasel_mcqbd)
    const studentExists = await User.findOne({ mobile: '01712345678' });
    if (!studentExists) {
      await User.create({
        name: 'Rashedul Haque Rasel',
        username: '@rasel_mcqbd',
        mobile: '01712345678',
        email: 'rasel@gmail.com',
        password: '123456',
        role: 'student',
        bio: '~ Silence is Luxurious 🤫👑',
        points: 1250,
        followers: [],
        following: [],
        streakDays: 7,
        rankPosition: 128,
        totalTestsTaken: 24,
        accuracyPercent: 88,
        batch: '৪৬তম বিসিএস',
        targetCategoryId: admissionCat?._id,
        batchId: defaultBatchId,
        isVerified: true,
      });
      logger.info('✅ Default Student user created (username: @rasel_mcqbd, mobile: 01712345678, pass: 123456)');
    } else if (!studentExists.username) {
      studentExists.username = '@rasel_mcqbd';
      await studentExists.save();
    }

    logger.info('🎉 Seeding completed successfully!');
  } catch (error) {
    logger.error(`Error during database seeding: ${(error as Error).message}`);
  } finally {
    await disconnectDB();
  }
};

if (process.argv[1]?.includes('seed')) {
  seedDatabase().then(() => process.exit(0));
}
