const bcrypt = require('bcryptjs');
const { initDatabase, getDatabase } = require('../database/init');

async function setupDatabase() {
  console.log('Setting up Sumora database...');
  
  try {
    // Initialize database
    await initDatabase();
    const db = getDatabase();
    
    // Create default admin user if it doesn't exist
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@sumora.no';
    const adminPassword = process.env.ADMIN_PASSWORD || 'Syntz543!!Sumora';
    
    db.get('SELECT id FROM admin_users WHERE email = ?', [adminEmail], async (err, row) => {
      if (err) {
        console.error('Database error:', err);
        return;
      }
      
      if (!row) {
        const passwordHash = await bcrypt.hash(adminPassword, 12);
        
        db.run(
          'INSERT INTO admin_users (email, password_hash, role) VALUES (?, ?, ?)',
          [adminEmail, passwordHash, 'admin'],
          function(err) {
            if (err) {
              console.error('Failed to create admin user:', err);
            } else {
              console.log(`✓ Created admin user: ${adminEmail}`);
            }
          }
        );
      } else {
        console.log(`✓ Admin user already exists: ${adminEmail}`);
      }
    });
    
    console.log('✓ Database setup completed');
    
  } catch (error) {
    console.error('Setup failed:', error);
    process.exit(1);
  }
}

// Run setup if called directly
if (require.main === module) {
  require('dotenv').config();
  setupDatabase();
}

module.exports = { setupDatabase };