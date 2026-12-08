import app from './app.js';
import { env } from './config/env.js';
import { pingDatabase } from './config/db.js';
import { startTelegramPolling } from './services/telegramService.js';
try {
  await pingDatabase();
  app.listen(env.PORT, () => {
    console.log(`VisitorsMS API listening on http://localhost:${env.PORT}`);
    startTelegramPolling();
  });
} catch (error) {
  console.error('Could not connect to MySQL. Check your .env settings and database.', error.message);
  process.exit(1);
}
