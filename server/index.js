require("dotenv").config();

const express = require("express");
const app = express();
const cors = require("cors");
const mongoose = require("mongoose");
const Transaction = require("./models/transaction.model");
const authRoute = require("./routes/auth.route");
const studentRoute = require("./routes/student.route");
const repRoute = require("./routes/rep.route");
const settlementRoutes = require("./routes/settlement.routes");
const generalRoute = require("./routes/general.route");
const aiRoute = require("./routes/aiRoutes");
const verificationRoutes = require("./routes/verificationRoutes");
const repRequestRoutes = require("./routes/repRequestRoutes");
const adminRoutes = require("./routes/adminRoutes");
const superRepRoutes = require("./routes/superRepRoutes");
const superRepPortalRoutes = require("./routes/superRep.routes");
const orderRoutes = require("./routes/orderRoutes");
const feedbackRoutes = require("./routes/feedback.routes");
const { checkInternetConnection } = require("./middleware/network");
const mongoSanitize = require("express-mongo-sanitize");

app.use(express.urlencoded({ extended: true }));
app.use(express.json({ limit: "10kb" }));

// 1. Single valid CORS declaration
app.use(
  cors({
    origin: true, // Dynamically mirrors the requesting origin, allowing credentials
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
    exposedHeaders: ["RateLimit-Remaining", "RateLimit-Limit", "RateLimit-Reset", "Retry-After"],
  })
);


app.use((req, res, next) => {
  if (req.body) {
    mongoSanitize.sanitize(req.body);
  }
  if (req.params) {
    mongoSanitize.sanitize(req.params);
  }
  next();
});

// 2. HEALTH CHECK ROUTE (Keep above DB middleware so it always responds)
app.get("/", (req, res) => {
  return res.status(200).json({
    status: "success",
    message: "The backend server is alive and responding!",
  });
});

const URI = process.env.MONGO_URI;
const port = process.env.PORT || 5000;

let isConnected = false;

const ensureTransactionIndexes = () =>
  Transaction.collection
    .indexes()
    .catch((error) => {
      if (error.code === 26) {
        return [];
      }

      throw error;
    })
    .then((indexes) => {
      const byName = new Map(indexes.map((index) => [index.name, index]));
      const legacyIndexes = [
        byName.has("keycode_1") && byName.get("keycode_1").sparse !== true
          ? "keycode_1"
          : null,
        byName.has("claimToken_1") && byName.get("claimToken_1").sparse !== true
          ? "claimToken_1"
          : null,
        byName.has("student_1_manual_1") &&
          !byName
            .get("student_1_manual_1")
            .partialFilterExpression?.status?.$in?.includes("SUCCESS")
          ? "student_1_manual_1"
          : null,
      ].filter(Boolean);

      return Promise.all(
        legacyIndexes.map((indexName) =>
          Transaction.collection.dropIndex(indexName).catch((error) => {
            if (error.code === 27) {
              return null;
            }

            throw error;
          }),
        ),
      ).then(() => Transaction.createIndexes());
    });

const connectToMongo = async () => {
  if (!URI) {
    throw new Error("MONGO_URI is not configured in Vercel environment variables.");
  }

  if (mongoose.connection.readyState === 1) {
    return;
  }

  if (!isConnected) {
    const db = await mongoose.connect(URI, {
      serverSelectionTimeoutMS: 5000,
      bufferCommands: false, // Prevents queries from buffering and hanging serverless execution
    });
    isConnected = db.connections[0].readyState === 1;
    await ensureTransactionIndexes();
  }
};

// 3. Database connection middleware for API routes
app.use(async (req, res, next) => {
  try {
    await connectToMongo();
    next();
  } catch (error) {
    console.error("Error connecting to mongoDB", error);
    return res.status(503).json({
      success: false,
      message: "Database connection unavailable.",
      details: error.message,
    });
  }
});

// 4. API Routes
app.use("/api", checkInternetConnection, authRoute);
app.use("/api", checkInternetConnection, studentRoute);
app.use("/api/settlement", checkInternetConnection, settlementRoutes);
app.use("/api", checkInternetConnection, repRoute);
app.use("/api", checkInternetConnection, generalRoute);
app.use("/api/ai", checkInternetConnection, aiRoute);
app.use("/api", checkInternetConnection, verificationRoutes);
app.use("/api", checkInternetConnection, repRequestRoutes);
app.use("/api", checkInternetConnection, adminRoutes);
app.use("/api", checkInternetConnection, superRepRoutes);
app.use("/api/super-rep", checkInternetConnection, superRepPortalRoutes);
app.use("/api", checkInternetConnection, orderRoutes);
app.use("/api/feedback", checkInternetConnection, feedbackRoutes);

// 5. Catch-all 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: "Route not found",
    method: req.method,
    url: req.url,
    originalUrl: req.originalUrl,
  });
});

module.exports = app;

if (!process.env.VERCEL) {
  connectToMongo()
    .then(() => {
      console.log("Connected to MONGODB");
      app.listen(port, () => {
        console.log(`Server is running at port ${port}`);
      });
    })
    .catch((error) => {
      console.error("MongoDB connection failed:", error);
      process.exitCode = 1;
    });
}