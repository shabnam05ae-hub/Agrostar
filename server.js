const express = require("express");
const session = require("express-session");
const bcrypt = require("bcryptjs");
const Database = require("better-sqlite3");
const path = require("path");

const app = express();
const db = new Database("agrostar.db");

const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use(session({
    secret: process.env.SESSION_SECRET || "change-this-secret",
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production"
    }
}));

app.use(express.static(path.join(__dirname, "public")));

// DATABASE TABLES

db.exec(`
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT DEFAULT 'customer'
);

CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price REAL NOT NULL,
    unit TEXT DEFAULT 'kg',
    stock INTEGER DEFAULT 0,
    image TEXT
);

CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    total REAL NOT NULL,
    address TEXT NOT NULL,
    payment_method TEXT NOT NULL,
    status TEXT DEFAULT 'Pending',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
);

CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_id INTEGER NOT NULL,
    product_id INTEGER NOT NULL,
    quantity INTEGER NOT NULL,
    price REAL NOT NULL
);
`);

// SAMPLE PRODUCTS

const productCount = db.prepare(
    "SELECT COUNT(*) AS count FROM products"
).get().count;

if (productCount === 0) {
    const insert = db.prepare(`
        INSERT INTO products
        (name, category, price, unit, stock, image)
        VALUES (?, ?, ?, ?, ?, ?)
    `);

    const products = [
        ["Rice", "Grains", 45, "kg", 100,
            "https://images.unsplash.com/photo-1586201375761-83865001e31c"],
        ["Wheat", "Grains", 35, "kg", 100,
            "https://images.unsplash.com/photo-1574323347407-f5e1ad6d020b"],
        ["Tomato", "Vegetables", 20, "kg", 100,
            "https://images.unsplash.com/photo-1546094096-0df4bcaaa337"],
        ["Potato", "Vegetables", 25, "kg", 100,
            "https://images.unsplash.com/photo-1518977676601-b53f82aba655"],
        ["Onion", "Vegetables", 30, "kg", 100,
            "https://images.unsplash.com/photo-1508747703725-719777637510"],
        ["Banana", "Fruits", 40, "dozen", 100,
            "https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e"],
        ["Apple", "Fruits", 120, "kg", 100,
            "https://images.unsplash.com/photo-1560806887-1e4cd0b6cbd6"],
        ["Milk", "Dairy", 30, "litre", 100,
            "https://images.unsplash.com/photo-1563636619-e9143da7973b"]
    ];

    for (const product of products) {
        insert.run(...product);
    }
}

// AUTHENTICATION MIDDLEWARE

function requireLogin(req, res, next) {
    if (!req.session.user) {
        return res.status(401).json({
            message: "Please login first"
        });
    }

    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.user || req.session.user.role !== "admin") {
        return res.status(403).json({
            message: "Admin access required"
        });
    }

    next();
}

// REGISTER

app.post("/api/register", async (req, res) => {
    try {
        const { name, email, password } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({
                message: "All fields are required"
            });
        }

        if (password.length < 8) {
            return res.status(400).json({
                message: "Password must be at least 8 characters"
            });
        }

        const hash = await bcrypt.hash(password, 12);

        const result = db.prepare(`
            INSERT INTO users (name, email, password)
            VALUES (?, ?, ?)
        `).run(name.trim(), email.toLowerCase(), hash);

        req.session.user = {
            id: result.lastInsertRowid,
            name: name.trim(),
            email: email.toLowerCase(),
            role: "customer"
        };

        res.json({
            message: "Registration successful",
            user: req.session.user
        });

    } catch (error) {
        res.status(400).json({
            message: "Email already registered or invalid information"
        });
    }
});

// LOGIN

app.post("/api/login", async (req, res) => {
    const { email, password } = req.body;

    const user = db.prepare(
        "SELECT * FROM users WHERE email = ?"
    ).get((email || "").toLowerCase());

    if (!user || !(await bcrypt.compare(password || "", user.password))) {
        return res.status(401).json({
            message: "Invalid email or password"
        });
    }

    req.session.user = {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
    };

    res.json({
        message: "Login successful",
        user: req.session.user
    });
});

// LOGOUT

app.post("/api/logout", (req, res) => {
    req.session.destroy(() => {
        res.json({ message: "Logged out successfully" });
    });
});

// CURRENT USER

app.get("/api/me", (req, res) => {
    res.json({
        user: req.session.user || null
    });
});

// GET PRODUCTS

app.get("/api/products", (req, res) => {
    const { search, category } = req.query;

    let query = "SELECT * FROM products WHERE stock > 0";
    const params = [];

    if (search) {
        query += " AND name LIKE ?";
        params.push(`%${search}%`);
    }

    if (category) {
        query += " AND category = ?";
        params.push(category);
    }

    const products = db.prepare(query).all(...params);

    res.json(products);
});

// ADD PRODUCT TO ADMIN CATALOG

app.post("/api/admin/products", requireAdmin, (req, res) => {
    const { name, category, price, unit, stock, image } = req.body;

    if (!name || !category || !Number.isFinite(Number(price)) ||
        Number(price) < 0 || !Number.isInteger(Number(stock)) ||
        Number(stock) < 0) {
        return res.status(400).json({
            message: "Invalid product details"
        });
    }

    const result = db.prepare(`
        INSERT INTO products
        (name, category, price, unit, stock, image)
        VALUES (?, ?, ?, ?, ?, ?)
    `).run(name, category, Number(price), unit || "kg",
        Number(stock), image || "");

    res.json({
        message: "Product added",
        id: result.lastInsertRowid
    });
});

// PLACE ORDER

app.post("/api/orders", requireLogin, (req, res) => {
    const { items, address, paymentMethod } = req.body;

    if (!Array.isArray(items) || items.length === 0 ||
        !address || !["COD", "UPI"].includes(paymentMethod)) {
        return res.status(400).json({
            message: "Invalid order details"
        });
    }

    const createOrder = db.transaction(() => {
        let total = 0;
        const orderProducts = [];

        for (const item of items) {
            const quantity = Number(item.quantity);

            if (!Number.isInteger(quantity) || quantity <= 0) {
                throw new Error("Invalid quantity");
            }

            const product = db.prepare(
                "SELECT * FROM products WHERE id = ?"
            ).get(Number(item.id));

            if (!product || product.stock < quantity) {
                throw new Error("Insufficient stock for " +
                    (product ? product.name : "product"));
            }

            total += product.price * quantity;

            orderProducts.push({
                product,
                quantity
            });
        }

        const result = db.prepare(`
            INSERT INTO orders
            (user_id, total, address, payment_method)
            VALUES (?, ?, ?, ?)
        `).run(
            req.session.user.id,
            total,
            address,
            paymentMethod
        );

        const orderId = result.lastInsertRowid;

        for (const item of orderProducts) {
            db.prepare(`
                INSERT INTO order_items
                (order_id, product_id, quantity, price)
                VALUES (?, ?, ?, ?)
            `).run(
                orderId,
                item.product.id,
                item.quantity,
                item.product.price
            );

            db.prepare(`
                UPDATE products
                SET stock = stock - ?
                WHERE id = ?
            `).run(item.quantity, item.product.id);
        }

        return orderId;
    });

    try {
        const orderId = createOrder();

        res.json({
            message: "Order placed successfully",
            orderId
        });

    } catch (error) {
        res.status(400).json({
            message: error.message
        });
    }
});

// CUSTOMER ORDER HISTORY

app.get("/api/orders", requireLogin, (req, res) => {
    const orders = db.prepare(`
        SELECT * FROM orders
        WHERE user_id = ?
        ORDER BY created_at DESC
    `).all(req.session.user.id);

    res.json(orders);
});

// ADMIN ORDER SUMMARY

app.get("/api/admin/summary", requireAdmin, (req, res) => {
    const totalProducts = db.prepare(
        "SELECT COUNT(*) AS count FROM products"
    ).get().count;

    const totalOrders = db.prepare(
        "SELECT COUNT(*) AS count FROM orders"
    ).get().count;

    const totalCustomers = db.prepare(
        "SELECT COUNT(*) AS count FROM users WHERE role = 'customer'"
    ).get().count;

    res.json({
        totalProducts,
        totalOrders,
        totalCustomers
    });
});

// ADMIN VIEW ORDERS

app.get("/api/admin/orders", requireAdmin, (req, res) => {
    const orders = db.prepare(`
        SELECT orders.*, users.name, users.email
        FROM orders
        JOIN users ON orders.user_id = users.id
        ORDER BY orders.created_at DESC
    `).all();

    res.json(orders);
});

// ADMIN UPDATE ORDER STATUS

app.patch("/api/admin/orders/:id", requireAdmin, (req, res) => {
    const { status } = req.body;

    const allowedStatuses = [
        "Pending",
        "Confirmed",
        "Packed",
        "Delivered",
        "Cancelled"
    ];

    if (!allowedStatuses.includes(status)) {
        return res.status(400).json({
            message: "Invalid order status"
        });
    }

    const result = db.prepare(`
        UPDATE orders SET status = ?
        WHERE id = ?
    `).run(status, req.params.id);

    res.json({
        message: result.changes
            ? "Order status updated"
            : "Order not found"
    });
});

// START SERVER

app.listen(PORT, () => {
    console.log(`AgroStar running at http://localhost:${PORT}`);
});