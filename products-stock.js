(() => {
    const API = "http://localhost:8080";
    const body = document.getElementById("products-body");
    const feedback = document.getElementById("feedback");
    const search = document.getElementById("search");
    const refreshButton = document.getElementById("refresh");
    const pagination = document.getElementById("pagination");
    const PAGE_SIZE = 50;
    let rows = [];
    let currentPage = 0;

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
    async function loadCollection(path, token, page) {
        const url = new URL(`${API}${path}`);
        if (page !== undefined) {
            url.searchParams.set("page", String(page));
            url.searchParams.set("size", String(PAGE_SIZE));
        }
        const response = await fetch(url, { headers: { Accept: "application/json", Authorization: `Bearer ${token}` } });
        const text = await response.text();
        if (!response.ok) {
            let detail = text;
            try {
                const payload = JSON.parse(text);
                detail = payload.message || payload.error || payload.detail || text;
            } catch { /* The response body may be plain text. */ }
            throw new Error(`${path} returned HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
        }
        const data = text ? JSON.parse(text) : [];
        return { items: unwrap(data), data };
    }
    async function loadAllProducts(path, token) {
        const items = [];
        const seen = new Set();
        let page = 0;
        while (true) {
            const result = await loadCollection(path, token, page);
            const newItems = result.items.filter(item => {
                const id = productId(item);
                const key = id || JSON.stringify(item);
                if (seen.has(key)) return false;
                seen.add(key);
                return true;
            });
            items.push(...newItems);

            if (result.data?.last === true ||
                (Number.isFinite(result.data?.totalPages) && page + 1 >= result.data.totalPages) ||
                result.items.length < PAGE_SIZE ||
                newItems.length === 0) {
                return items;
            }
            page += 1;
        }
    }
    function render() {
        const term = search.value.trim().toLowerCase();
        const filtered = rows.filter(row => [row.name, row.id, row.type, row.category, row.supplier, row.quality].some(value => String(value ?? "").toLowerCase().includes(term)));
        document.getElementById("result-count").textContent = `${filtered.length} of ${rows.length} products`;
        const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
        currentPage = Math.min(currentPage, totalPages - 1);
        if (!filtered.length) {
            body.innerHTML = `<tr><td class="empty" colspan="8">${rows.length ? "No products match your search." : "No products found."}</td></tr>`;
        } else {
            body.innerHTML = filtered.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map(row => {
                const empty = row.available <= 0;
                return `<tr>
                    <td>${escapeHtml(row.name)}<span class="product-id">${escapeHtml(row.id)}</span></td>
                    <td>${escapeHtml(row.type)}</td>
                    <td>${escapeHtml(row.category)}</td>
                    <td>${escapeHtml(money(row.price, row.currency))}</td>
                    <td><span class="stock-pill${empty ? " empty" : ""}">${escapeHtml(row.available)}</span></td>
                    <td>${escapeHtml(row.total)}</td>
                    <td>${escapeHtml(row.supplier)}</td>
                </tr>`;
            }).join("");
        }
        window.renderPagination(pagination, currentPage, totalPages, page => {
            currentPage = page;
            render();
        }, filtered.length);
    }
    async function load() {
        const token = localStorage.getItem("token");
        if (!token) { window.location.href = "login.html"; return; }
        refreshButton.disabled = true;
        feedback.textContent = "";
        body.innerHTML = '<tr><td class="loading" colspan="8">Loading products and inventory…</td></tr>';
        try {
            const [activeProducts, inactiveProducts, stockResult] = await Promise.all([
                loadAllProducts("/adm/product", token),
                loadAllProducts("/adm/product/inactive", token),
                loadCollection("/adm/stock", token)
            ]);
            const products = [...activeProducts, ...inactiveProducts];
            const stocks = stockResult.items;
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
            pagination.replaceChildren();
        } finally { refreshButton.disabled = false; }
    }
    search.addEventListener("input", () => {
        currentPage = 0;
        render();
    });
    refreshButton.addEventListener("click", load);
    load();
})();
