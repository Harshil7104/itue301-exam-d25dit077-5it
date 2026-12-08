const parcelEvents = require('../events/parcelEvents');

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

parcelEvents.on('parcel-booked', async (payload) => {
  const { trackingId, destinationCity, email } = payload || {};
  const startedAt = new Date().toISOString();
  console.log(`[NOTIFY] start ${startedAt} trackingId=${trackingId} to=${email}`);

  try {
    // Simulate an SMS notification that takes 2 seconds.
    await delay(2000);
    const finishedAt = new Date().toISOString();
    console.log(
      `[NOTIFY] done ${finishedAt} trackingId=${trackingId} destination=${destinationCity}`
    );
  } catch (error) {
    // Listener errors must never crash the server.
    console.error('[NOTIFY] failed:', error.message);
  }
});

module.exports = parcelEvents;
