const express = require("express");
const bcrypt = require("bcrypt");
const db = require("../db");

const router = express.Router();

// ============================================
// REGISTER USER
// ============================================
router.post("/register", async (req, res) => {
    try {
        console.log("📝 Register Request Received");
        console.log("Request Body:", req.body);

        // ✅ SAFE DESTRUCTURING - Error handling ke saath
        const username = req.body?.username;
        const password = req.body?.password;
        const role = req.body?.role || 'user';

        // ✅ Validation - Check if required fields exist
        if (!username) {
            return res.status(400).json({ 
                success: false, 
                error: "Username is required" 
            });
        }

        if (!password) {
            return res.status(400).json({ 
                success: false, 
                error: "Password is required" 
            });
        }

        if (password.length < 6) {
            return res.status(400).json({ 
                success: false, 
                error: "Password must be at least 6 characters" 
            });
        }

        // ✅ Hash password
        const hashedPassword = await bcrypt.hash(password, 10);

        // ✅ Insert into database
        db.query(
            "INSERT INTO users (username, password, role) VALUES (?, ?, ?)",
            [username, hashedPassword, role],
            (err, result) => {
                if (err) {
                    console.error("❌ Database Error:", err);
                    
                    // Check for duplicate entry
                    if (err.code === 'ER_DUP_ENTRY') {
                        return res.status(409).json({ 
                            success: false, 
                            error: "Username already exists" 
                        });
                    }
                    
                    return res.status(500).json({ 
                        success: false, 
                        error: err.message 
                    });
                }

                console.log("✅ User registered successfully:", username);
                res.status(201).json({ 
                    success: true, 
                    message: "User created successfully",
                    userId: result.insertId
                });
            }
        );

    } catch (error) {
        console.error("❌ Register Error:", error);
        res.status(500).json({ 
            success: false, 
            error: error.message 
        });
    }
});

// ============================================
// LOGIN USER
// ============================================
router.post("/login", async (req, res) => {
    try {
        console.log("🔐 Login Request Received");
        console.log("Request Body:", req.body);

        // ✅ SAFE DESTRUCTURING
        const username = req.body?.username;
        const password = req.body?.password;

        // ✅ Validation
        if (!username || !password) {
            return res.status(400).json({ 
                success: false, 
                error: "Username and password are required" 
            });
        }

        // ✅ Check if user exists
        db.query(
            "SELECT * FROM users WHERE username = ?",
            [username],
            async (err, result) => {
                if (err) {
                    console.error("❌ Database Error:", err);
                    return res.status(500).json({ 
                        success: false, 
                        error: err.message 
                    });
                }

                // User not found
                if (result.length === 0) {
                    return res.status(401).json({ 
                        success: false, 
                        error: "Invalid username or password" 
                    });
                }

                const user = result[0];

                // ✅ Compare password
                const validPassword = await bcrypt.compare(password, user.password);

                if (!validPassword) {
                    return res.status(401).json({ 
                        success: false, 
                        error: "Invalid username or password" 
                    });
                }

                // ✅ Set session
                req.session.user = {
                    id: user.id,
                    username: user.username,
                    role: user.role
                };

                console.log("✅ User logged in successfully:", username);

                // ✅ Don't send password back
                const { password: _, ...userWithoutPassword } = user;

                res.json({ 
                    success: true, 
                    message: "Login successful",
                    user: userWithoutPassword
                });
            }
        );

    } catch (error) {
        console.error("❌ Login Error:", error);
        res.status(500).json({ 
            success: false, 
            error: error.message 
        });
    }
});

// ============================================
// LOGOUT USER
// ============================================
router.post("/logout", (req, res) => {
    req.session.destroy((err) => {
        if (err) {
            return res.status(500).json({ 
                success: false, 
                error: "Logout failed" 
            });
        }
        res.json({ 
            success: true, 
            message: "Logout successful" 
        });
    });
});

// ============================================
// GET CURRENT USER
// ============================================
router.get("/me", (req, res) => {
    if (req.session.user) {
        res.json({
            success: true,
            user: req.session.user
        });
    } else {
        res.status(401).json({
            success: false,
            error: "Not authenticated"
        });
    }
});

module.exports = router;