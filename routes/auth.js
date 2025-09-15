const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { body, validationResult } = require('express-validator');
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();
const db = getDatabase();

// Register new user
router.post('/register', [
  body('email').isEmail().normalizeEmail(),
  body('password').isLength({ min: 6 }),
  body('firstName').trim().isLength({ min: 1 }),
  body('lastName').trim().isLength({ min: 1 })
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password, firstName, lastName } = req.body;

    // Check if user already exists
    db.get('SELECT id FROM users WHERE email = ?', [email], async (err, row) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }
      
      if (row) {
        return res.status(400).json({ error: 'User already exists' });
      }

      // Hash password
      const passwordHash = await bcrypt.hash(password, 12);
      const verificationToken = jwt.sign({ email }, process.env.JWT_SECRET, { expiresIn: '24h' });

      // Insert new user
      db.run(
        'INSERT INTO users (email, password_hash, first_name, last_name, verification_token) VALUES (?, ?, ?, ?, ?)',
        [email, passwordHash, firstName, lastName, verificationToken],
        function(err) {
          if (err) {
            return res.status(500).json({ error: 'Failed to create user' });
          }

          // Generate JWT token
          const token = jwt.sign(
            { userId: this.lastID, email },
            process.env.JWT_SECRET,
            { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
          );

          res.status(201).json({
            message: 'User created successfully',
            token,
            user: {
              id: this.lastID,
              email,
              firstName,
              lastName,
              subscriptionStatus: 'free'
            }
          });
        }
      );
    });
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Login user
router.post('/login', [
  body('email').isEmail().normalizeEmail(),
  body('password').exists()
], async (req, res) => {
  try {
    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({ errors: errors.array() });
    }

    const { email, password } = req.body;

    db.get(
      'SELECT * FROM users WHERE email = ?',
      [email],
      async (err, user) => {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }

        if (!user) {
          return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Verify password
        const isValidPassword = await bcrypt.compare(password, user.password_hash);
        if (!isValidPassword) {
          return res.status(401).json({ error: 'Invalid credentials' });
        }

        // Generate JWT token
        const token = jwt.sign(
          { userId: user.id, email: user.email },
          process.env.JWT_SECRET,
          { expiresIn: process.env.JWT_EXPIRES_IN || '7d' }
        );

        res.json({
          message: 'Login successful',
          token,
          user: {
            id: user.id,
            email: user.email,
            firstName: user.first_name,
            lastName: user.last_name,
            subscriptionStatus: user.subscription_status
          }
        });
      }
    );
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Validate token and check app access
router.post('/validate', authenticateToken, (req, res) => {
  const { appId } = req.body;
  const userId = req.user.userId;

  if (!appId) {
    return res.status(400).json({ error: 'App ID required' });
  }

  // Get user subscription status
  db.get(
    'SELECT subscription_status FROM users WHERE id = ?',
    [userId],
    (err, user) => {
      if (err || !user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Check daily usage
      const today = new Date().toISOString().split('T')[0];
      
      db.get(
        'SELECT usage_count FROM usage_tracking WHERE user_id = ? AND app_id = ? AND usage_date = ?',
        [userId, appId, today],
        (err, usage) => {
          if (err) {
            return res.status(500).json({ error: 'Database error' });
          }

          const currentUsage = usage ? usage.usage_count : 0;
          let dailyLimit;

          // Set limits based on subscription
          switch (user.subscription_status) {
            case 'free':
              dailyLimit = 1;
              break;
            case 'basic':
              dailyLimit = 15;
              break;
            case 'pro':
              dailyLimit = 100;
              break;
            default:
              dailyLimit = 1;
          }

          const canUse = currentUsage < dailyLimit;

          res.json({
            canUse,
            subscriptionStatus: user.subscription_status,
            dailyUsage: currentUsage,
            dailyLimit,
            remainingUses: Math.max(0, dailyLimit - currentUsage)
          });
        }
      );
    }
  );
});

// Get user profile
router.get('/profile', authenticateToken, (req, res) => {
  const userId = req.user.userId;

  db.get(
    'SELECT id, email, first_name, last_name, subscription_status, created_at FROM users WHERE id = ?',
    [userId],
    (err, user) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      res.json({
        user: {
          id: user.id,
          email: user.email,
          firstName: user.first_name,
          lastName: user.last_name,
          subscriptionStatus: user.subscription_status,
          createdAt: user.created_at
        }
      });
    }
  );
});

module.exports = router;