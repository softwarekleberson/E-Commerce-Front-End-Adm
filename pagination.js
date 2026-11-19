window.renderPagination = function (container, page, totalPages, onPageChange, totalItems) {
    container.replaceChildren();

    const pageCount = Math.max(1, Number(totalPages) || 1);
    const currentPage = Math.min(Math.max(0, page), pageCount - 1);
    const navigation = document.createElement("nav");
    navigation.className = "pagination";
    navigation.setAttribute("aria-label", "Pagination");

    const previous = document.createElement("button");
    previous.type = "button";
    previous.textContent = "Previous";
    previous.disabled = currentPage === 0;
    previous.addEventListener("click", () => onPageChange(currentPage - 1));

    const pageInfo = document.createElement("span");
    pageInfo.textContent = `Page ${currentPage + 1} of ${pageCount}`;
    if (Number.isFinite(totalItems)) {
        pageInfo.textContent += ` (${totalItems} items)`;
    }

    const next = document.createElement("button");
    next.type = "button";
    next.textContent = "Next";
    next.disabled = currentPage >= pageCount - 1;
    next.addEventListener("click", () => onPageChange(currentPage + 1));

    navigation.append(previous, pageInfo, next);
    container.appendChild(navigation);
};

window.getPageCount = function (data, items, page, pageSize) {
    if (Number.isFinite(data?.totalPages)) return Math.max(1, data.totalPages);
    if (data?.last === true) return page + 1;
    return page + (items.length === pageSize ? 2 : 1);
};

window.getItemCount = function (data) {
    return Number.isFinite(data?.totalElements) ? data.totalElements : undefined;
};
