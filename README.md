# Sumora Backend API

Complete backend API for the Sumora Hub application with authentication, usage tracking, and Stripe integration.

## Features

- **User Authentication**: JWT-based authentication with registration and login
- **Usage Tracking**: Track and limit app usage based on subscription plans
- **Stripe Integration**: Handle subscriptions and webhooks
- **Admin Panel**: Manage users and view system statistics
- **SQLite Database**: Lightweight database for easy deployment

## Quick Start

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Set up environment variables:**
   ```bash
   cp .env.example .env
   # Edit .env with your configuration
   ```

3. **Start the server:**
   ```bash
   # Development mode
   npm run dev

   # Production mode
   npm start
   ```

## Environment Configuration

### Required Environment Variables

```env
# Server
PORT=3001
NODE_ENV=production
FRONTEND_URL=https://app.sumora.no

# Database
DATABASE_PATH=./database/sumora.db

# JWT
JWT_SECRET=your-super-secret-jwt-key-here
JWT_EXPIRES_IN=7d

# Stripe
STRIPE_SECRET_KEY=sk_live_your_stripe_secret_key
STRIPE_WEBHOOK_SECRET=whsec_your_webhook_secret
STRIPE_BASIC_PRICE_ID=price_your_basic_plan_id
STRIPE_PRO_PRICE_ID=price_your_pro_plan_id

# Admin
ADMIN_EMAIL=admin@sumora.no
ADMIN_PASSWORD=Syntz543!!Sumora
```

## API Endpoints

### Authentication
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - User login
- `POST /api/auth/validate` - Validate token and check app access
- `GET /api/auth/profile` - Get user profile

### Usage Tracking
- `POST /api/usage/track` - Track app usage
- `GET /api/usage/stats` - Get usage statistics
- `GET /api/usage/today` - Get today's usage

### Stripe Integration
- `POST /stripe/create-subscription` - Create new subscription
- `POST /stripe/create-portal-session` - Create customer portal session
- `POST /stripe/webhook` - Handle Stripe webhooks

### Admin Panel
- `POST /api/admin/login` - Admin login
- `GET /api/admin/users` - List all users
- `GET /api/admin/users/:id` - Get user details
- `PUT /api/admin/users/:id/subscription` - Update user subscription
- `GET /api/admin/stats` - Get system statistics

## Subscription Plans

### Free Plan
- 1 use per app per day
- Access to all 3 apps (AI Sammendrag, TaleKlar, EventKlar)

### Basic Plan (99 NOK/month)
- 15 uses per app per day
- Access to all 3 apps

### Pro Plan (249 NOK/month)
- 100 uses per app per day
- Access to all 3 apps

## Database Schema

### Users Table
- `id` - Primary key
- `email` - User email (unique)
- `password_hash` - Hashed password
- `first_name`, `last_name` - User name
- `subscription_status` - free/basic/pro
- `stripe_customer_id` - Stripe customer ID
- `stripe_subscription_id` - Stripe subscription ID
- `email_verified` - Email verification status
- `created_at`, `updated_at` - Timestamps

### Usage Tracking Table
- `id` - Primary key
- `user_id` - Foreign key to users
- `app_id` - App identifier (aiSammendrag, taleKlar, eventKlar)
- `usage_date` - Date of usage
- `usage_count` - Number of uses on that date

## Stripe Webhook Configuration

1. Go to your Stripe Dashboard
2. Navigate to Webhooks
3. Add endpoint: `https://api.sumora.no/stripe/webhook`
4. Select these events:
   - `customer.subscription.created`
   - `customer.subscription.updated`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
   - `invoice.payment_failed`

## App Integration

To integrate your apps with this API, include this JavaScript code:

```javascript
// App integration example
class SumoraAPI {
  constructor(apiUrl, token) {
    this.apiUrl = apiUrl;
    this.token = token;
  }

  async validateAccess(appId) {
    const response = await fetch(`${this.apiUrl}/api/auth/validate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.token}`
      },
      body: JSON.stringify({ appId })
    });

    return response.json();
  }

  async trackUsage(appId) {
    const response = await fetch(`${this.apiUrl}/api/usage/track`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.token}`
      },
      body: JSON.stringify({ appId })
    });

    return response.json();
  }
}

// Usage in your apps
const api = new SumoraAPI('https://api.sumora.no', getUserToken());

// Before each generation
async function beforeGeneration() {
  const validation = await api.validateAccess('aiSammendrag');
  
  if (!validation.canUse) {
    showUpgradeMessage(validation.subscriptionStatus);
    return false;
  }

  // Track the usage
  await api.trackUsage('aiSammendrag');
  return true;
}
```

## Deployment

### Option 1: MGX Platform
The backend can be deployed directly on the MGX platform alongside your frontend.

### Option 2: VPS/Cloud Server
1. Upload files to your server
2. Install Node.js and npm
3. Run `npm install`
4. Set up environment variables
5. Start with `npm start`

### Option 3: Docker
```dockerfile
FROM node:18-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install --production
COPY . .
EXPOSE 3001
CMD ["npm", "start"]
```

## Security Features

- JWT token authentication
- Password hashing with bcrypt
- Rate limiting
- CORS protection
- Helmet security headers
- Input validation
- SQL injection prevention

## Monitoring

- Health check endpoint: `GET /health`
- Comprehensive error logging
- Usage statistics tracking
- Admin dashboard for monitoring

## Support

For issues or questions about the API, contact the development team or check the documentation.