import mongoose from 'mongoose';
import { createClient } from 'redis';
import { Client } from 'cassandra-driver';
import dotenv from 'dotenv';

dotenv.config();

const MONGO_BASE_URL = process.env.MONGO_URL || 'mongodb://localhost:27017';
const MAIN_DB_NAME = 'saas_platform';

// MongoDB Connections Cache
const connections: Record<string, mongoose.Connection> = {};

// Main MongoDB Connection
export const connectMongoDB = async () => {
  try {
    const url = `${MONGO_BASE_URL}/${MAIN_DB_NAME}`;
    await mongoose.connect(url);
    console.log('✅ Main MongoDB connected');
    connections[MAIN_DB_NAME] = mongoose.connection;
  } catch (error) {
    console.error('❌ MongoDB connection error:', error);
    process.exit(1);
  }
};

/**
 * Gets a dedicated connection for a tenant if in dedicated_db mode,
 * otherwise returns the main connection.
 */
export const getTenantConnection = (isolationMode: string, dbName: string | null): mongoose.Connection => {
  if (isolationMode !== 'dedicated_db' || !dbName) {
    return connections[MAIN_DB_NAME];
  }

  if (connections[dbName]) {
    return connections[dbName];
  }

  console.log(`🔌 Creating dedicated connection for DB: ${dbName}`);
  const url = `${MONGO_BASE_URL}/${dbName}`;
  const conn = mongoose.createConnection(url);
  
  conn.on('connected', () => console.log(`✅ Dedicated DB [${dbName}] connected`));
  conn.on('error', (err) => console.error(`❌ Dedicated DB [${dbName}] error:`, err));

  connections[dbName] = conn;
  return conn;
};

// Redis Connection
export const redisClient = createClient({
  url: process.env.REDIS_URL || 'redis://localhost:6379'
});

redisClient.on('error', (err) => console.error('❌ Redis Client Error', err));

export const connectRedis = async () => {
  try {
    await redisClient.connect();
    console.log('✅ Redis connected');
  } catch (error) {
    console.error('❌ Redis connection error:', error);
  }
};

// ScyllaDB Connection
export const scyllaClient = new Client({
  contactPoints: [process.env.SCYLLA_HOST || 'localhost'],
  localDataCenter: 'datacenter1',
  keyspace: process.env.SCYLLA_KEYSPACE || 'metrics'
});

export const connectScylla = async () => {
  try {
    await scyllaClient.connect();
    console.log('✅ ScyllaDB connected');
  } catch (error) {
    console.error('❌ ScyllaDB connection error:', error);
  }
};
