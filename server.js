const express = require('express');
const cors = require('cors');
const winston = require('winston');
const expressWinston = require('express-winston');

const app = express();
const PORT = process.env.PORT || 3000;

// Winston Logger setup
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || 'info',
  format: winston.format.combine(
    winston.format.timestamp(),
    winston.format.json()
  ),
  transports: [
    new winston.transports.Console()
  ],
});

// Request logging middleware (meta: false stops dumping full req headers/metadata)
app.use(expressWinston.logger({
  winstonInstance: logger,
  meta: false,
  msg: "HTTP {{req.method}} {{req.url}} {{res.statusCode}} - {{res.responseTime}}ms",
  colorize: false,
  // ignoredRoutes: ['/about'], // Uncomment to skip HTTP request logs for /about completely
}));

app.use(express.json());
app.use(cors());

// Dummy users
const users = [
  { id: 1, name: "Anurag", role: "DevOps Engineer" },
  { id: 2, name: "Ak", role: "Backend Developer" },
  { id: 3, name: "Khush", role: "Frontend Developer" },
  { id: 4, name: "Maya", role: "Cloud Engineer" },
];

// Routes
app.get('/', (req, res) => {
  logger.info("Root route called");
  res.send("Hello from Node.js Backend 🚀");
});

app.get('/contact', (req, res) => {
  logger.info("Contact route");
  res.json({
    website: "https://anurag-devops.vercel.app/",
    route: "contact",
    status: "success"
  });
});

app.get('/about', (req, res) => {
  logger.info("About route");
  res.json({
    website: "https://anurag-devops.vercel.app/",
    route: "about",
    status: "success"
  });
});

app.get('/api/users', (req, res) => {
  logger.info("Fetched all users", { count: users.length });
  res.json(users);
});

app.get('/api/users/:name', (req, res) => {
  const { name } = req.params;
  const user = users.find(u => u.name.toLowerCase() === name.toLowerCase());

  if (user) {
    logger.info(`User found: ${name}`, { user });
    res.json(user);
  } else {
    logger.warn(`User not found: ${name}`);
    res.status(404).json({ error: `User '${name}' not found` });
  }
});

app.listen(PORT, () => {
  logger.info(`🚀 Backend running at http://localhost:${PORT}`);
});