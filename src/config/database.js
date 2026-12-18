import mongoose from 'mongoose';
import config from './env.js';

export default async function connectDatabase() {
  await mongoose.connect(config.mongoUri);
  console.log('MongoDB connected.');
}
