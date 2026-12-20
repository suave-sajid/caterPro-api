import Stripe from 'stripe';
import config from './env.js';
import AppError from '../utils/AppError.js';

let stripe;

export default function getStripeClient() {
  if (!config.stripeSecretKey) {
    throw new AppError('Stripe is not configured.', 503, 'STRIPE_NOT_CONFIGURED');
  }

  if (!stripe) stripe = new Stripe(config.stripeSecretKey);
  return stripe;
}
