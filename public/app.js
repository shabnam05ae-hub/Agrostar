let cart = [];
let currentUser = null;
let authMode = "login";

const productList = document.getElementById("productList");

const authSection = document.getElementById("authSection");
const cartSection = document.getElementById("cartSection");

// API HELPER

async function api(url, options = {}) {
    const response = await fetch(url, {
        ...options,
        credentials: "same-origin",
        headers: {
            "Content-Type": "application/json",
            ...options.headers
        }
    });

    const data = await response.json();

    if (!response.ok) {
        throw new Error(data.message || "Something went wrong");
    }

    return data;
}

// LOAD PRODUCTS

async function loadProducts() {
    try {
        const search = document.getElementById("searchInput").value;
        const category = document.getElementById("categoryFilter").value;

        const params = new URLSearchParams();

        if (search) params.set("search", search);
        if (category) params.set("category", category);

        const products = await api(
            "/api/products?" + params.toString()
        );

        productList.innerHTML = "";

        if (products.length === 0) {
            productList.innerHTML = "<p>No products found.</p>";
            return;
        }

        products.forEach(product => {
            const card = document.createElement("div");
            card.className = "product-card";

            const image = document.createElement("img");
            image.src = product.image || "";
            image.alt = product.name;

            const title = document.createElement("h3");
            title.textContent = product.name;

            const categoryText = document.createElement("p");
            categoryText.textContent = product.category;

            const price = document.createElement("p");
            price.textContent =
                `₹${product.price} / ${product.unit}`;

            const stock = document.createElement("p");
            stock.textContent = `Available: ${product.stock}`;

            const button = document.createElement("button");
            button.textContent = "Add to Cart";

            button.addEventListener("click", () => {
                addToCart(product);
            });

            card.append(
                image,
                title,
                categoryText,
                price,
                stock,
                button
            );

            productList.appendChild(card);
        });

    } catch (error) {
        productList.textContent = error.message;
    }
}

// ADD TO CART

function addToCart(product) {
    const existing = cart.find(item => item.id === product.id);

    if (existing) {
        existing.quantity++;
    } else {
        cart.push({
            id: product.id,
            name: product.name,
            price: product.price,
            quantity: 1
        });
    }

    updateCart();
}

// UPDATE CART

function updateCart() {
    const count = cart.reduce(
        (sum, item) => sum + item.quantity,
        0
    );

    document.getElementById("cartCount").textContent = count;

    const cartItems = document.getElementById("cartItems");

    cartItems.innerHTML = "";

    let total = 0;

    cart.forEach(item => {
        total += item.price * item.quantity;

        const row = document.createElement("div");
        row.className = "cart-row";

        const name = document.createElement("span");
        name.textContent =
            `${item.name} × ${item.quantity}`;

        const price = document.createElement("span");
        price.textContent =
            `₹${item.price * item.quantity}`;

        const remove = document.createElement("button");
        remove.textContent = "Remove";

        remove.addEventListener("click", () => {
            cart = cart.filter(p => p.id !== item.id);
            updateCart();
        });

        row.append(name, price, remove);
        cartItems.appendChild(row);
    });

    document.getElementById("cartTotal").textContent = total;
}

// AUTH MODAL

function openAuth(mode) {
    authMode = mode;

    authSection.hidden = false;

    document.getElementById("authTitle").textContent =
        mode === "login" ? "Login" : "Create Account";

    document.getElementById("authSubmit").textContent =
        mode === "login" ? "Login" : "Register";

    document.getElementById("nameInput").hidden =
        mode === "login";

    document.getElementById("passwordInput").autocomplete =
        mode === "login" ? "current-password" : "new-password";

    document.getElementById("authMessage").textContent = "";
}

document.getElementById("loginBtn").onclick = () => {
    openAuth("login");
};

document.getElementById("registerBtn").onclick = () => {
    openAuth("register");
};

document.getElementById("closeAuth").onclick = () => {
    authSection.hidden = true;
};

// LOGIN AND REGISTER

document.getElementById("authForm").onsubmit = async event => {
    event.preventDefault();

    const name = document.getElementById("nameInput").value;
    const email = document.getElementById("emailInput").value;
    const password = document.getElementById("passwordInput").value;

    const message = document.getElementById("authMessage");

    try {
        const endpoint = authMode === "login"
            ? "/api/login"
            : "/api/register";

        const data = await api(endpoint, {
            method: "POST",
            body: JSON.stringify({
                name,
                email,
                password
            })
        });

        currentUser = data.user;

        message.textContent = data.message;

        authSection.hidden = true;

        updateUserInterface();

    } catch (error) {
        message.textContent = error.message;
    }
};

// USER INTERFACE

function updateUserInterface() {
    document.getElementById("loginBtn").hidden =
        Boolean(currentUser);

    document.getElementById("registerBtn").hidden =
        Boolean(currentUser);

    document.getElementById("logoutBtn").hidden =
        !currentUser;
}

// LOGOUT

document.getElementById("logoutBtn").onclick = async () => {
    try {
        await api("/api/logout", {
            method: "POST"
        });

        currentUser = null;
        updateUserInterface();

        alert("Logged out successfully");

    } catch (error) {
        alert(error.message);
    }
};

// OPEN CART

document.getElementById("cartBtn").onclick = () => {
    cartSection.hidden = false;
};

document.getElementById("closeCart").onclick = () => {
    cartSection.hidden = true;
};

// CHECKOUT

document.getElementById("checkoutBtn").onclick = async () => {
    const address = document.getElementById("addressInput").value;

    const paymentMethod =
        document.getElementById("paymentMethod").value;

    const message = document.getElementById("cartMessage");

    if (!currentUser) {
        message.textContent = "Please login before placing an order.";
        cartSection.hidden = true;
        openAuth("login");
        return;
    }

    if (cart.length === 0) {
        message.textContent = "Your cart is empty.";
        return;
    }

    if (!address.trim()) {
        message.textContent = "Please enter your delivery address.";
        return;
    }

    try {
        const data = await api("/api/orders", {
            method: "POST",
            body: JSON.stringify({
                items: cart.map(item => ({
                    id: item.id,
                    quantity: item.quantity
                })),
                address,
                paymentMethod
            })
        });

        message.textContent =
            `Order placed successfully! Order ID: ${data.orderId}`;

        cart = [];
        updateCart();
        loadProducts();

    } catch (error) {
        message.textContent = error.message;
    }
};

// SEARCH

document.getElementById("searchBtn").onclick = loadProducts;

document.getElementById("categoryFilter").onchange =
    loadProducts;

document.getElementById("searchInput").addEventListener(
    "keydown",
    event => {
        if (event.key === "Enter") {
            loadProducts();
        }
    }
);

// CHECK CURRENT LOGIN

async function checkLogin() {
    try {
        const data = await api("/api/me");

        currentUser = data.user;

        updateUserInterface();

    } catch (error) {
        console.error(error);
    }
}

// INITIALIZE

checkLogin();
loadProducts();
updateCart();