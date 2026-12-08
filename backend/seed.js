// Seeds at least 3 hubs (one non-operational) and one agent account.
// Run: npm run seed   (from the backend folder)
require('dotenv').config();
const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const connectDB = require('./config/db');
const Hub = require('./models/Hub');
const Customer = require('./models/Customer');

const hubs = [
  { name: 'Ahmedabad Central', city: 'Ahmedabad', pincode: '380001', isOperational: true },
  { name: 'Surat West', city: 'Surat', pincode: '395001', isOperational: true },
  { name: 'Vadodara Hub', city: 'Vadodara', pincode: '390001', isOperational: false },
];

const run = async () => {
  await connectDB();

  await Hub.deleteMany({ pincode: { $in: hubs.map((hub) => hub.pincode) } });
  await Hub.insertMany(hubs);
  console.log(`Seeded ${hubs.length} hubs (one non-operational).`);

  const agentEmail = 'agent@swiftparcel.test';
  await Customer.updateOne(
    { email: agentEmail },
    {
      $set: {
        name: 'Delivery Agent',
        email: agentEmail,
        phone: '9999999999',
        role: 'agent',
        password: await bcrypt.hash('agent123', 10),
      },
    },
    { upsert: true }
  );
  console.log(`Agent ready: ${agentEmail} / agent123 (role set directly, not via register).`);

  await mongoose.disconnect();
  process.exit(0);
};

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
