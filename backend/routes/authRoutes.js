const router = require('express').Router();
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const Customer = require('../models/Customer');
const { sendError, handleDatabaseError } = require('../utils/apiError');

// Public. The role sent by the client is deliberately ignored.
router.post('/register', async (req, res) => {
  try {
    const { name, email, password, phone } = req.body || {};

    if (!name || !email || !password) {
      return sendError(res, 400, 'name, email and password are required');
    }

    const existing = await Customer.findOne({ email: email.toLowerCase() });
    if (existing) {
      return sendError(res, 409, 'Email already registered');
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const customer = await Customer.create({
      name,
      email,
      password: hashedPassword,
      phone,
      role: 'customer',
    });

    return res.status(201).json({
      success: true,
      message: 'Registered successfully',
      customer: {
        id: customer._id,
        name: customer.name,
        email: customer.email,
        role: customer.role,
      },
    });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

// Public. Issues a 1-hour JWT containing id and role.
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body || {};

    const customer = await Customer.findOne({ email: (email || '').toLowerCase() }).select(
      '+password'
    );
    if (!customer || !(await bcrypt.compare(password || '', customer.password))) {
      return sendError(res, 401, 'Invalid email or password');
    }

    const token = jwt.sign(
      { id: customer._id.toString(), role: customer.role },
      process.env.JWT_SECRET,
      { expiresIn: '1h' }
    );

    return res.json({
      success: true,
      token,
      customer: {
        id: customer._id,
        name: customer.name,
        email: customer.email,
        role: customer.role,
      },
    });
  } catch (error) {
    return handleDatabaseError(error, res);
  }
});

module.exports = router;
