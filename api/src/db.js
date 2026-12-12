const { Pool, types } = require('pg');

// Return DATE columns as their 'YYYY-MM-DD' text. pg's default parses them into
// a JS Date at local midnight, which JSON then serialises in UTC — a day early
// whenever the API runs in a timezone ahead of UTC.
types.setTypeParser(types.builtins.DATE, (val) => val);

// Fail fast rather than silently falling back to a well-known password.
if (!process.env.DB_PASSWORD) {
  console.error('DB_PASSWORD is not set. Configure it in your environment (see .env.example).');
  process.exit(1);
}

module.exports = new Pool({
  host: process.env.DB_HOST || 'localhost',
  port: process.env.DB_PORT || 5432,
  database: process.env.DB_NAME || 'cashflow',
  user: process.env.DB_USER || 'postgres',
  password: process.env.DB_PASSWORD,
});
