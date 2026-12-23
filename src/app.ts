import express from 'express';
import cors from 'cors';
import router from './routes/index.js';
import globalErrorHandler from './middlewares/globalErrorHandler.js';
import ensureDatabaseConnection from './middlewares/ensureDatabaseConnection.js';

const app = express();

app.disable("x-powered-by");

// Only the CaterPro web origins may call the API from a browser. Non-browser
// requests (Stripe webhooks, server-to-server) send no Origin and are allowed.
const configuredOrigins = (process.env.CORS_ORIGINS ?? process.env.WEB_BASE_URL ?? "http://localhost:3000")
    .split(",")
    .map((origin) => origin.trim().replace(/\/$/, ""))
    .filter(Boolean);
const allowedOrigins = new Set([
    ...configuredOrigins,
    ...(process.env.NODE_ENV === "production" ? [] : ["http://localhost:3000", "http://127.0.0.1:3000"]),
]);

app.use(cors({
    origin: (origin, callback) => callback(null, !origin || allowedOrigins.has(origin.replace(/\/$/, ""))),
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Stripe-Signature"],
}));
app.use((req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
});
// Stripe signature verification requires the untouched JSON bytes.
app.use('/api/v1/payments/webhook', express.raw({ type: 'application/json' }));
app.use(express.json());
app.use(express.urlencoded({ extended: true }));




app.get('/', (req, res) => {
    res.status(200).json({
        success: true,
        message: 'Express TypeScript API is running',
    });
});

// Register all application routes
app.use('/api/v1', (req, res, next) => {
    // Authenticated and payment responses must not be cached by browsers or proxies.
    res.setHeader('Cache-Control', 'no-store');
    next();
});
app.use('/api/v1', ensureDatabaseConnection);
app.use('/api/v1', router);
// Global error handler
app.use(globalErrorHandler);

export default app;