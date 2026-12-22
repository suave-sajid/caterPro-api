import cors from 'cors';
import express from 'express';
import config from './config/env.js';
import errorHandler from './middleware/errorHandler.js';
import notFound from './middleware/notFound.js';
import healthRoutes from './modules/health/health.routes.js';
import categoryRoutes from './modules/categories/category.routes.js';
import packageRoutes from './modules/packages/package.routes.js';
import userRoutes from './modules/users/user.routes.js';
import bookingRoutes from './modules/bookings/booking.routes.js';
import adminRoutes from './modules/admin/admin.routes.js';
import customerRoutes from './modules/customers/customer.routes.js';
import customerDashboardRoutes from './modules/customers/customer-dashboard.routes.js';
import notificationRoutes from './modules/notifications/notification.routes.js';
import managerRoutes from './modules/manager/manager.routes.js';
import paymentRoutes from './modules/payments/payment.routes.js';
import paymentWebhookRoutes from './modules/payments/payment.webhook.routes.js';
import reviewRoutes from './modules/reviews/review.routes.js';
import managerApplicationRoutes from './modules/manager-applications/manager-application.routes.js';
import assistantRoutes from './modules/assistant/assistant.routes.js';
import bookingIssueRoutes from './modules/booking-issues/booking-issue.routes.js';

const app = express();

app.use(cors({
  origin: config.corsOrigins,
  credentials: config.corsOrigins !== '*',
}));
app.use('/api/payments', paymentWebhookRoutes);
app.use(express.json({ limit: '1mb' }));

app.use('/api/v1/health', healthRoutes);
app.use('/api/v1/categories', categoryRoutes);
app.use('/api/v1/packages', packageRoutes);
app.use('/api/v1/users', userRoutes);
app.use('/api/v1/bookings', bookingRoutes);
app.use('/api/v1/admin', adminRoutes);
app.use('/api/v1/customers', customerRoutes);
app.use('/api/v1/customer', customerDashboardRoutes);
app.use('/api/v1/customers', customerDashboardRoutes);
app.use('/api/v1/notifications', notificationRoutes);
app.use('/api/v1/manager-applications', managerApplicationRoutes);
app.use('/api/v1/assistant', assistantRoutes);
app.use('/api/v1/manager', managerRoutes);
app.use('/api/v1/reviews', reviewRoutes);
app.use('/api/v1', bookingIssueRoutes);
app.use('/api/payments', paymentRoutes);

app.use(notFound);
app.use(errorHandler);

export default app;
