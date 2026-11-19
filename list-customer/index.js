const tableBody = document.getElementById("customers-table-body");
const filterActiveBtn = document.getElementById("filter-active");
const filterInactiveBtn = document.getElementById("filter-inactive");
const filterAllBtn = document.getElementById("filter-all");
const searchInput = document.getElementById("search");
const paginationElement = document.getElementById("pagination");
const PAGE_SIZE = 50;

let allCustomers = []; // Armazena a lista de clientes extraída do "content"
let currentPage = 0;
let totalPages = 1;
let totalItems;
let activeFilter = "all";

function formatDate(dateString) {
    const date = new Date(dateString);
    return date.toLocaleDateString("pt-BR");
}

function createTableRow(customer) {
    const tr = document.createElement("tr");
    tr.innerHTML = `
        <td class="px-4 py-2 border-b">${customer.id}</td>
        <td class="px-4 py-2 border-b">${customer.systemClientStatus ? "Yes" : "No"}</td>
        <td class="px-4 py-2 border-b">${formatDate(customer.birth)}</td>
        <td class="px-4 py-2 border-b">${customer.name}</td>
        <td class="px-4 py-2 border-b">${customer.gender}</td>
        <td class="px-4 py-2 border-b">${customer.email.email}</td>
        <td class="px-4 py-2 border-b">(${customer.phone.ddd}) ${customer.phone.phone}</td>
    `;
    return tr;
}

function renderCustomers(customers) {
    tableBody.innerHTML = "";
    
    // Verificação de segurança: se customers não for array ou estiver vazio
    if (!Array.isArray(customers) || customers.length === 0) {
        tableBody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-gray-500">No customers found</td></tr>`;
        return;
    }

    customers.forEach(customer => {
        tableBody.appendChild(createTableRow(customer));
    });
}

async function loadCustomers() {
    const token = localStorage.getItem("token");

    if (!token) {
        alert("Authentication token not found. Please log in again.");
        window.location.href = "/login.html";
        return;
    }

    try {
        const response = await fetch(`http://localhost:8080/adm?page=${currentPage}&size=${PAGE_SIZE}`, {
            headers: {
                "Authorization": `Bearer ${token}`
            }
        });

        if (!response.ok) {
            throw new Error(`Error ${response.status}: Unable to fetch customers`);
        }

        const data = await response.json();
        
        // CORREÇÃO AQUI: Extraindo o array de dentro da propriedade 'content'
        allCustomers = Array.isArray(data) ? data : data.content || [];
        totalPages = window.getPageCount(data, allCustomers, currentPage, PAGE_SIZE);
        totalItems = window.getItemCount(data);
        
        renderFilteredCustomers();
        window.renderPagination(paginationElement, currentPage, totalPages, page => {
            currentPage = page;
            loadCustomers();
        }, totalItems);
    } catch (error) {
        console.error("Error loading customers:", error);
        tableBody.innerHTML = `<tr><td colspan="7" class="text-center py-4 text-red-500">Error loading customers</td></tr>`;
        paginationElement?.replaceChildren();
    }
}

function renderFilteredCustomers() {
    let customers = allCustomers;
    if (activeFilter === "active") {
        customers = customers.filter(customer => customer.systemClientStatus === true);
    } else if (activeFilter === "inactive") {
        customers = customers.filter(customer => customer.systemClientStatus === false);
    }

    const query = searchInput.value.toLowerCase();
    if (query) {
        customers = customers.filter(customer =>
            customer.name.toLowerCase().includes(query) ||
            customer.email.email.toLowerCase().includes(query) ||
            customer.phone.phone.includes(query)
        );
    }
    renderCustomers(customers);
}

filterActiveBtn.addEventListener("click", () => {
    activeFilter = "active";
    renderFilteredCustomers();
});
filterInactiveBtn.addEventListener("click", () => {
    activeFilter = "inactive";
    renderFilteredCustomers();
});
filterAllBtn.addEventListener("click", () => {
    activeFilter = "all";
    renderFilteredCustomers();
});

// 🔎 Busca dinâmica
searchInput.addEventListener("input", renderFilteredCustomers);

// 🚀 Inicializa
window.addEventListener("DOMContentLoaded", loadCustomers);