const mongoose = require('mongoose');

const hubSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    city: { type: String, required: true, trim: true },
    pincode: {
      type: String,
      required: true,
      match: [/^\d{6}$/, 'Pincode must be exactly 6 digits'],
    },
    isOperational: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Hub', hubSchema);
