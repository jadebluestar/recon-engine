"use strict";

require("dotenv").config();
const bcrypt = require("bcryptjs");
const mongoose = require("mongoose");
const User = require("../src/models/User");

const MONGODB_URI = process.env.MONGODB_URI || "mongodb://localhost:27017/koinx_reconciliation";

const users = [
  { email: "admin@example.com", password: "admin123", role: "admin" },
  { email: "analyst@example.com", password: "analyst123", role: "analyst" },
  { email: "viewer@example.com", password: "viewer123", role: "viewer" },
];

async function seedUsers() {
  console.log("🌱 Seeding users...");
  
  for (const user of users) {
    const existing = await User.findOne({ email: user.email });
    if (!existing) {
      const hashedPassword = await bcrypt.hash(user.password, 12);
      await User.create({ 
        email: user.email, 
        password: hashedPassword, 
        role: user.role 
      });
      console.log(`✅ Created user: ${user.email} (${user.role})`);
    } else {
      console.log(`⏭️  User already exists: ${user.email}`);
    }
  }
}

async function seed() {
  try {
    console.log("📦 Connecting to MongoDB...");
    await mongoose.connect(MONGODB_URI);
    console.log("✅ Connected to MongoDB");
    
    await seedUsers();
    
    console.log("\n🎉 Seeding complete!");
    console.log("\n📋 Test Users:");
    console.log("─────────────────────────────────");
    console.log("  Admin:    admin@example.com / admin123");
    console.log("  Analyst:  analyst@example.com / analyst123");
    console.log("  Viewer:   viewer@example.com / viewer123");
    console.log("─────────────────────────────────");
    
  } catch (error) {
    console.error("❌ Seeding failed:", error.message);
    process.exit(1);
  } finally {
    await mongoose.disconnect();
    console.log("📦 Disconnected from MongoDB");
  }
}

seed();