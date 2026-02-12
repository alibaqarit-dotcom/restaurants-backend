const express = require("express");
const db = require("../db");

const router = express.Router();

// =========================
// GET ALL WAITERS
// =========================
router.get("/waiters", (req, res) => {
    db.query("SELECT * FROM waiters ORDER BY name", (err, results) => {
        if (err) {
            console.error("❌ Waiters Fetch Error:", err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});

// =========================
// ADD WAITER
// =========================
router.post("/add-waiter", (req, res) => {
    const { name } = req.body;
    if (!name) return res.status(400).json({ error: "Name required" });

    db.query("INSERT INTO waiters (name) VALUES (?)", [name], (err) => {
        if (err) {
            console.error("❌ Add Waiter Error:", err);
            return res.status(500).json({ error: err.message });
        }
        res.json({ success: true });
    });
});

// =========================
// GET ALL MENU ITEMS (with cost_price)
// =========================
router.get("/menu", (req, res) => {
    db.query("SELECT id, item_name, price, cost_price FROM menu ORDER BY item_name", (err, results) => {
        if (err) {
            console.error("❌ Menu Fetch Error:", err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});

// =========================
// ADD MENU ITEM (now includes cost_price)
// =========================
router.post("/add-item", (req, res) => {
    const { name, price, cost_price } = req.body;
    if (!name || !price) return res.status(400).json({ error: "Name and price required" });
    
    const cost = cost_price || 0;
    db.query(
        "INSERT INTO menu (item_name, price, cost_price) VALUES (?, ?, ?)",
        [name, price, cost],
        (err) => {
            if (err) {
                console.error("❌ Add Menu Error:", err);
                return res.status(500).json({ error: err.message });
            }
            res.json({ success: true });
        }
    );
});

// =========================
// DAY WISE REPORT – NET PROFIT (revenue − cost)
// =========================
router.get("/report/day-wise", (req, res) => {
    const { start, end } = req.query;
    if (!start || !end) return res.status(400).json({ error: "Start and end dates required" });

    const query = `
        WITH revenue AS (
            SELECT 
                COUNT(DISTINCT id) AS total_orders,
                COALESCE(SUM(CASE WHEN status = 'Completed' THEN total ELSE 0 END), 0) AS total_revenue
            FROM orders
            WHERE created_at >= ? AND created_at < ?
                AND status != 'Cancelled'
        ),
        costs AS (
            SELECT 
                COALESCE(SUM(oi.qty * COALESCE(m.cost_price, 0)), 0) AS total_cost
            FROM orders o
            INNER JOIN order_items oi ON o.id = oi.order_id
            INNER JOIN menu m ON oi.menu_id = m.id
            WHERE o.created_at >= ? AND o.created_at < ?
                AND o.status = 'Completed'
        )
        SELECT 
            r.total_orders,
            r.total_revenue,
            c.total_cost,
            (r.total_revenue - c.total_cost) AS total_profit,   -- ✅ NET PROFIT
            CASE 
                WHEN r.total_revenue > 0 
                THEN ROUND(((r.total_revenue - c.total_cost) / r.total_revenue) * 100, 2)
                ELSE 0 
            END AS profit_margin
        FROM revenue r, costs c;
    `;

    db.query(query, [start, end, start, end], (err, results) => {
        if (err) {
            console.error("❌ Day Wise Report Error:", err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});

// =========================
// WAITER WISE REPORT – NET PROFIT (revenue − cost)
// =========================
router.get("/report/waiter-wise", (req, res) => {
    const { start, end } = req.query;
    if (!start || !end) return res.status(400).json({ error: "Start and end dates required" });

    const query = `
        WITH waiter_revenue AS (
            SELECT 
                waiter_id,
                COUNT(DISTINCT id) AS total_orders,
                COALESCE(SUM(CASE WHEN status = 'Completed' THEN total ELSE 0 END), 0) AS total_revenue
            FROM orders
            WHERE created_at >= ? AND created_at < ?
                AND status != 'Cancelled'
            GROUP BY waiter_id
        ),
        waiter_costs AS (
            SELECT 
                o.waiter_id,
                COALESCE(SUM(oi.qty * COALESCE(m.cost_price, 0)), 0) AS total_cost
            FROM orders o
            INNER JOIN order_items oi ON o.id = oi.order_id
            INNER JOIN menu m ON oi.menu_id = m.id
            WHERE o.created_at >= ? AND o.created_at < ?
                AND o.status = 'Completed'
            GROUP BY o.waiter_id
        )
        SELECT 
            w.name AS waiter_name,
            COALESCE(r.total_orders, 0) AS total_orders,
            COALESCE(r.total_revenue, 0) AS total_revenue,
            COALESCE(c.total_cost, 0) AS total_cost,
            (COALESCE(r.total_revenue, 0) - COALESCE(c.total_cost, 0)) AS total_profit,   -- ✅ NET PROFIT
            CASE 
                WHEN COALESCE(r.total_revenue, 0) > 0 
                THEN ROUND(((COALESCE(r.total_revenue, 0) - COALESCE(c.total_cost, 0)) / r.total_revenue) * 100, 2)
                ELSE 0 
            END AS profit_margin
        FROM waiters w
        LEFT JOIN waiter_revenue r ON w.id = r.waiter_id
        LEFT JOIN waiter_costs c ON w.id = c.waiter_id
        ORDER BY total_revenue DESC;
    `;

    db.query(query, [start, end, start, end], (err, results) => {
        if (err) {
            console.error("❌ Waiter Wise Report Error:", err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});

// =========================
// ITEM SALES DETAIL REPORT – INCLUDES DISCOUNT & ORDER TOTAL
// =========================
router.get("/report/item-sales", (req, res) => {
    const { start, end } = req.query;
    if (!start || !end) return res.status(400).json({ error: "Start and end dates required" });

    const query = `
        SELECT 
            o.id as order_id,
            o.total as order_total,          -- ✅ net after discount
            o.discount,                     -- ✅ discount amount
            o.created_at,
            m.item_name,
            COALESCE(m.cost_price, 0) as cost_price,
            oi.price as selling_price,
            oi.qty,
            (oi.qty * oi.price) as item_revenue,          -- gross revenue
            (oi.qty * COALESCE(m.cost_price, 0)) as item_cost,
            (oi.qty * (oi.price - COALESCE(m.cost_price, 0))) as item_profit   -- gross profit
        FROM orders o
        INNER JOIN order_items oi ON o.id = oi.order_id
        INNER JOIN menu m ON oi.menu_id = m.id
        WHERE o.created_at >= ? AND o.created_at < ?
            AND o.status = 'Completed'
        ORDER BY o.created_at DESC
    `;

    db.query(query, [start, end], (err, results) => {
        if (err) {
            console.error("❌ Item Sales Report Error:", err);
            return res.status(500).json({ error: err.message });
        }
        res.json(results);
    });
});

module.exports = router;