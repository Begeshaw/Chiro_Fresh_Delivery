import app from './app.js';
import { getEnv } from './utils/env.js';

const { port, nodeEnv } = getEnv();

app.listen(port, () => {
  console.log(`Chiro Fresh Delivery API running on http://localhost:${port} (${nodeEnv})`);
});
