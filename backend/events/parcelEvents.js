const EventEmitter = require('events');

// Single shared emitter instance so the app uses one event bus.
class ParcelEmitter extends EventEmitter {}

const parcelEvents = new ParcelEmitter();

module.exports = parcelEvents;
