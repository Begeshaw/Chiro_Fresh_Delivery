import 'dotenv/config';

/**
 * Reads and normalizes environment configuration for the server.
 * Keeps secrets on the server and supports Vercel serverless execution.
 */
export function getEnv() {
  const allowedOrigins = (process.env.CLIENT_URL || 'http://localhost:5173')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return {
    port: Number(process.env.PORT) || 5000,
    nodeEnv: process.env.NODE_ENV || 'development',
    allowedOrigins,
  };
}
