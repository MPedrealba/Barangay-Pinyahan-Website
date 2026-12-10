// ============================================
// server.js — Barangay Pinyahan Backend Server
// ============================================

// ------------------------------------------
// STEP 1: Import required packages
// ------------------------------------------
const express = require("express"); // Web framework for handling routes
const cors = require("cors"); // Allows frontend to call backend APIs
const dotenv = require("dotenv"); // Loads variables from .env file
const mysql = require("mysql2/promise"); // MySQL driver with async/await support
const path = require("path"); // For resolving file paths
const { startCleanupCron } = require("./utils/cronJobs"); // Automated 3-day retention cleanup

// ------------------------------------------
// STEP 2: Load environment variables
// ------------------------------------------
// This reads the .env file inside the backend folder
// and makes all variables available via process.env
dotenv.config({ path: path.join(__dirname, ".env") });

// ------------------------------------------
// STEP 3: Create the Express app
// ------------------------------------------
const app = express();

// ------------------------------------------
// STEP 4: Configure middleware
// ------------------------------------------

// Parse incoming JSON request bodies (for POST/PUT requests)
app.use(express.json({ limit: '10mb' }));

// Parse URL-encoded form data (for HTML form submissions)
app.use(express.urlencoded({ limit: '10mb', extended: true }));

// Enable CORS so your frontend HTML files can call the API
// without getting blocked by the browser's same-origin policy
// Set ALLOWED_ORIGIN env var in Render to restrict to your deployed frontend URL.
app.use(
  cors({
    origin: [
      process.env.ALLOWED_ORIGIN || 'https://barangay-pinyahan-website-bz6q.onrender.com',
      'https://barangay-pinyahan-website-prod.onrender.com',
      'http://localhost:3000',
      'http://localhost:3001',
    ],
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Content-Type", "Authorization"],
  }),
);

// Serve uploaded files from the /uploads folder
app.use("/uploads", express.static(path.join(__dirname, "uploads")));

// Root health-check — frontend is served by Next.js (port 3001)
app.get("/", (req, res) => {
  res.json({ message: "Barangay Pinyahan API is running!", status: "OK" });
});

// ------------------------------------------
// STEP 5: Create MySQL connection pool
// ------------------------------------------
const DB_NAME = process.env.DB_NAME || 'test';

const db = mysql.createPool({
  host: process.env.DB_HOST,
  user: process.env.DB_USER,
  password: process.env.DB_PASSWORD,
  database: DB_NAME,
  port: process.env.DB_PORT,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  enableKeepAlive: true,
  keepAliveInitialDelay: 10000,
  ssl: {
    rejectUnauthorized: true,
  },
});

// Handle pool errors so connection drops/resets don't crash the server
db.pool.on('error', (err) => {
  console.error('⚠️ MySQL Pool Warning (reconnecting):', err.message);
});

// Automatically select the database on every new pool connection
// (bypasses TiDB Cloud Serverless handshake rejection for custom DB names)
db.pool.on('connection', (connection) => {
  connection.query('USE `' + DB_NAME + '`', (err) => {
    if (err) {
      console.error('Error selecting database on connection:', err.message);
    }
  });
});

// ------------------------------------------
// STEP 6: Test the database connection
// ------------------------------------------
async function testConnection() {
  try {
    const connection = await db.getConnection();
    await connection.query('USE `' + DB_NAME + '`');
    console.log("✅ Database connected successfully! Using: " + DB_NAME);

    // Ensure media_files table exists for image BLOB storage
    await connection.query(`
      CREATE TABLE IF NOT EXISTS media_files (
        id INT AUTO_INCREMENT PRIMARY KEY,
        filename VARCHAR(255) NOT NULL,
        mimetype VARCHAR(100) NOT NULL,
        size INT NOT NULL,
        data LONGBLOB NOT NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    console.log("✅ Media storage table verified (media_files).");

    // Ensure admins table has avatar_url column
    try {
      await connection.query('ALTER TABLE admins ADD COLUMN IF NOT EXISTS avatar_url VARCHAR(255) DEFAULT NULL');
    } catch (adminColErr) {
      console.warn("⚠️ Admins column verification note:", adminColErr.message);
    }

    // Ensure password_resets table exists for forgot password verification
    try {
      await connection.query(`
        CREATE TABLE IF NOT EXISTS password_resets (
          id INT AUTO_INCREMENT PRIMARY KEY,
          admin_id INT NOT NULL,
          email VARCHAR(255) NOT NULL,
          token_hash VARCHAR(255) NOT NULL,
          otp_code VARCHAR(10) NOT NULL,
          expires_at DATETIME NOT NULL,
          used TINYINT(1) DEFAULT 0,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
      `);
      console.log("✅ Password reset table verified (password_resets).");
    } catch (resetTableErr) {
      console.warn("⚠️ Password reset table note:", resetTableErr.message);
    }

    // Ensure Citizen's Charter tables and columns exist, and auto-seed defaults if empty
    try {
      await connection.query('ALTER TABLE service_requirements ADD COLUMN IF NOT EXISTS name VARCHAR(255) DEFAULT NULL');
      await connection.query('ALTER TABLE service_requirements ADD COLUMN IF NOT EXISTS requirement_name VARCHAR(255) DEFAULT NULL');
      await connection.query('ALTER TABLE service_steps ADD COLUMN IF NOT EXISTS agency_action TEXT DEFAULT NULL');
      await connection.query('ALTER TABLE service_steps ADD COLUMN IF NOT EXISTS action_taken TEXT DEFAULT NULL');

      const [charterCheck] = await connection.query('SELECT COUNT(*) as count FROM barangay_services');
      if (charterCheck[0].count === 0) {
        console.log("ℹ️ Auto-seeding Citizen's Charter defaults...");
        const seedCitizensCharter = require('./scripts/seed-citizens-charter');
        await seedCitizensCharter();
      }
    } catch (charterErr) {
      console.warn("⚠️ Charter table check note:", charterErr.message);
    }
      // Ensure services pricing columns exist
      try {
        await connection.query('ALTER TABLE services ADD COLUMN IF NOT EXISTS is_first_time_free TINYINT(1) DEFAULT 0');
        await connection.query('ALTER TABLE services ADD COLUMN IF NOT EXISTS fee DECIMAL(10,2) DEFAULT 0.00');
      } catch (svcColErr) {
        console.warn("⚠️ Services pricing column verification note:", svcColErr.message);
      }

      // Ensure events status column exists
      try {
        await connection.query("ALTER TABLE events ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'Published'");
      } catch (eventColErr) {
        console.warn("⚠️ Events status column verification note:", eventColErr.message);
      }

      connection.release(); // Return connection back to the pool
  } catch (error) {
    console.error("❌ Database connection failed:", error.message);
    console.error(
      "   Make sure MySQL is running and your .env credentials are correct.",
    );
  }
}

// ------------------------------------------
// STEP 7: Make the db pool available to routes
// ------------------------------------------
// This attaches the db pool to every request object
// so route handlers can access it via req.db
app.use((req, res, next) => {
  req.db = db;
  next();
});

// ------------------------------------------
// STEP 8: Basic test route
// ------------------------------------------
app.get("/api", (req, res) => {
  res.json({
    message: "Barangay Pinyahan API is running!",
    status: "OK",
    timestamp: new Date().toISOString(),
  });
});

// Server time endpoint — used by document generation so dates are always server-based
app.get("/api/server-time", (req, res) => {
  res.json({ timestamp: new Date().toISOString() });
});

// ------------------------------------------
// STEP 9: Import and use route files
// ------------------------------------------
const authRoutes = require('./routes/auth');
const complaintRoutes = require('./routes/complaints');
const newsRoutes = require('./routes/news');
const eventRoutes = require('./routes/events');
const serviceRoutes = require('./routes/services');
const accountRoutes = require('./routes/accounts');
const notificationRoutes = require('./routes/notifications');
const dashboardRoutes = require('./routes/dashboard');
const reportsRoutes = require('./routes/reports');
const categoryRoutes = require('./routes/categories');
const citizensCharterRoutes = require('./routes/citizensCharter');
const serviceRequestRoutes = require('./routes/serviceRequests');
const mediaRoutes = require('./routes/media');
const profileRoutes = require('./routes/profile');

app.use('/api/media', mediaRoutes);
app.use('/api/auth', authRoutes);
app.use('/api/complaints', complaintRoutes);
app.use('/api/admin/news', newsRoutes);
app.use('/api/news', newsRoutes);
app.use('/api/admin/events', eventRoutes);
app.use('/api/events', eventRoutes);

// Services catalog (public list, single view, and admin CRUD)
app.use('/api/admin/services', serviceRoutes);
app.use('/api/services', serviceRoutes);

// Public citizen service request endpoints (/api/services/request, /api/services/track)
app.use('/api/services', serviceRequestRoutes.publicRouter || serviceRequestRoutes);
app.use('/api/service-requests', serviceRequestRoutes.publicRouter || serviceRequestRoutes);

// Admin service requests management (/api/admin/service-requests: GET, PUT, PATCH, DELETE)
app.use('/api/admin/service-requests', serviceRequestRoutes);
app.use('/api/admin/accounts', accountRoutes);
app.use('/api/admin/profile', profileRoutes);
app.use('/api/admin/notifications', notificationRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/admin/reports', reportsRoutes);
app.use('/api/admin/categories', categoryRoutes);
app.use('/api/citizens-charter', citizensCharterRoutes);        // public: /public
app.use('/api/admin/citizens-charter', citizensCharterRoutes);  // admin: CRUD

// ------------------------------------------
// ONE-SHOT DB FIX: complaint_type ENUM → VARCHAR(100)
// Hit GET /api/admin/fix-db ONCE after deploying to Render.
// Safe to call multiple times — checks current type first.
// REMOVE this route after the fix has been confirmed.
// ------------------------------------------
app.get('/api/admin/fix-db', async (req, res) => {
  try {
    // 1. Check current column type
    const [cols] = await db.query(`
      SELECT COLUMN_TYPE
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_NAME   = 'complaints'
        AND COLUMN_NAME  = 'complaint_type'
      LIMIT 1
    `);
    const currentType = cols[0]?.COLUMN_TYPE || 'unknown';

    if (currentType.toLowerCase().startsWith('varchar')) {
      return res.json({
        status:  'already_fixed',
        message: `complaint_type is already ${currentType}. No change needed.`,
      });
    }

    // 2. Apply the fix
    await db.query(`ALTER TABLE complaints MODIFY COLUMN complaint_type VARCHAR(100) NOT NULL`);

    // 3. Verify
    const [after] = await db.query(`
      SELECT COLUMN_TYPE
      FROM INFORMATION_SCHEMA.COLUMNS
      WHERE TABLE_NAME  = 'complaints'
        AND COLUMN_NAME = 'complaint_type'
      LIMIT 1
    `);

    res.json({
      status:   'success',
      message:  'complaint_type column altered successfully.',
      before:   currentType,
      after:    after[0]?.COLUMN_TYPE || 'unknown',
    });
  } catch (err) {
    console.error('[fix-db] Error:', err);
    res.status(500).json({ status: 'error', error: err.message });
  }
});

// ------------------------------------------
// STEP 10: Start the server
// ------------------------------------------
const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log("==========================================");
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📡 API endpoint: http://localhost:${PORT}/api`);
  console.log("==========================================");
  testConnection();
  startCleanupCron(db); // Start the automated 3-day retention cleanup
});

module.exports = app;
