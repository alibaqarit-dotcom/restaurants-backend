const express = require("express");
const db = require("../db");

const router = express.Router();

const BUSINESS_START_HOUR = 17; // 5 PM

// =========================
// CREATE ORDER with DAILY ORDER NUMBER (Atomic Counter) + DISCOUNT
// =========================
router.post("/create", (req, res) => {
    // 🔸 DISCOUNT ADDED TO DESTRUCTURING
    const { table_no, waiter_id, items, discount = 0 } = req.body;

    if (!table_no || !waiter_id || !Array.isArray(items) || items.length === 0) {
        return res.status(400).json({
            success: false,
            message: "Invalid order data - missing table, waiter, or items"
        });
    }

    // --- 1. Calculate subtotal ---
    let subtotal = 0;
    items.forEach(item => {
        const price = parseFloat(item.price) || 0;
        const qty = parseInt(item.qty) || 0;
        subtotal += price * qty;
    });
    // 🔸 APPLY DISCOUNT TO TOTAL
    const total = parseFloat((subtotal - parseFloat(discount)).toFixed(2));

    // --- 2. Determine business date (same 5PM rule) ---
    const now = new Date();
    let businessDate = new Date(now);
    businessDate.setHours(17, 0, 0, 0);
    if (now.getHours() < 17) {
        businessDate.setDate(businessDate.getDate() - 1);
    }
    const businessDateStr = businessDate.toISOString().split('T')[0]; // YYYY-MM-DD

    // --- 3. Atomic: get next daily order number using counter table ---
    const counterQuery = `
        INSERT INTO daily_order_counter (business_date, last_order_no)
        VALUES (?, 1)
        ON DUPLICATE KEY UPDATE last_order_no = last_order_no + 1;
    `;
    db.query(counterQuery, [businessDateStr], (err, counterResult) => {
        if (err) {
            console.error("❌ Counter insert/update error:", err);
            return res.status(500).json({ success: false, message: err.message });
        }

        // Determine the new order number
        let nextDailyNo;
        if (counterResult.affectedRows === 1) {
            // First order of the day -> 1
            nextDailyNo = 1;
        } else {
            // Subsequent order -> fetch the updated value
            db.query(
                "SELECT last_order_no FROM daily_order_counter WHERE business_date = ?",
                [businessDateStr],
                (err2, rows) => {
                    if (err2) {
                        console.error("❌ Fetch counter error:", err2);
                        return res.status(500).json({ success: false, message: err2.message });
                    }
                    nextDailyNo = rows[0].last_order_no;
                    insertOrder(nextDailyNo);
                }
            );
            return; // Wait for the SELECT
        }

        insertOrder(nextDailyNo);

        function insertOrder(nextDailyNo) {
            // --- 4. Insert the order with discount ---
            db.query(
                `INSERT INTO orders 
                 (table_no, waiter_id, total, discount, status, created_at, 
                  daily_order_no, token_no, business_date) 
                 VALUES (?, ?, ?, ?, 'Pending', NOW(), ?, ?, ?)`,
                [table_no, waiter_id, total, discount, nextDailyNo, nextDailyNo, businessDateStr],
                (err3, orderResult) => {
                    if (err3) {
                        console.error("❌ Order insert error:", err3);
                        return res.status(500).json({ success: false, message: err3.message });
                    }

                    const orderId = orderResult.insertId;

                    // --- 5. Insert order items ---
                    let completedItems = 0;
                    let hasError = false;

                    items.forEach(item => {
                        const price = parseFloat(item.price) || 0;
                        const qty = parseInt(item.qty) || 1;
                        const menu_id = parseInt(item.menu_id) || item.id;

                        db.query(
                            "INSERT INTO order_items (order_id, menu_id, qty, price) VALUES (?, ?, ?, ?)",
                            [orderId, menu_id, qty, price],
                            (err4) => {
                                if (err4) {
                                    console.error("❌ Order item error:", err4);
                                    hasError = true;
                                }

                                completedItems++;
                                if (completedItems === items.length) {
                                    if (hasError) {
                                        return res.status(500).json({
                                            success: false,
                                            message: "Failed to insert some items"
                                        });
                                    }

                                    console.log(`✅ Order ${orderId} created, daily #${nextDailyNo}`);

                                    // --- 6. Return full order data for printing (with discount) ---
                                    res.json({
                                        success: true,
                                        message: "Order Created Successfully",
                                        orderId: orderId,
                                        daily_order_no: nextDailyNo,
                                        token_no: nextDailyNo,
                                        business_date: businessDateStr,
                                        table_no: table_no,
                                        waiter_id: waiter_id,
                                        total: total,
                                        discount: discount,   // 🔸 ADDED
                                        items: items
                                    });
                                }
                            }
                        );
                    });
                }
            );
        }
    });
});

// =========================
// CANCEL ORDER
// =========================
router.put("/cancel/:id", (req, res) => {
    const orderId = req.params.id;

    db.query(
        "UPDATE orders SET status = 'Cancelled' WHERE id = ? AND status = 'Pending'",
        [orderId],
        (err, result) => {
            if (err) {
                console.error("❌ Cancel Order Error:", err);
                return res.status(500).json({ success: false, message: err.message });
            }

            if (result.affectedRows === 0) {
                return res.status(400).json({ 
                    success: false, 
                    message: "Order cannot be cancelled – it may already be completed or cancelled." 
                });
            }

            console.log(`✅ Order ${orderId} cancelled`);
            res.json({ success: true, message: "Order cancelled successfully" });
        }
    );
});

// =========================
// BUSINESS DAY CALCULATOR (server fallback)
// =========================
function getBusinessDayRange() {
    const now = new Date();
    let start = new Date(now);
    start.setHours(BUSINESS_START_HOUR, 0, 0, 0);
    if (now.getHours() < BUSINESS_START_HOUR) {
        start.setDate(start.getDate() - 1);
    }
    const end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    return { start, end };
}

// =========================
// GET TODAY'S ORDERS (with discount column)
// =========================
router.get("/today", (req, res) => {
    let start, end;

    if (req.query.start && req.query.end) {
        start = req.query.start;
        end = req.query.end;
        console.log("📅 Using client business range:", { start, end });
    } else {
        const range = getBusinessDayRange();
        start = range.start;
        end = range.end;
        console.log("📅 Using server business range:", { 
            start: start.toLocaleString(), 
            end: end.toLocaleString() 
        });
    }

    // 🔸 DISCOUNT COLUMN ADDED TO SELECT
    const query = `
        SELECT o.id, o.table_no, o.total, o.discount, o.status, o.created_at, 
               w.name as waiter_name,
               o.daily_order_no, o.token_no, o.business_date
        FROM orders o
        LEFT JOIN waiters w ON o.waiter_id = w.id
        WHERE o.created_at >= ? AND o.created_at < ?
        ORDER BY o.created_at DESC
    `;
    db.query(query, [start, end], (err, results) => {
        if (err) {
            console.error("❌ Orders Query Error:", err);
            return res.status(500).json({ error: err.message });
        }

        if (!results || results.length === 0) return res.json([]);

        const promises = results.map(order => {
            return new Promise((resolve, reject) => {
                db.query(
                    `SELECT m.item_name AS name, oi.qty, oi.price 
                    FROM order_items oi 
                    JOIN menu m ON oi.menu_id = m.id 
                    WHERE oi.order_id = ?`,
                    [order.id],
                    (err2, items) => {
                        if (err2) reject(err2);
                        else {
                            order.items = items || [];
                            if (!order.total || order.total == 0) {
                                order.total = items.reduce((sum, item) => sum + (parseFloat(item.price) * parseInt(item.qty)), 0);
                            }
                            resolve(order);
                        }
                    }
                );
            });
        });

        Promise.all(promises)
            .then(finalOrders => res.json(finalOrders))
            .catch(err3 => {
                console.error("❌ Promise Error:", err3);
                res.status(500).json({ error: err3.message });
            });
    });
});

// =========================
// UPDATE ORDER STATUS (Complete)
// =========================
router.put("/update-status/:id", (req, res) => {
    const orderId = req.params.id;

    db.query(
        "UPDATE orders SET status='Completed' WHERE id=?",
        [orderId],
        (err) => {
            if (err) {
                console.error("❌ Status Update Error:", err);
                return res.status(500).json({ success: false, message: err.message });
            }
            console.log(`✅ Order ${orderId} marked as Completed`);
            res.json({ success: true, message: "Order Completed" });
        }
    );
});

// =========================
// 🖨️ PRINT KITCHEN TOKEN (58mm) – EXACT SAMPLE LAYOUT
// =========================
router.get("/print/:id", (req, res) => {
    const orderId = req.params.id;

    const orderQuery = `
        SELECT o.id, o.table_no, o.total, o.status, o.created_at,
               o.daily_order_no, o.token_no, o.business_date,
               w.name as waiter_name
        FROM orders o
        LEFT JOIN waiters w ON o.waiter_id = w.id
        WHERE o.id = ?
    `;

    const itemsQuery = `
        SELECT m.item_name, oi.qty, oi.price
        FROM order_items oi
        JOIN menu m ON oi.menu_id = m.id
        WHERE oi.order_id = ?
    `;

    db.query(orderQuery, [orderId], (err, orderResult) => {
        if (err) {
            console.error("❌ Print Fetch Order Error:", err);
            return res.status(500).send("Database error");
        }
        if (orderResult.length === 0) {
            return res.status(404).send("Order not found");
        }

        const order = orderResult[0];
        const tokenNo = order.daily_order_no || order.token_no || order.id;
        const created = new Date(order.created_at);
        
        const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        const day = created.getDate();
        const month = months[created.getMonth()];
        const year = created.getFullYear();
        const time = created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true }).replace(' ', '');
        const dateStr = `${day}${month}${year} ${time}`;

        db.query(itemsQuery, [orderId], (err2, items) => {
            if (err2) {
                console.error("❌ Print Fetch Items Error:", err2);
                return res.status(500).send("Database error");
            }

            const itemsHtml = items.map(item => `
                <div style="display: flex; justify-content: space-between;">
                    <span>${item.item_name}</span>
                    <span>${item.qty}</span>
                </div>
            `).join('');

            const html = `
            <!DOCTYPE html>
            <html>
            <head>
                <meta charset="UTF-8">
                <title>Kitchen Token #${tokenNo}</title>
                <style>
                    body {
                        font-family: 'Courier New', Courier, monospace;
                        width: 58mm;
                        margin: 0 auto;
                        padding: 3mm;
                        background: white;
                        color: black;
                        font-size: 11px;
                        line-height: 1.4;
                    }
                    .divider {
                        border-top: 1px dashed #000;
                        margin: 6px 0;
                    }
                    @media print {
                        @page { size: 58mm auto; margin: 0; }
                        body { margin: 0; padding: 3mm; }
                        button { display: none; }
                    }
                </style>
            </head>
            <body>
                <div style="font-weight: 700; font-size: 12px;">For : Fast food Deptr</div>
                <div class="divider"></div>

                <div style="font-size: 14px; font-weight: 700;">Service Slip - DI-</div>
                <div style="font-weight: 900; font-size: 18px;">Dine-In ${tokenNo}</div>

                <div style="margin-top: 8px;">Table # ${order.table_no}</div>
                <div>Table Server: ${order.waiter_name || 'N/A'}</div>

                <div class="divider"></div>

                <div style="display: flex; justify-content: space-between; font-weight: 700;">
                    <span>Item Name</span>
                    <span>Qty/Wt</span>
                </div>
                ${itemsHtml}

                <div class="divider"></div>

                <div>Operator : admin</div>
                <div style="white-space: nowrap;">Data Entry Date : ${dateStr}</div>
                <div style="white-space: nowrap;">Print Date : ${dateStr}</div>

                <div style="text-align: center; margin-top: 8px; font-size: 9px;">
                    Kitchen Copy • 58mm
                </div>

                <div style="text-align: center; margin-top: 12px;">
                    <button onclick="window.print()" style="padding: 8px 16px; background: #2563eb; color: white; border: none; border-radius: 4px;">🖨️ Print Token</button>
                    <button onclick="window.close()" style="padding: 8px 16px; background: #6b7280; color: white; border: none; border-radius: 4px;">✖ Close</button>
                </div>
                <script>window.onload = () => window.print();</script>
            </body>
            </html>
            `;

            res.send(html);
        });
    });
});

module.exports = router;