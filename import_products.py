#!/usr/bin/env python3
"""Import products and their initial stock from the store workbook."""

from __future__ import annotations

import getpass
import json
import os
import sys
from datetime import date, datetime
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

try:
    from openpyxl import load_workbook
except ImportError:
    print("Missing dependency: openpyxl. Install it with: python -m pip install openpyxl", file=sys.stderr)
    raise SystemExit(2)


API_BASE = os.environ.get("API_BASE_URL", "http://localhost:8080").rstrip("/")
DEFAULT_WORKBOOK = Path(__file__).resolve().parent.parent / "produtos.xlsx"


def read_table(workbook, sheet_name):
    if sheet_name not in workbook.sheetnames:
        raise ValueError(f"The workbook is missing the '{sheet_name}' sheet.")
    rows = workbook[sheet_name].iter_rows(values_only=True)
    headers = next(rows, None)
    if not headers:
        raise ValueError(f"The '{sheet_name}' sheet is empty.")
    return [dict(zip(headers, row)) for row in rows if any(value is not None for value in row)]


def required(value, label):
    if value is None or (isinstance(value, str) and not value.strip()):
        raise ValueError(f"Missing value for {label}.")
    return value.strip() if isinstance(value, str) else value


def number(value, label, integer=False):
    value = required(value, label)
    result = int(value) if integer else float(value)
    if result < 0:
        raise ValueError(f"{label} cannot be negative.")
    return result


def as_iso(value):
    if isinstance(value, datetime):
        return value.isoformat()
    if isinstance(value, date):
        return datetime.combine(value, datetime.min.time()).isoformat()
    return value


def as_boolean(value, label):
    if isinstance(value, bool):
        return value
    if isinstance(value, str) and value.lower() in {"true", "false"}:
        return value.lower() == "true"
    raise ValueError(f"Invalid boolean for {label}: {value!r}.")


def index_by(rows, key, sheet_name):
    indexed = {}
    for row in rows:
        value = required(row.get(key), f"{sheet_name}.{key}")
        if value in indexed:
            raise ValueError(f"Duplicate {key} '{value}' in '{sheet_name}'.")
        indexed[value] = row
    return indexed


def prepare_import(workbook_path):
    workbook = load_workbook(workbook_path, read_only=True, data_only=True)
    products = read_table(workbook, "tb_product")
    books = index_by(read_table(workbook, "tb_book"), "product_id", "tb_book")
    toys = index_by(read_table(workbook, "tb_toy"), "product_id", "tb_toy")
    bags = index_by(read_table(workbook, "tb_bag"), "product_id", "tb_bag")
    stocks = index_by(read_table(workbook, "tb_stock"), "product_id", "tb_stock")
    stock_inputs = index_by(read_table(workbook, "tb_stock_input"), "stock_id", "tb_stock_input")
    media_by_product = {}
    for media in read_table(workbook, "tb_midia"):
        product_id = required(media.get("product_id"), "tb_midia.product_id")
        media_by_product.setdefault(product_id, []).append({
            "url": required(media.get("url"), f"media URL for {product_id}"),
            "description": required(media.get("description"), f"media description for {product_id}"),
        })

    if not products:
        raise ValueError("No products were found in 'tb_product'.")

    prepared = []
    seen_ids = set()
    for row in products:
        source_id = required(row.get("product_id"), "tb_product.product_id")
        if source_id in seen_ids:
            raise ValueError(f"Duplicate product ID '{source_id}' in 'tb_product'.")
        seen_ids.add(source_id)

        product_type = str(required(row.get("product_type"), f"product type for {source_id}")).lower()
        payload = {
            "product_type": product_type,
            "name": required(row.get("name"), f"name for {source_id}"),
            "description": required(row.get("description"), f"description for {source_id}"),
            "price": number(row.get("price"), f"price for {source_id}"),
            "typeCoin": required(row.get("type_coin"), f"currency for {source_id}"),
            "category": required(row.get("category"), f"category for {source_id}"),
            "brand": required(row.get("brand"), f"brand for {source_id}"),
            "pricing": number(row.get("pricing"), f"pricing for {source_id}"),
            "midias": media_by_product.get(source_id, []),
        }

        if product_type == "book":
            details = books.get(source_id)
            if not details:
                raise ValueError(f"Product '{source_id}' has no row in 'tb_book'.")
            payload.update({
                "synopsis": details.get("synopsis"),
                "page": number(details.get("page"), f"page count for {source_id}", integer=True),
                "author": required(details.get("author"), f"author for {source_id}"),
                "edition": details.get("edition"),
                "isbn": details.get("isbn"),
                # Keep this field name aligned with the existing product form/API payload.
                "categoryBoock": details.get("category_book"),
                "height": number(details.get("height"), f"height for {source_id}"),
                "width": number(details.get("width"), f"width for {source_id}"),
                "length": number(details.get("length"), f"length for {source_id}"),
                "weight": number(details.get("weight"), f"weight for {source_id}"),
                "publisherDate": as_iso(details.get("publisher_date")),
            })
        elif product_type == "toy":
            details = toys.get(source_id)
            if not details:
                raise ValueError(f"Product '{source_id}' has no row in 'tb_toy'.")
            pieces = details.get("number_of_pieces")
            payload.update({
                "toyType": required(details.get("toy_type"), f"toy type for {source_id}"),
                "ageRange": required(details.get("age_range"), f"age range for {source_id}"),
                "material": required(details.get("material"), f"material for {source_id}"),
                "batteryRequired": as_boolean(details.get("battery_required"), f"battery_required for {source_id}"),
                "batteryIncluded": as_boolean(details.get("battery_included"), f"battery_included for {source_id}"),
            })
            if pieces is not None:
                payload["numberOfPieces"] = number(pieces, f"piece count for {source_id}", integer=True)
        elif product_type == "bag":
            details = bags.get(source_id)
            if not details:
                raise ValueError(f"Product '{source_id}' has no row in 'tb_bag'.")
            payload.update({
                "volume": number(details.get("volume"), f"volume for {source_id}"),
                "color": required(details.get("color"), f"color for {source_id}"),
            })
        else:
            raise ValueError(f"Unsupported product type '{product_type}' for '{source_id}'.")

        stock = stocks.get(source_id)
        if not stock:
            raise ValueError(f"Product '{source_id}' has no row in 'tb_stock'.")
        stock_id = required(stock.get("stock_id"), f"stock ID for {source_id}")
        stock_input = stock_inputs.get(stock_id)
        if not stock_input:
            raise ValueError(f"Stock '{stock_id}' for product '{source_id}' has no initial input row.")
        quantity = number(stock_input.get("quantity"), f"initial stock quantity for {source_id}", integer=True)
        if quantity != number(stock.get("total_quantity"), f"total stock for {source_id}", integer=True):
            raise ValueError(
                f"Stock quantity mismatch for '{source_id}': initial input is {quantity}, "
                f"but tb_stock total_quantity is {stock.get('total_quantity')}."
            )
        if quantity != number(stock.get("quantity_available"), f"available stock for {source_id}", integer=True):
            raise ValueError(
                f"Stock quantity mismatch for '{source_id}': initial input is {quantity}, "
                f"but tb_stock quantity_available is {stock.get('quantity_available')}."
            )

        stock_payload = {
            "quantity": quantity,
            "productQuality": required(stock_input.get("product_quality"), f"quality for {source_id}"),
            "purchasePrice": number(stock_input.get("purchase_price"), f"purchase price for {source_id}"),
            "coin": required(stock_input.get("coin"), f"stock currency for {source_id}"),
            "supplier": required(stock_input.get("supplier"), f"supplier for {source_id}"),
        }
        prepared.append({"source_id": source_id, "name": payload["name"], "product": payload, "stock": stock_payload})

    return prepared


def request_json(path, payload, token=None):
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = Request(
        f"{API_BASE}{path}",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urlopen(request, timeout=30) as response:
            raw = response.read().decode("utf-8")
            return json.loads(raw) if raw.strip() else None
    except HTTPError as error:
        body = error.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"{path} returned HTTP {error.code}: {body or error.reason}") from error
    except URLError as error:
        raise RuntimeError(f"Cannot reach {API_BASE}: {error.reason}") from error


def find_product_id(response):
    if isinstance(response, dict):
        for key in ("productId", "id", "product_id"):
            value = response.get(key)
            if isinstance(value, str) and value.strip():
                return value.strip()
        for key in ("product", "data", "result", "content"):
            found = find_product_id(response.get(key))
            if found:
                return found
    elif isinstance(response, list):
        for item in response:
            found = find_product_id(item)
            if found:
                return found
    return None


def main():
    workbook_path = Path(sys.argv[1]).expanduser() if len(sys.argv) > 1 else DEFAULT_WORKBOOK
    if not workbook_path.is_file():
        raise ValueError(f"Workbook not found: {workbook_path}\nPass its path as an argument.")

    items = prepare_import(workbook_path)
    print(f"Workbook: {workbook_path}")
    print(f"Ready to create {len(items)} products and {len(items)} initial stock entries.")
    print(f"Initial quantity: {sum(item['stock']['quantity'] for item in items)} units total.")
    for item in items:
        print(f"  - {item['name']}: {item['stock']['quantity']} units")
    print("This routine creates records in the live backend and should only be run once for this workbook.")
    if input("Type IMPORT to continue: ").strip() != "IMPORT":
        print("Import cancelled.")
        return

    email = input("Administrator email: ").strip()
    password = getpass.getpass("Administrator password (input hidden): ")
    login = request_json("/auth/login", {"email": email, "password": password})
    token = login.get("token") if isinstance(login, dict) else None
    if not token:
        raise RuntimeError("Login response did not contain a token.")

    completed = 0
    for item in items:
        product_response = request_json("/adm/product", item["product"], token)
        product_id = find_product_id(product_response)
        if not product_id:
            raise RuntimeError(
                f"Product '{item['name']}' was submitted, but the API did not return its ID. "
                "Stock import stopped to avoid attaching stock to the wrong product. "
                "Check the backend response before continuing; do not rerun this workbook blindly."
            )
        stock_payload = {"productId": product_id, **item["stock"]}
        request_json("/adm/stock/input", stock_payload, token)
        completed += 1
        print(f"[{completed}/{len(items)}] Created product and initial stock: {item['name']}")

    print(f"Import complete: {completed} products and {completed} stock entries.")


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError, KeyError) as error:
        print(f"Import stopped: {error}", file=sys.stderr)
        raise SystemExit(1)
