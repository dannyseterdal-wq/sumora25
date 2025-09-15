const express = require('express');
const stripe = require('stripe')(process.env.STRIPE_SECRET_KEY);
const { getDatabase } = require('../database/init');
const { authenticateToken } = require('../middleware/auth');

const router = express.Router();
const db = getDatabase();

// Create Stripe customer and subscription
router.post('/create-subscription', authenticateToken, async (req, res) => {
  try {
    const { priceId } = req.body;
    const userId = req.user.userId;

    // Get user details
    db.get('SELECT * FROM users WHERE id = ?', [userId], async (err, user) => {
      if (err || !user) {
        return res.status(404).json({ error: 'User not found' });
      }

      try {
        let customerId = user.stripe_customer_id;

        // Create customer if doesn't exist
        if (!customerId) {
          const customer = await stripe.customers.create({
            email: user.email,
            name: `${user.first_name} ${user.last_name}`,
            metadata: {
              userId: userId.toString()
            }
          });
          
          customerId = customer.id;
          
          // Update user with customer ID
          db.run(
            'UPDATE users SET stripe_customer_id = ? WHERE id = ?',
            [customerId, userId]
          );
        }

        // Create subscription
        const subscription = await stripe.subscriptions.create({
          customer: customerId,
          items: [{ price: priceId }],
          payment_behavior: 'default_incomplete',
          payment_settings: { save_default_payment_method: 'on_subscription' },
          expand: ['latest_invoice.payment_intent'],
        });

        res.json({
          subscriptionId: subscription.id,
          clientSecret: subscription.latest_invoice.payment_intent.client_secret,
        });
      } catch (stripeError) {
        console.error('Stripe error:', stripeError);
        res.status(400).json({ error: stripeError.message });
      }
    });
  } catch (error) {
    console.error('Subscription creation error:', error);
    res.status(500).json({ error: 'Failed to create subscription' });
  }
});

// Create customer portal session
router.post('/create-portal-session', authenticateToken, async (req, res) => {
  try {
    const userId = req.user.userId;

    db.get('SELECT stripe_customer_id FROM users WHERE id = ?', [userId], async (err, user) => {
      if (err || !user || !user.stripe_customer_id) {
        return res.status(404).json({ error: 'Customer not found' });
      }

      try {
        const session = await stripe.billingPortal.sessions.create({
          customer: user.stripe_customer_id,
          return_url: `${process.env.FRONTEND_URL}/profile`,
        });

        res.json({ url: session.url });
      } catch (stripeError) {
        console.error('Portal session error:', stripeError);
        res.status(400).json({ error: stripeError.message });
      }
    });
  } catch (error) {
    console.error('Portal session creation error:', error);
    res.status(500).json({ error: 'Failed to create portal session' });
  }
});

// Stripe webhook handler
router.post('/webhook', (req, res) => {
  const sig = req.headers['stripe-signature'];
  let event;

  try {
    event = stripe.webhooks.constructEvent(req.body, sig, process.env.STRIPE_WEBHOOK_SECRET);
  } catch (err) {
    console.error('Webhook signature verification failed:', err.message);
    return res.status(400).send(`Webhook Error: ${err.message}`);
  }

  console.log('Received Stripe event:', event.type);

  // Handle the event
  switch (event.type) {
    case 'customer.subscription.created':
    case 'customer.subscription.updated':
      handleSubscriptionChange(event.data.object);
      break;
    
    case 'customer.subscription.deleted':
      handleSubscriptionCancellation(event.data.object);
      break;
    
    case 'invoice.payment_succeeded':
      handlePaymentSucceeded(event.data.object);
      break;
    
    case 'invoice.payment_failed':
      handlePaymentFailed(event.data.object);
      break;
    
    default:
      console.log(`Unhandled event type ${event.type}`);
  }

  res.json({ received: true });
});

function handleSubscriptionChange(subscription) {
  const customerId = subscription.customer;
  const subscriptionId = subscription.id;
  const status = subscription.status;
  
  // Determine subscription plan based on price ID
  let subscriptionStatus = 'free';
  if (subscription.items && subscription.items.data.length > 0) {
    const priceId = subscription.items.data[0].price.id;
    
    if (priceId === process.env.STRIPE_BASIC_PRICE_ID) {
      subscriptionStatus = 'basic';
    } else if (priceId === process.env.STRIPE_PRO_PRICE_ID) {
      subscriptionStatus = 'pro';
    }
  }

  // Update user subscription status
  db.run(
    `UPDATE users 
     SET subscription_status = ?, stripe_subscription_id = ?, updated_at = CURRENT_TIMESTAMP 
     WHERE stripe_customer_id = ?`,
    [subscriptionStatus, subscriptionId, customerId],
    function(err) {
      if (err) {
        console.error('Failed to update user subscription:', err);
      } else {
        console.log(`Updated subscription for customer ${customerId} to ${subscriptionStatus}`);
      }
    }
  );
}

function handleSubscriptionCancellation(subscription) {
  const customerId = subscription.customer;
  
  db.run(
    `UPDATE users 
     SET subscription_status = 'free', stripe_subscription_id = NULL, updated_at = CURRENT_TIMESTAMP 
     WHERE stripe_customer_id = ?`,
    [customerId],
    function(err) {
      if (err) {
        console.error('Failed to cancel user subscription:', err);
      } else {
        console.log(`Cancelled subscription for customer ${customerId}`);
      }
    }
  );
}

function handlePaymentSucceeded(invoice) {
  console.log(`Payment succeeded for invoice ${invoice.id}`);
  // Additional logic for successful payments if needed
}

function handlePaymentFailed(invoice) {
  console.log(`Payment failed for invoice ${invoice.id}`);
  // Additional logic for failed payments if needed
}

module.exports = router;