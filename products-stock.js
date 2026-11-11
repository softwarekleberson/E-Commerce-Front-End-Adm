(() => {
    const API = "http://localhost:8080";
    const body = document.getElementById("products-body");
    const feedback = document.getElementById("feedback");
    const search = document.getElementById("search");
    const refreshButton = document.getElementById("refresh");
    let rows = [];

    const escapeHtml = value => String(value ?? "—").replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    const get = (object, ...keys) => {
        for (const key of keys) if (object?.[key] !== undefined && object[key] !== null) return object[key];
        return null;
    };
    const unwrap = value => {
        if (Array.isArray(value)) return value;
        if (!value || typeof value !== "object") return [];
        for (const key of ["content", "items", "products", "stocks", "data", "result", "results"]) {
            if (value[key] !== undefined) {
                const found = unwrap(value[key]);
                if (found.length || Array.isArray(value[key])) return found;
            }
        }
        return Object.keys(value).some(key => ["id", "productId", "product_id"].includes(key)) ? [value] : [];
    };
    const productId = item => String(get(item, "productId", "product_id", "id") ?? get(item?.product, "id", "productId", "product_id") ?? "");
    const numeric = value => {
        const number = Number(value);
        return Number.isFinite(number) ? number : 0;
    };
    const money = (value, currency) => {
        if (value === null || value === undefined || value === "") return "—";
        const amount = numeric(value);
        try { return new Intl.NumberFormat(undefined, { style: "currency", currency: currency || "USD" }).format(amount); }
        catch { return `${amount.toFixed(2)} ${currency || ""}`.trim(); }
    };
    async function loadCollection(path, token) {
        const response = await fetch(`${API}${path}`, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } });
        const text = await response.text();
        if (!response.ok) {
            let detail = text;
            try {
                const payload = JSON.parse(text);
                detail = payload.message || payload.error || payload.detail || text;
            } catch { /* The response body may be plain text. */ }
            throw new Error(`${path} returned HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
        }
        if (!text) return [];
        return unwrap(JSON.parse(text));
    }
    function render() {
        const term = search.value.trim().toLowerCase();
        const filtered = rows.filter(row => [row.name, row.id, row.type, row.category, row.supplier, row.quality].some(value => String(value ?? "").toLowerCase().includes(term)));
        document.getElementById("result-count").textContent = `${filtered.length} of ${rows.length} products`;
        if (!filtered.length) {
            body.innerHTML = `<tr><td class="empty" colspan="8">${rows.length ? "No products match your search." : "No products found."}</td></tr>`;
            return;
        }
        body.innerHTML = filtered.map(row => {
            const empty = row.available <= 0;
            return `<tr>
                <td>${escapeHtml(row.name)}<span class="product-id">${escapeHtml(row.id)}</span></td>
                <td>${escapeHtml(row.type)}</td>
                <td>${escapeHtml(row.category)}</td>
                <td>${escapeHtml(money(row.price, row.currency))}</td>
                <td><span class="stock-pill${empty ? " empty" : ""}">${escapeHtml(row.available)}</span></td>
                <td>${escapeHtml(row.total)}</td>
                <td>${escapeHtml(row.supplier)}</td>
                <td>${escapeHtml(row.quality)}</td>
            </tr>`;
        }).join("");
    }
    async function load() {
        const token = localStorage.getItem("token");
        if (!token) { window.location.href = "login.html"; return; }
        refreshButton.disabled = true;
        feedback.textContent = "";
        body.innerHTML = '<tr><td class="loading" colspan="8">Loading products and inventory…</td></tr>';
        try {
            const [activeProducts, inactiveProducts, stocks] = await Promise.all([
                loadCollection("/adm/product?size=100", token),
                loadCollection("/adm/product/inactive?size=100", token),
                loadCollection("/adm/stock", token)
            ]);
            const products = [...activeProducts, ...inactiveProducts];
            const stocksByProduct = new Map();
            stocks.forEach(stock => {
                const id = productId(stock);
                if (!id) return;
                if (!stocksByProduct.has(id)) stocksByProduct.set(id, []);
                stocksByProduct.get(id).push(stock);
            });
            rows = products.map(product => {
                const id = productId(product);
                const productStocks = stocksByProduct.get(id) || [];
                const embedded = get(product, "stock", "inventory", "stocks");
                const allStocks = productStocks.length ? productStocks : (Array.isArray(embedded) ? embedded : embedded ? [embedded] : []);
                const available = allStocks.reduce((sum, stock) => sum + numeric(get(stock, "quantityAvailable", "quantity_available", "availableQuantity", "available", "quantity")), 0);
                const total = allStocks.reduce((sum, stock) => sum + numeric(get(stock, "totalQuantity", "total_quantity", "quantity", "stockQuantity")), 0);
                const firstStock = allStocks[0] || {};
                const inputs = get(firstStock, "productInputs", "inputs") || [];
                const latestInput = Array.isArray(inputs) ? inputs[inputs.length - 1] || {} : inputs;
                return {
                    id, name: get(product, "name", "productName") || "Unnamed product",
                    type: get(product, "product_type", "productType", "type") || "—",
                    category: get(product, "category", "categoryBook", "categoryBoock") || "—",
                    price: get(product, "price", "sellingPrice"), currency: get(product, "typeCoin", "type_coin", "currency"),
                    available: Math.max(0, available), total: Math.max(0, total),
                    supplier: get(latestInput, "supplier") || get(firstStock, "supplier") || "—",
                    quality: get(latestInput, "productQuality", "product_quality") || get(firstStock, "productQuality", "product_quality") || "—"
                };
            });
            document.getElementById("product-count").textContent = products.length.toLocaleString();
            document.getElementById("unit-count").textContent = rows.reduce((sum, row) => sum + row.available, 0).toLocaleString();
            document.getElementById("empty-count").textContent = rows.filter(row => row.available <= 0).length.toLocaleString();
            render();
        } catch (error) {
            rows = [];
            document.getElementById("product-count").textContent = "—";
            document.getElementById("unit-count").textContent = "—";
            document.getElementById("empty-count").textContent = "—";
            body.innerHTML = '<tr><td class="empty" colspan="8">Could not load products and inventory.</td></tr>';
            feedback.textContent = `${error.message} Check that the API provides GET /adm/product and GET /adm/stock for administrators.`;
        } finally { refreshButton.disabled = false; }
    }
    search.addEventListener("input", render);
    refreshButton.addEventListener("click", load);
    load();
})();
