const express = require("express");
const session = require("express-session");
const cors = require("cors");

const authRoutes = require("./routes/auth");
const adminRoutes = require("./routes/admin");
const orderRoutes = require("./routes/order");

const app = express();

// =========================
// BODY PARSING
// =========================
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// =========================
// SERVE FRONTEND
// =========================
app.use(express.static("public"));

// =========================
// CORS CONFIG
// =========================
app.use(cors({
    origin: "*",
    methods: ["GET", "POST", "PUT", "DELETE"],
    credentials: true
}));

// =========================
// SESSION
// =========================
app.use(session({
    secret: "restaurant_secret",
    resave: false,
    saveUninitialized: true,
    cookie: { secure: false }
}));

// =========================
// ROUTES
// =========================
app.use("/auth", authRoutes);
app.use("/admin", adminRoutes);
app.use("/order", orderRoutes);

// =========================
// TEST ROUTE
// =========================
app.get("/", (req, res) => res.send("Server is working"));

// =========================
// 404 HANDLER
// =========================
app.use((req, res) => {
    res.status(404).json({ error: "Route not found" });
});

// =========================
// ERROR HANDLER
// =========================
app.use((err, req, res, next) => {
    console.error("❌ Server Error:", err);
    res.status(500).json({ error: err.message });
});

// =========================
// START SERVER
// =========================
const PORT = 3000;
app.listen(PORT, () => console.log(`🚀 Server running on port ${PORT}`));