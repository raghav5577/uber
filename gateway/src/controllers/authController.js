const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const { pool } = require('../config/db');
const AppError = require('../utils/AppError');

const JWT_SECRET = process.env.JWT_SECRET || 'dev-jwt-secret-change-me';
const NODE_ENV = process.env.NODE_ENV || 'development';

/**
 * POST /auth/register
 * Body: { name, email, phone, password, role? }
 */
exports.register = async (req, res, next) => {
  try {
    const { name, email, phone, password, role = 'rider' } = req.body || {};

    if (!name || !name.trim()) {
      throw new AppError(400, 'Full name is required');
    }
    if (!email || !email.trim()) {
      throw new AppError(400, 'Email address is required');
    }
    const cleanEmail = email.trim().toLowerCase();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(cleanEmail)) {
      throw new AppError(400, 'Invalid email address format');
    }
    if (!password || password.length < 6) {
      throw new AppError(400, 'Password must be at least 6 characters long');
    }
    const validRole = ['rider', 'driver', 'admin'].includes(role) ? role : 'rider';

    // Check if email already registered
    const existing = await pool.query('SELECT id FROM users WHERE LOWER(email) = $1 LIMIT 1;', [cleanEmail]);
    if (existing.rows.length > 0) {
      throw new AppError(409, 'An account with this email address already exists. Please sign in.');
    }

    // Hash password with bcrypt
    const password_hash = await bcrypt.hash(password, 10);

    // Initial avatar letters
    const avatar = name
      .trim()
      .split(' ')
      .map((part) => part[0])
      .slice(0, 2)
      .join('')
      .toUpperCase();

    // Insert user into PostgreSQL
    const insertRes = await pool.query(
      `INSERT INTO users (name, email, phone, password_hash, role, rating, trips, avatar)
       VALUES ($1, $2, $3, $4, $5, 5.00, 0, $6)
       RETURNING id, name, email, phone, role, rating, trips, home_area AS "homeArea", avatar, created_at;`,
      [name.trim(), cleanEmail, phone ? phone.trim() : null, password_hash, validRole, avatar]
    );

    const user = insertRes.rows[0];

    // If registered as driver, also insert into drivers table
    if (validRole === 'driver') {
      const driverId = `driver_${user.id.substring(0, 8)}`;
      await pool.query(
        `INSERT INTO drivers (id, name, email, phone, vehicle, plate, tier, vehicle_type, rating, trips, status)
         VALUES ($1, $2, $3, $4, 'Sedan', 'DL 01 AB 0000', 'uber_go', 'car', 5.00, 0, 'available')
         ON CONFLICT (id) DO NOTHING;`,
        [driverId, user.name, user.email, user.phone]
      );
    }

    // Issue JWT Token
    const token = jwt.sign(
      { sub: user.id, role: user.role, email: user.email },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.status(201).json({
      message: 'Account registered successfully',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        rating: user.rating,
        trips: user.trips,
        homeArea: user.homeArea,
        avatar: user.avatar,
        createdAt: user.created_at
      },
      token
    });
  } catch (err) {
    next(err);
  }
};

/**
 * POST /auth/login
 * Body: { identifier, password } OR { email, password }
 */
exports.login = async (req, res, next) => {
  try {
    const { identifier, email, phone, password } = req.body || {};
    const loginId = (identifier || email || phone || '').trim();

    if (!loginId) {
      throw new AppError(400, 'Email address or phone number is required');
    }
    if (!password) {
      throw new AppError(400, 'Password is required');
    }

    const cleanId = loginId.toLowerCase();
    const digitsOnly = loginId.replace(/[^0-9]/g, '');

    // Query user by email or phone (supports 10-digit, with/without +91 or formatting)
    const phoneMatcher = digitsOnly.length >= 10 ? digitsOnly.slice(-10) : digitsOnly;
    const userQuery = await pool.query(
      `SELECT * FROM users
       WHERE LOWER(email) = $1
          OR (phone IS NOT NULL AND REGEXP_REPLACE(phone, '[^0-9]', '', 'g') LIKE '%' || $2)
       LIMIT 1;`,
      [cleanId, phoneMatcher || 'non_matching_number']
    );

    if (userQuery.rows.length === 0) {
      throw new AppError(401, 'No account found with this email or phone number. Please sign up.');
    }

    const user = userQuery.rows[0];

    // Compare bcrypt password hash
    const isPasswordValid = await bcrypt.compare(password, user.password_hash);
    if (!isPasswordValid) {
      throw new AppError(401, 'Incorrect password. Please try again.');
    }

    // Issue JWT Token
    const token = jwt.sign(
      { sub: user.id, role: user.role, email: user.email },
      JWT_SECRET,
      { expiresIn: '7d' }
    );

    return res.json({
      message: 'Authentication successful',
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        rating: user.rating,
        trips: user.trips,
        homeArea: user.home_area,
        avatar: user.avatar,
        createdAt: user.created_at
      },
      token
    });
  } catch (err) {
    next(err);
  }
};

/**
 * GET /auth/me
 * Reads JWT Bearer token and returns profile from database
 */
exports.me = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s+/i, '');
    if (!token) throw new AppError(401, 'Missing authorization token');

    const decoded = jwt.verify(token, JWT_SECRET);
    const result = await pool.query(
      'SELECT id, name, email, phone, role, rating, trips, home_area AS "homeArea", avatar, created_at FROM users WHERE id = $1 LIMIT 1;',
      [decoded.sub]
    );

    if (result.rows.length === 0) {
      throw new AppError(404, 'User profile not found');
    }

    res.json({ user: result.rows[0] });
  } catch (err) {
    next(new AppError(401, 'Invalid or expired token'));
  }
};

// DEV ONLY: POST /auth/token  { userId, role: "rider" | "driver" }
exports.issueDevToken = (req, res) => {
  if (NODE_ENV === 'production') throw new AppError(404, 'not found');
  const { userId, role } = req.body || {};
  if (!userId || !['rider', 'driver'].includes(role)) {
    throw new AppError(400, 'userId and role (rider|driver) required');
  }
  res.json({ token: jwt.sign({ sub: userId, role }, JWT_SECRET, { expiresIn: '12h' }) });
};
