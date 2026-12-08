const NodeCache = require('node-cache');

// 60-second TTL cache for the frequently read hubs list.
const hubCache = new NodeCache({ stdTTL: 60, checkperiod: 60 });

const HUBS_KEY = 'hubs:all';

module.exports = { hubCache, HUBS_KEY };
