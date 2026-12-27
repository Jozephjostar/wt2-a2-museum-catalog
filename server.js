import 'dotenv/config';
import app from './app.js';
import { closePool } from './db/pool.js';

const PORT = Number(process.env.PORT) || 3000;

const server = app.listen(PORT, () => {
  console.log(`Museum & Art Gallery Catalog running at http://localhost:${PORT}`);
});

let shuttingDown = false;

async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\nReceived ${signal}. Closing HTTP server and PostgreSQL pool...`);

  server.close(async (serverErr) => {
    if (serverErr) {
      console.error('Error closing HTTP server:', serverErr.message);
    }
    try {
      await closePool();
      console.log('PostgreSQL connection pool closed cleanly.');
      process.exit(serverErr ? 1 : 0);
    } catch (poolErr) {
      console.error('Error closing PostgreSQL pool:', poolErr.message);
      process.exit(1);
    }
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
