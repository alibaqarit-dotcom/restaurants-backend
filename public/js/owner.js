// --------------------
// Helper: fetch API
// --------------------
async function fetchData(url, options = {}) {
    const res = await fetch(url, options);
    if (!res.ok) throw new Error("Network response was not ok");
    return await res.json();
}

// --------------------
// Logout
// --------------------
function logout() {
    localStorage.removeItem("user");
    window.location.href = "/";
}

// --------------------
// Format local Date object to YYYY-MM-DD HH:mm:ss (for SQL)
// --------------------
function formatLocalSQLDate(date) {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    const hours = String(date.getHours()).padStart(2, '0');
    const minutes = String(date.getMinutes()).padStart(2, '0');
    const seconds = String(date.getSeconds()).padStart(2, '0');
    return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

// --------------------
// Utility: get 5PM-based business day range (5PM → next day 5PM) in LOCAL time
// --------------------
function getBusinessDayRange(dateStr) {
    let date = dateStr ? new Date(dateStr + 'T00:00:00') : new Date();
    let start = new Date(date);
    start.setHours(17, 0, 0, 0);

    if (!dateStr) {
        const now = new Date();
        if (now.getHours() < 17) {
            start.setDate(start.getDate() - 1);
        }
    }

    let end = new Date(start.getTime() + 24 * 60 * 60 * 1000);
    return { start, end };
}

// --------------------
// Load Today Stats (with Profit) – uses fixed /day-wise endpoint
// --------------------
async function loadStats() {
    try {
        const { start, end } = getBusinessDayRange();
        const startStr = formatLocalSQLDate(start);
        const endStr = formatLocalSQLDate(end);
        const data = await fetchData(`/admin/report/day-wise?start=${startStr}&end=${endStr}`);
        const stats = data[0] || { total_orders: 0, total_revenue: 0, total_cost: 0, total_profit: 0, profit_margin: 0 };
        
        document.getElementById("total_orders").innerText = stats.total_orders;
        document.getElementById("total_revenue").innerText = "Rs" + (parseFloat(stats.total_revenue) || 0).toFixed(2);
        
        let profitCard = document.getElementById("profit_card");
        if (!profitCard) {
            const statsGrid = document.querySelector(".stats-grid");
            if (statsGrid) {
                const newCard = document.createElement("div");
                newCard.className = "stat-card";
                newCard.id = "profit_card";
                newCard.innerHTML = `
                    <div class="stat-icon">
                        <i class="fas fa-chart-line"></i>
                    </div>
                    <div class="stat-content">
                        <h4>Today's Profit</h4>
                        <div>
                            <span class="stat-number" id="total_profit">Rs0</span>
                            <span class="stat-label" id="profit_margin">(0%)</span>
                        </div>
                    </div>
                `;
                statsGrid.appendChild(newCard);
            }
        }
        document.getElementById("total_profit").innerText = "Rs" + (parseFloat(stats.total_profit) || 0).toFixed(2);
        const marginEl = document.getElementById("profit_margin");
        if (marginEl) marginEl.innerText = `(${stats.profit_margin || 0}%)`;
        
    } catch(err) {
        console.error("❌ Stats Error:", err);
    }
}

// --------------------
// Load Waiters
// --------------------
async function loadWaiters() {
    try {
        const waiters = await fetchData("/admin/waiters");
        const tbody = document.getElementById("waiter_table_body");
        tbody.innerHTML = "";
        waiters.forEach(w => {
            const tr = document.createElement("tr");
            tr.innerHTML = `<td>${w.name}</td>`;
            tbody.appendChild(tr);
        });
    } catch(err) {
        console.error("❌ Waiters Error:", err);
    }
}

// --------------------
// Add Waiter
// --------------------
async function addWaiter() {
    const name = document.getElementById("waiter_name").value.trim();
    if(!name) return alert("Enter waiter name");

    try {
        await fetchData("/admin/add-waiter", {
            method: "POST",
            headers: {"Content-Type":"application/json"},
            body: JSON.stringify({name})
        });
        document.getElementById("waiter_name").value = "";
        loadWaiters();
    } catch(err) {
        console.error("❌ Add Waiter Error:", err);
        alert("Failed to add waiter");
    }
}

// --------------------
// Load Menu (with cost price)
// --------------------
async function loadMenu() {
    try {
        const menu = await fetchData("/admin/menu");
        const tbody = document.getElementById("menu_table_body");
        tbody.innerHTML = "";
        menu.forEach(item => {
            const tr = document.createElement("tr");
            tr.innerHTML = `
                <td>${item.item_name}</td>
                <td>Rs${parseFloat(item.price).toFixed(2)}</td>
                <td>Rs${parseFloat(item.cost_price || 0).toFixed(2)}</td>
                <td>Rs${(parseFloat(item.price) - parseFloat(item.cost_price || 0)).toFixed(2)}</td>
            `;
            tbody.appendChild(tr);
        });
    } catch(err) {
        console.error("❌ Menu Error:", err);
    }
}

// --------------------
// Add Menu Item (with cost price)
// --------------------
async function addMenu() {
    const name = document.getElementById("menu_name").value.trim();
    const price = Number(document.getElementById("menu_price").value);
    const cost = Number(document.getElementById("menu_cost").value) || 0;
    if(!name || !price) return alert("Enter valid item name and price");

    try {
        await fetchData("/admin/add-item", {
            method:"POST",
            headers:{"Content-Type":"application/json"},
            body: JSON.stringify({name, price, cost_price: cost})
        });
        document.getElementById("menu_name").value = "";
        document.getElementById("menu_price").value = "";
        document.getElementById("menu_cost").value = "";
        loadMenu();
    } catch(err) {
        console.error("❌ Add Menu Error:", err);
        alert("Failed to add menu item");
    }
}

// --------------------
// Load Waiter Report (with profit) – uses fixed endpoint
// --------------------
async function loadWaiterReport() {
    const dateStr = document.getElementById("report_date").value;
    if(!dateStr) return alert("Select a date");

    const { start, end } = getBusinessDayRange(dateStr);
    const startStr = formatLocalSQLDate(start);
    const endStr = formatLocalSQLDate(end);

    try {
        const report = await fetchData(`/admin/report/waiter-wise?start=${startStr}&end=${endStr}`);
        const tbody = document.getElementById("report_table_body");
        tbody.innerHTML = "";

        if(report.length === 0 || report.every(r => r.total_orders === 0)) {
            const tr = document.createElement("tr");
            tr.innerHTML = `<td colspan="6" style="text-align:center">No sales found for this day</td>`;
            tbody.appendChild(tr);
            return;
        }

        report.forEach(r => {
            const tr = document.createElement("tr");
            tr.innerHTML = 
                `<td>${r.waiter_name}</td>
                <td>${r.total_orders}</td>
                <td>Rs${parseFloat(r.total_revenue || 0).toFixed(2)}</td>
                <td>Rs${parseFloat(r.total_cost || 0).toFixed(2)}</td>
                <td>Rs${parseFloat(r.total_profit || 0).toFixed(2)}</td>
                <td>${r.profit_margin || 0}%</td>`;
            tbody.appendChild(tr);
        });
    } catch(err) {
        console.error("❌ Report Error:", err);
        alert("Failed to load report");
    }
}

// ========== DAILY SALES DETAIL REPORT – NET SALES, NET PROFIT, DISCOUNT DISTRIBUTION ==========

// --------------------
// Load Daily Sales Detail Report
// --------------------
async function loadDailySalesDetail() {
    const dateStr = document.getElementById("sales_detail_date").value;
    if(!dateStr) return alert("Please select a date");

    const { start, end } = getBusinessDayRange(dateStr);
    const startStr = formatLocalSQLDate(start);
    const endStr = formatLocalSQLDate(end);

    try {
        const itemSales = await fetchData(`/admin/report/item-sales?start=${startStr}&end=${endStr}`);
        updateSalesSummary(itemSales);
        displayItemSalesTable(itemSales);
    } catch(err) {
        console.error("❌ Daily Sales Detail Error:", err);
        alert("Failed to load sales details");
    }
}

// --------------------
// Update Sales Summary Cards – NET PROFIT (Net Sales − Total Cost)
// --------------------
function updateSalesSummary(itemSales) {
    let totalOrders = 0;
    let totalRevenue = 0;      // net sales after discount
    let totalCost = 0;
    let totalItems = 0;

    const orderIds = new Set();
    const orderTotals = new Map(); // order_id -> net total

    itemSales.forEach(item => {
        orderIds.add(item.order_id);
        totalItems += parseInt(item.qty || 0);
        totalCost += parseFloat(item.item_cost || 0);
        
        if (!orderTotals.has(item.order_id)) {
            orderTotals.set(item.order_id, parseFloat(item.order_total || 0));
        }
    });

    totalOrders = orderIds.size;
    totalRevenue = Array.from(orderTotals.values()).reduce((sum, val) => sum + val, 0);
    const totalProfit = totalRevenue - totalCost;   // ✅ NET PROFIT
    const margin = totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100).toFixed(1) : 0;

    // Update summary cards
    document.getElementById("detail_total_orders").innerText = totalOrders;
    document.getElementById("detail_net_sales").innerText = "Rs" + totalRevenue.toFixed(2);
    document.getElementById("detail_total_items").innerText = totalItems;
    document.getElementById("detail_total_cost").innerText = "Rs" + totalCost.toFixed(2);
    document.getElementById("detail_total_profit").innerText = "Rs" + totalProfit.toFixed(2);
    document.getElementById("detail_profit_margin").innerText = `(${margin}%)`;
}

// --------------------
// Display Item Sales Table – NET REVENUE PER ITEM (discount distributed proportionally)
// --------------------
function displayItemSalesTable(itemSales) {
    const tbody = document.getElementById("item_sales_body");
    tbody.innerHTML = "";

    if (!itemSales || itemSales.length === 0) {
        const tr = document.createElement("tr");
        tr.innerHTML = `<td colspan="8" style="text-align:center">No items sold on this day</td>`;
        tbody.appendChild(tr);
        return;
    }

    // --- Group raw data by order ---
    const ordersMap = new Map(); // order_id -> { grossTotal, netTotal, items: [] }
    itemSales.forEach(item => {
        const orderId = item.order_id;
        if (!ordersMap.has(orderId)) {
            ordersMap.set(orderId, {
                grossTotal: 0,
                netTotal: parseFloat(item.order_total || 0),
                items: []
            });
        }
        const order = ordersMap.get(orderId);
        const revenue = parseFloat(item.item_revenue || 0);
        order.grossTotal += revenue;
        order.items.push({
            name: item.item_name,
            qty: parseInt(item.qty || 0),
            selling_price: parseFloat(item.selling_price || 0),
            cost_price: parseFloat(item.cost_price || 0),
            revenue: revenue,
            cost: parseFloat(item.item_cost || 0),
            profit: parseFloat(item.item_profit || 0)
        });
    });

    // --- Distribute discount proportionally and aggregate by item name ---
    const itemMap = new Map(); // item_name -> { qty, revenue, cost, profit, ... }

    ordersMap.forEach(order => {
        const ratio = order.grossTotal > 0 ? order.netTotal / order.grossTotal : 0;
        order.items.forEach(item => {
            const key = item.name;
            const netRevenue = item.revenue * ratio;
            const netProfit = netRevenue - item.cost;  // net profit after discount

            if (itemMap.has(key)) {
                const existing = itemMap.get(key);
                existing.qty += item.qty;
                existing.revenue += netRevenue;
                existing.cost += item.cost;
                existing.profit += netProfit;
                // selling_price and cost_price remain the same per unit (average)
                existing.selling_price = (existing.selling_price + item.selling_price) / 2; // simple avg
                existing.cost_price = (existing.cost_price + item.cost_price) / 2;
            } else {
                itemMap.set(key, {
                    name: item.name,
                    qty: item.qty,
                    selling_price: item.selling_price,
                    cost_price: item.cost_price,
                    revenue: netRevenue,
                    cost: item.cost,
                    profit: netProfit
                });
            }
        });
    });

    // --- Convert to array and sort by revenue ---
    const sortedItems = Array.from(itemMap.values()).sort((a, b) => b.revenue - a.revenue);
    let totalRevenue = 0, totalCost = 0, totalProfit = 0, totalQty = 0;

    sortedItems.forEach(item => {
        totalRevenue += item.revenue;
        totalCost += item.cost;
        totalProfit += item.profit;
        totalQty += item.qty;

        const margin = item.revenue > 0 ? ((item.profit / item.revenue) * 100).toFixed(1) : 0;

        const tr = document.createElement("tr");
        tr.innerHTML = 
            `<td>${item.name}</td>
            <td class="text-center">${item.qty}</td>
            <td class="text-right">Rs${item.selling_price.toFixed(2)}</td>
            <td class="text-right">Rs${item.cost_price.toFixed(2)}</td>
            <td class="text-right">Rs${item.revenue.toFixed(2)}</td>
            <td class="text-right">Rs${item.cost.toFixed(2)}</td>
            <td class="text-right">Rs${item.profit.toFixed(2)}</td>
            <td class="text-center">${margin}%</td>`;
        tbody.appendChild(tr);
    });

    // --- Add total row ---
    const totalMargin = totalRevenue > 0 ? ((totalProfit / totalRevenue) * 100).toFixed(1) : 0;
    const totalTr = document.createElement("tr");
    totalTr.className = "total-row";
    totalTr.innerHTML = 
        `<td><strong>TOTAL</strong></td>
        <td class="text-center"><strong>${totalQty}</strong></td>
        <td class="text-right"></td>
        <td class="text-right"></td>
        <td class="text-right"><strong>Rs${totalRevenue.toFixed(2)}</strong></td>
        <td class="text-right"><strong>Rs${totalCost.toFixed(2)}</strong></td>
        <td class="text-right"><strong>Rs${totalProfit.toFixed(2)}</strong></td>
        <td class="text-center"><strong>${totalMargin}%</strong></td>`;
    tbody.appendChild(totalTr);
}

// --------------------
// Init
// --------------------
window.onload = () => {
    loadStats();
    loadWaiters();
    loadMenu();

    // Add cost price input field to menu form
    const menuForm = document.querySelector(".form-section:has(#menu_name)");
    if (menuForm) {
        const priceGroup = menuForm.querySelector(".form-group:has(#menu_price)");
        if (priceGroup) {
            const costGroup = document.createElement("div");
            costGroup.className = "form-group";
            costGroup.innerHTML = `
                <label><i class="fas fa-coins"></i> Cost Price (Rs)</label>
                <input type="number" id="menu_cost" class="form-control" placeholder="0.00" step="0.01" min="0">
            `;
            priceGroup.parentNode.insertBefore(costGroup, priceGroup.nextSibling);
        }
    }

    // Default date = start of current business day (LOCAL YYYY-MM-DD)
    const { start } = getBusinessDayRange();
    const defaultDate = `${start.getFullYear()}-${String(start.getMonth()+1).padStart(2,'0')}-${String(start.getDate()).padStart(2,'0')}`;

    const reportDateInput = document.getElementById("report_date");
    if (reportDateInput) reportDateInput.value = defaultDate;

    const salesDetailDateInput = document.getElementById("sales_detail_date");
    if (salesDetailDateInput) salesDetailDateInput.value = defaultDate;

    setTimeout(() => {
        loadWaiterReport();
        loadDailySalesDetail();
    }, 200);
};