import { buildApp } from './app';
import { getEnv } from './config/env';

async function start() {
  const env = getEnv();
  const app = await buildApp();

  const port = env.port;
  const host = env.host;

  try {
    await app.listen({ port, host });
    console.log(`🚀 Server running on http://${host}:${port}`);
  } catch (err) {
    app.log.error(err);
    process.exit(1);
  }
}

start();
