(() => {
    const API = "http://localhost:8080";
    const form = document.getElementById("import-form");
    const fileInput = document.getElementById("workbook");
    const button = document.getElementById("submit");
    const status = document.getElementById("status");
    const preview = document.getElementById("preview");
    let prepared = null;

    const fail = (message) => { throw new Error(message); };
    const required = (value, label) => {
        if (value === undefined || value === null || (typeof value === "string" && !value.trim())) fail(`Missing required value: ${label}.`);
        return typeof value === "string" ? value.trim() : value;
    };
    const number = (value, label, integer = false) => {
        const n = Number(required(value, label));
        if (!Number.isFinite(n) || n < 0 || (integer && !Number.isInteger(n))) fail(`Invalid value for ${label}.`);
        return n;
    };
    const sheetRows = (wb, name) => {
        if (!wb.Sheets[name]) fail(`The workbook is missing the '${name}' sheet.`);
        return XLSX.utils.sheet_to_json(wb.Sheets[name], { defval: null, raw: true });
    };
    const indexed = (rows, key, sheet) => {
        const map = new Map();
        rows.forEach(row => {
            const value = String(required(row[key], `${sheet}.${key}`));
            if (map.has(value)) fail(`Duplicate value '${value}' in the '${sheet}' sheet.`);
            map.set(value, row);
        });
        return map;
    };
    const isoDate = value => {
        if (value instanceof Date) return value.toISOString().slice(0, 19);
        if (typeof value === "number") return XLSX.SSF.parse_date_code(value) ? new Date(Date.UTC(1899, 11, 30) + value * 86400000).toISOString().slice(0, 19) : value;
        return value;
    };
    function prepare(workbook) {
        const products = sheetRows(workbook, "tb_product");
        const books = indexed(sheetRows(workbook, "tb_book"), "product_id", "tb_book");
        const toys = indexed(sheetRows(workbook, "tb_toy"), "product_id", "tb_toy");
        const bags = indexed(sheetRows(workbook, "tb_bag"), "product_id", "tb_bag");
        const stocks = indexed(sheetRows(workbook, "tb_stock"), "product_id", "tb_stock");
        const inputs = indexed(sheetRows(workbook, "tb_stock_input"), "stock_id", "tb_stock_input");
        const media = new Map();
        sheetRows(workbook, "tb_midia").forEach(row => {
            const id = String(required(row.product_id, "tb_midia.product_id"));
            if (!media.has(id)) media.set(id, []);
            media.get(id).push({ url: required(row.url, `media URL for ${id}`), description: required(row.description, `media description for ${id}`) });
        });
        if (!products.length) fail("No products were found in 'tb_product'.");
        const seen = new Set();
        return products.map(row => {
            const id = String(required(row.product_id, "tb_product.product_id"));
            if (seen.has(id)) fail(`Duplicate product ID '${id}'.`);
            seen.add(id);
            const type = String(required(row.product_type, `product type for ${id}`)).toLowerCase();
            const product = {
                product_type: type, name: required(row.name, `name for ${id}`), description: required(row.description, `description for ${id}`),
                price: number(row.price, `price for ${id}`), typeCoin: required(row.type_coin, `currency for ${id}`), category: required(row.category, `category for ${id}`),
                brand: required(row.brand, `brand for ${id}`), pricing: number(row.pricing, `pricing for ${id}`), midias: media.get(id) || []
            };
            if (type === "book") {
                const d = books.get(id); if (!d) fail(`Product '${id}' has no row in 'tb_book'.`);
                Object.assign(product, { synopsis: d.synopsis, page: number(d.page, `page count for ${id}`, true), author: required(d.author, `author for ${id}`), edition: d.edition, isbn: d.isbn,
                    categoryBoock: d.category_book, height: number(d.height, `height for ${id}`), width: number(d.width, `width for ${id}`), length: number(d.length, `length for ${id}`), weight: number(d.weight, `weight for ${id}`), publisherDate: isoDate(d.publisher_date) });
            } else if (type === "toy") {
                const d = toys.get(id); if (!d) fail(`Product '${id}' has no row in 'tb_toy'.`);
                const bool = (v, label) => { if (typeof v === "boolean") return v; if (typeof v === "string" && ["true", "false"].includes(v.toLowerCase())) return v.toLowerCase() === "true"; fail(`Invalid boolean: ${label}.`); };
                Object.assign(product, { toyType: required(d.toy_type, `toy type for ${id}`), ageRange: required(d.age_range, `age range for ${id}`), material: required(d.material, `material for ${id}`), batteryRequired: bool(d.battery_required, id), batteryIncluded: bool(d.battery_included, id) });
                if (d.number_of_pieces !== null && d.number_of_pieces !== undefined) product.numberOfPieces = number(d.number_of_pieces, `piece count for ${id}`, true);
            } else if (type === "bag") {
                const d = bags.get(id); if (!d) fail(`Product '${id}' has no row in 'tb_bag'.`);
                Object.assign(product, { volume: number(d.volume, `volume for ${id}`), color: required(d.color, `color for ${id}`) });
            } else fail(`Unsupported product type '${type}' for '${id}'.`);
            const stock = stocks.get(id); if (!stock) fail(`Product '${id}' has no row in 'tb_stock'.`);
            const stockId = String(required(stock.stock_id, `stock_id ${id}`));
            const input = inputs.get(stockId); if (!input) fail(`Stock '${stockId}' has no initial input row.`);
            const quantity = number(input.quantity, `initial stock quantity for ${id}`, true);
            if (quantity !== number(stock.total_quantity, `total stock for ${id}`, true) || quantity !== number(stock.quantity_available, `available stock for ${id}`, true)) fail(`Stock quantity mismatch for '${id}'.`);
            return { name: product.name, product, stock: { quantity, productQuality: required(input.product_quality, `quality for ${id}`), purchasePrice: number(input.purchase_price, `purchase price for ${id}`), coin: required(input.coin, `stock currency for ${id}`), supplier: required(input.supplier, `supplier for ${id}`) } };
        });
    }
    fileInput.addEventListener("change", async () => {
        prepared = null; button.disabled = true; button.querySelector("span").textContent = "Validate workbook"; preview.textContent = ""; status.className = "status"; status.textContent = "";
        if (!fileInput.files[0]) return;
        try {
            const data = await fileInput.files[0].arrayBuffer();
            prepared = prepare(XLSX.read(data, { type: "array", cellDates: true }));
            preview.textContent = `${prepared.length} products and initial stock entries are ready. Total units: ${prepared.reduce((sum, item) => sum + item.stock.quantity, 0)}.\n` + prepared.map(item => `• ${item.name}: ${item.stock.quantity} units`).join("\n");
            button.disabled = false;
        } catch (error) { prepared = null; status.className = "error"; status.textContent = error.message; }
    });
    form.addEventListener("submit", async event => {
        event.preventDefault();
        if (!prepared) return;
        if (button.querySelector("span").textContent === "Validate workbook") {
            button.querySelector("span").textContent = "Import now";
            status.textContent = "Review the preview, then click Import now to confirm and create the records.";
            return;
        }
        if (!window.confirm(`Import ${prepared.length} products and their initial stock? This creates records and should not be repeated for the same workbook.`)) return;
        button.disabled = true; status.className = "status"; status.textContent = "Signing in...";
        try {
            const login = await fetch(`${API}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: document.getElementById("email").value.trim(), password: document.getElementById("password").value }) });
            if (!login.ok) throw new Error("Sign-in failed. Check your email and password.");
            const auth = await login.json(); if (!auth.token) throw new Error("The API did not return an access token.");
            let done = 0;
            for (const item of prepared) {
                status.textContent = `Importing ${done + 1}/${prepared.length}: ${item.name}`;
                const response = await fetch(`${API}/adm/product`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token}` }, body: JSON.stringify(item.product) });
                if (!response.ok) throw new Error(`Could not create '${item.name}' (HTTP ${response.status}). Import stopped after ${done} products. Check the API before trying again.`);
                const result = await response.json();
                const findId = value => { if (!value) return null; if (Array.isArray(value)) { for (const entry of value) { const found = findId(entry); if (found) return found; } } else if (typeof value === "object") { for (const key of ["productId", "id", "product_id"]) if (typeof value[key] === "string" && value[key].trim()) return value[key].trim(); for (const key of ["product", "data", "result", "content"]) { const found = findId(value[key]); if (found) return found; } } return null; };
                const productId = findId(result);
                if (!productId) throw new Error(`Product '${item.name}' was submitted, but the API did not return its ID. Stock import stopped. Check the API before retrying the workbook.`);
                const stockResponse = await fetch(`${API}/adm/stock/input`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${auth.token}` }, body: JSON.stringify({ productId, ...item.stock }) });
                if (!stockResponse.ok) throw new Error(`Product '${item.name}' was created, but its stock entry failed (HTTP ${stockResponse.status}). Check the API before retrying.`);
                done++;
            }
            status.textContent = `Import complete: ${done} products and ${done} stock entries.`;
            document.getElementById("password").value = "";
            prepared = null;
            button.disabled = true;
            button.querySelector("span").textContent = "Import complete";
        } catch (error) { status.className = "status error"; status.textContent = error.message; }
        finally { document.getElementById("password").value = ""; if (prepared) button.disabled = false; }
    });
})();
