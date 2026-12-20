const journeys = require('./journeyService');
const sos = require('./sosService');
const { isReady } = require('../config/db');
const { safeError } = require('../utils/log');

// All deadlines live in MongoDB. This loop only asks "what is due now?", so after a
// restart anything overdue is handled on the first run. Every item is claimed
// atomically, so several server instances would not send the same alert twice.
let status = { lastRunAt: null, lastError: null };

const tick = async () => {
  const jobs = [journeys.runDueEscalations, sos.runDueDispatches, journeys.runDueReminders, sos.runDueDeliveryChecks];
  const results = await Promise.allSettled(jobs.map((job) => job()));
  const failed = results.find((r) => r.status === 'rejected');
  if (failed) console.error(`Scheduler job failed: ${safeError(failed.reason)}`);
  status = { lastRunAt: new Date(), lastError: failed ? new Date() : null };
};

const start = (intervalMs = 10000) => {
  let timer = null;
  let stopped = false;
  let running = Promise.resolve();
  const loop = () => {
    running = (isReady() ? tick() : Promise.resolve())
      .catch((error) => console.error(`Scheduler failed: ${safeError(error)}`))
      .finally(() => { if (!stopped) timer = setTimeout(loop, intervalMs); });
  };
  loop();
  return { stop: () => { stopped = true; clearTimeout(timer); return running; } };
};

module.exports = { start, tick, getStatus: () => status };
