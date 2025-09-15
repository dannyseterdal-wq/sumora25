const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { getDatabase } = require('../database/init');
const { authenticateAdmin } = require('../middleware/auth');

const router = express.Router();
const db = getDatabase();

// Admin login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;

    // Check for default admin credentials
    if (email === process.env.ADMIN_EMAIL && password === process.env.ADMIN_PASSWORD) {
      const token = jwt.sign(
        { adminId: 'default', email, role: 'admin' },
        process.env.JWT_SECRET,
        { expiresIn: '24h' }
      );

      return res.json({
        message: 'Admin login successful',
        token,
        admin: { email, role: 'admin' }
      });
    }

    // Check database for admin users
    db.get(
      'SELECT * FROM admin_users WHERE email = ?',
      [email],
      async (err, admin) => {
        if (err) {
          return res.status(500).json({ error: 'Database error' });
        }

        if (!admin) {
          return res.status(401).json({ error: 'Invalid admin credentials' });
        }

        const isValidPassword = await bcrypt.compare(password, admin.password_hash);
        if (!isValidPassword) {
          return res.status(401).json({ error: 'Invalid admin credentials' });
        }

        const token = jwt.sign(
          { adminId: admin.id, email: admin.email, role: admin.role },
          process.env.JWT_SECRET,
          { expiresIn: '24h' }
        );

        res.json({
          message: 'Admin login successful',
          token,
          admin: {
            id: admin.id,
            email: admin.email,
            role: admin.role
          }
        });
      }
    );
  } catch (error) {
    res.status(500).json({ error: 'Server error' });
  }
});

// Get all users
router.get('/users', authenticateAdmin, (req, res) => {
  const { page = 1, limit = 50, search = '' } = req.query;
  const offset = (page - 1) * limit;

  let query = `
    SELECT id, email, first_name, last_name, subscription_status, 
           email_verified, created_at, updated_at
    FROM users
  `;
  let params = [];

  if (search) {
    query += ` WHERE email LIKE ? OR first_name LIKE ? OR last_name LIKE ?`;
    params = [`%${search}%`, `%${search}%`, `%${search}%`];
  }

  query += ` ORDER BY created_at DESC LIMIT ? OFFSET ?`;
  params.push(parseInt(limit), parseInt(offset));

  db.all(query, params, (err, users) => {
    if (err) {
      return res.status(500).json({ error: 'Database error' });
    }

    // Get total count
    let countQuery = 'SELECT COUNT(*) as total FROM users';
    let countParams = [];

    if (search) {
      countQuery += ` WHERE email LIKE ? OR first_name LIKE ? OR last_name LIKE ?`;
      countParams = [`%${search}%`, `%${search}%`, `%${search}%`];
    }

    db.get(countQuery, countParams, (err, count) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      res.json({
        users,
        pagination: {
          page: parseInt(page),
          limit: parseInt(limit),
          total: count.total,
          pages: Math.ceil(count.total / limit)
        }
      });
    });
  });
});

// Get user details with usage stats
router.get('/users/:id', authenticateAdmin, (req, res) => {
  const userId = req.params.id;

  db.get(
    'SELECT * FROM users WHERE id = ?',
    [userId],
    (err, user) => {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      if (!user) {
        return res.status(404).json({ error: 'User not found' });
      }

      // Get usage statistics for the last 30 days
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const startDate = thirtyDaysAgo.toISOString().split('T')[0];

      db.all(
        `SELECT app_id, usage_date, usage_count 
         FROM usage_tracking 
         WHERE user_id = ? AND usage_date >= ? 
         ORDER BY usage_date DESC`,
        [userId, startDate],
        (err, usage) => {
          if (err) {
            return res.status(500).json({ error: 'Database error' });
          }

          // Remove sensitive data
          delete user.password_hash;
          delete user.verification_token;

          res.json({
            user,
            usage: usage || []
          });
        }
      );
    }
  );
});

// Update user subscription
router.put('/users/:id/subscription', authenticateAdmin, (req, res) => {
  const userId = req.params.id;
  const { subscriptionStatus } = req.body;

  const validStatuses = ['free', 'basic', 'pro'];
  if (!validStatuses.includes(subscriptionStatus)) {
    return res.status(400).json({ error: 'Invalid subscription status' });
  }

  db.run(
    'UPDATE users SET subscription_status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
    [subscriptionStatus, userId],
    function(err) {
      if (err) {
        return res.status(500).json({ error: 'Database error' });
      }

      if (this.changes === 0) {
        return res.status(404).json({ error: 'User not found' });
      }

      res.json({ message: 'Subscription updated successfully' });
    }
  );
});

// Get system statistics
router.get('/stats', authenticateAdmin, (req, res) => {
  const queries = {
    totalUsers: 'SELECT COUNT(*) as count FROM users',
    freeUsers: 'SELECT COUNT(*) as count FROM users WHERE subscription_status = "free"',
    basicUsers: 'SELECT COUNT(*) as count FROM users WHERE subscription_status = "basic"',
    proUsers: 'SELECT COUNT(*) as count FROM users WHERE subscription_status = "pro"',
    todayUsage: `SELECT COUNT(*) as count FROM usage_tracking WHERE usage_date = date('now')`,
    monthlyUsage: `SELECT COUNT(*) as count FROM usage_tracking WHERE usage_date >= date('now', '-30 days')`
  };

  const stats = {};
  let completed = 0;
  const total = Object.keys(queries).length;

  Object.entries(queries).forEach(([key, query]) => {
    db.get(query, (err, result) => {
      if (!err && result) {
        stats[key] = result.count;
      } else {
        stats[key] = 0;
      }
      
      completed++;
      if (completed === total) {
        res.json(stats);
      }
    });
  });
});

module.exports = router;