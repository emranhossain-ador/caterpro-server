import express from 'express';
import cors from 'cors';
import router from './routes/index.js';
import globalErrorHandler from './middlewares/globalErrorHandler.js';
import ensureDatabaseConnection from './middlewares/ensureDatabaseConnection.js';

const app = express();

app.use(cors({
    origin: true,
    methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Stripe-Signature"],
}));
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
app.use('/api/v1', ensureDatabaseConnection);
app.use('/api/v1', router);
// Global error handler
app.use(globalErrorHandler);

export default app;