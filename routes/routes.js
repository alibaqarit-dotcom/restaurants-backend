const express = require("express");
const bcrypt = require("bcrypt");
const db = require("../db");

const router = express.Router();


// REGISTER USER
router.post("/register", async (req, res) => {

    const { username, password, role } = req.body;

    const hashedPassword = await bcrypt.hash(password, 10);

    db.query(
        "INSERT INTO users (username, password, role) VALUES (?, ?, ?)",
        [username, hashedPassword, role],
        (err) => {
            if (err) return res.send(err);
            res.send("User Created");
        }
    );
});


// LOGIN USER
router.post("/login", (req, res) => {

    const { username, password } = req.body;

    db.query(
        "SELECT * FROM users WHERE username = ?",
        [username],
        async (err, result) => {

            if (result.length === 0) return res.send("User not found");

            const valid = await bcrypt.compare(password, result[0].password);

            if (!valid) return res.send("Wrong password");

            req.session.user = result[0];

            res.send("Login Success");
        }
    );
});

module.exports = router;
