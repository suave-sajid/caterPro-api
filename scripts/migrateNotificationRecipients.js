import mongoose from 'mongoose';
import connectDatabase from '../src/config/database.js';
import Notification from '../src/modules/notifications/notification.model.js';

async function migrateNotificationRecipients() {
  await connectDatabase();
  const collection = Notification.collection;
  const indexes = await collection.indexes();
  const legacyUniqueIndex = indexes.find((index) => (
    index.unique === true
    && index.key?.bookingId === 1
    && index.key?.type === 1
  ));

  await collection.updateMany(
    { recipientId: { $exists: false } },
    [{
      $set: {
        recipientId: '$customerId',
        recipientRole: 'customer',
        eventKey: { $concat: ['legacy:', { $toString: '$_id' }] },
      },
    }],
  );

  if (legacyUniqueIndex) {
    await collection.dropIndex(legacyUniqueIndex.name);
  }

  await collection.createIndex({
    recipientRole: 1,
    recipientId: 1,
    createdAt: -1,
  });
  await collection.createIndex(
    { recipientRole: 1, recipientId: 1, eventKey: 1 },
    {
      name: 'recipientRole_1_recipientId_1_eventKey_1',
      unique: true,
      partialFilterExpression: { eventKey: { $type: 'string' } },
    },
  );
  await mongoose.connection.db.collection('user').createIndex({
    role: 1,
    managerApplicationStatus: 1,
    managerApplicationSubmittedAt: -1,
  });
  console.log('Notification recipient migration completed.');
}

migrateNotificationRecipients()
  .catch((error) => {
    console.error('Notification recipient migration failed:', error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.disconnect();
  });
