"""Account roles and compatibility of existing merchant workspaces."""

import sqlite3

from app.services.saas_store import SaaSStore
from tests.conftest import sign_in_account


def test_legacy_workspaces_remain_merchants(tmp_path):
    database = tmp_path / "legacy.db"
    with sqlite3.connect(database) as connection:
        connection.execute(
            "CREATE TABLE organizations (id TEXT PRIMARY KEY, name TEXT NOT NULL, "
            "slug TEXT NOT NULL UNIQUE, created_at TEXT NOT NULL)"
        )
        connection.execute(
            "INSERT INTO organizations VALUES (?, ?, ?, ?)",
            ("legacy", "Existing shop", "existing-shop", "2026-01-01"),
        )
    assert SaaSStore(database).get_organization("legacy")["kind"] == "merchant"
    assert SaaSStore(database).get_organization("legacy")["kind"] == "merchant"


def test_customer_and_merchant_workspaces_are_separate(api_client):
    merchant = sign_in_account(api_client, account_type="merchant")["workspaces"][0]
    assert merchant["kind"] == "merchant"
    assert merchant["role"] == "owner"
    assert api_client.get("/api/workspace").status_code == 200
    assert api_client.post("/api/auth/logout").status_code == 204
    assert api_client.get("/api/auth/me").status_code == 401

    customer = sign_in_account(api_client, account_type="customer")["workspaces"][0]
    assert customer["kind"] == "customer"
    assert customer["id"] != merchant["id"]
    assert api_client.get("/api/jobs/history").status_code == 200
    assert api_client.get("/api/workspace").status_code == 403
    assert api_client.post("/api/workspace/api-keys", json={"name": "Test key"}).status_code == 403
    assert api_client.get(
        "/api/jobs/history", headers={"X-Organization-Id": merchant["id"]}
    ).status_code == 401


def test_signup_rejects_global_admin_selection(api_client):
    response = api_client.post("/api/auth/register", json={
        "full_name": "Test user",
        "email": "role-test@example.test",
        "password": "test-password-2026",
        "account_type": "admin",
    })
    assert response.status_code == 422


def test_linked_phone_sign_in_and_removal(api_client):
    auth = "/api/auth"
    phone = f"{auth}/phone"
    phone_login = f"{auth}/phone-login"
    password = "test-password-2026"
    change = {"phone_number": "01712-345678", "current_password": password}

    assert api_client.put(phone, json=change).status_code == 401
    customer = sign_in_account(api_client, account_type="customer")
    assert api_client.get(phone).json() == {"phone_number": None}
    denied = api_client.put(phone, json={**change, "current_password": "wrong"})
    assert denied.status_code == 401
    assert api_client.put(phone, json={**change, "phone_number": "123"}).status_code == 422
    saved = api_client.put(phone, json=change)
    assert saved.status_code == 200
    assert saved.json() == {"phone_number": "+8801712345678"}
    api_client.post(f"{auth}/logout")

    sign_in_account(api_client, account_type="merchant")
    assert api_client.put(phone, json={**change, "phone_number": "+880 1712 345678"}).status_code == 409
    api_client.post(f"{auth}/logout")

    failed = api_client.post(phone_login, json={"phone_number": "01712345678", "password": "wrong"})
    assert failed.status_code == 401
    signed_in = api_client.post(phone_login, json={"phone_number": "০১৭১২৩৪৫৬৭৮", "password": password})
    assert signed_in.status_code == 200
    assert signed_in.json()["user"]["id"] == customer["user"]["id"]
    assert api_client.get(phone).json() == saved.json()
    assert api_client.put(phone, json={**change, "phone_number": None}).json() == {"phone_number": None}
    api_client.post(f"{auth}/logout")
    assert api_client.post(phone_login, json={"phone_number": "01712345678", "password": password}).status_code == 401
    assert api_client.post(f"{auth}/login", json={"email": "customer@example.test", "password": password}).status_code == 200


def test_signup_phone_is_available_immediately_and_unique(api_client):
    auth = "/api/auth"
    password = "test-password-2026"
    phone = {"phone_number": "01812345678", "password": password}
    customer = {**phone, "email": "phone-customer@example.test", "full_name": "Phone customer", "account_type": "customer"}
    merchant = {**phone, "email": "phone-merchant@example.test", "full_name": "Phone merchant",
                "account_type": "merchant", "business_name": "Demo store", "phone_number": "+880 1812 345678"}

    assert api_client.post(f"{auth}/register", json={**customer, "phone_number": "123"}).status_code == 422
    customer_signup = api_client.post(f"{auth}/register", json=customer)
    assert customer_signup.status_code == 201
    assert "preview_url" not in customer_signup.json()
    assert api_client.post(f"{auth}/register", json=merchant).status_code == 409
    assert api_client.post(f"{auth}/register", json={**merchant, "phone_number": None}).status_code == 201

    customer_login = api_client.post(f"{auth}/phone-login", json=phone)
    assert customer_login.status_code == 200
    assert customer_login.json()["user"]["email"] == customer["email"]
    assert api_client.get(f"{auth}/phone").json() == {"phone_number": "+8801812345678"}
    api_client.post(f"{auth}/logout")

    merchant_login = api_client.post(f"{auth}/login", json={"email": merchant["email"], "password": password})
    assert merchant_login.status_code == 200
    assert api_client.get(f"{auth}/phone").json() == {"phone_number": None}


def test_legacy_pending_accounts_with_duplicate_phones_can_sign_in_by_email(api_client):
    store = api_client.app.state.saas_store
    password = "test-password-2026"
    for account_type in ("customer", "merchant"):
        sign_in_account(api_client, account_type)
        api_client.post("/api/auth/logout")
    with sqlite3.connect(store.path) as connection:
        connection.execute("UPDATE users SET phone_number='+8801812345678'")

    phone = {"phone_number": "01812345678", "password": password}
    assert api_client.post("/api/auth/phone-login", json=phone).status_code == 401
    with sqlite3.connect(store.path) as connection:
        connection.execute("UPDATE users SET email_verified_at='2026-01-01' WHERE email='merchant@example.test'")
    login = api_client.post("/api/auth/phone-login", json=phone)
    assert login.status_code == 200
    assert login.json()["user"]["email"] == "merchant@example.test"
    api_client.post("/api/auth/logout")
    assert api_client.post("/api/auth/login", json={"email": "customer@example.test", "password": password}).status_code == 200
    assert api_client.post("/api/auth/password-reset/request", json={"email": "customer@example.test"}).json()["preview_url"] is None


def test_platform_overview_requires_configured_owner_session(api_client, settings):
    from io import BytesIO

    from openpyxl import load_workbook

    path = "/api/platform/overview"
    export = "/api/platform/accounts.xlsx"
    assert api_client.get(path).status_code == 401
    assert api_client.get(export).status_code == 401

    merchant = sign_in_account(api_client, account_type="merchant")
    assert merchant["platform_owner"] is False
    assert api_client.get(path).status_code == 403
    assert api_client.get(export).status_code == 403
    api_key = api_client.post("/api/workspace/api-keys", json={"name": "Test key"}).json()["secret"]
    api_client.post("/api/auth/logout")
    sign_in_account(api_client, account_type="customer")
    assert api_client.get(path).status_code == 403
    assert api_client.get(export).status_code == 403
    api_client.post("/api/auth/logout")

    body = {"email": "pending@example.test", "full_name": "=1+1", "password": "test-password-2026", "account_type": "customer"}
    assert api_client.post("/api/auth/register", json=body).status_code == 201
    assert api_client.get(path, headers={"Authorization": f"Bearer {api_key}"}).status_code == 401
    setup = "/api/auth/platform-setup"
    credentials = {"email": "platform@example.test", "password": "test-password-2026"}
    setup_body = {**credentials, "full_name": "Platform owner"}
    assert api_client.post(setup, json={**setup_body, "token": "wrong"}).status_code == 403
    settings.platform_setup_token = "one-time-platform-setup-token-for-tests"
    setup_body["token"] = settings.platform_setup_token
    assert api_client.post(setup, json={**setup_body, "email": merchant["user"]["email"]}).status_code == 409
    assert api_client.post(setup, json=setup_body).status_code == 201
    assert api_client.post(setup, json={**setup_body, "email": "second@example.test"}).status_code == 409
    assert api_client.post("/api/auth/login", json=credentials).status_code == 403
    assert api_client.post("/api/auth/platform-login", json={
        "email": merchant["user"]["email"], "password": "test-password-2026",
    }).status_code == 403
    reset = api_client.post("/api/auth/password-reset/request", json={"email": credentials["email"]})
    assert reset.json()["preview_url"] is None
    logged_in = api_client.post("/api/auth/platform-login", json=credentials)
    assert logged_in.json()["platform_owner"] is True
    assert logged_in.json()["workspaces"] == []
    assert api_client.get("/api/auth/me").json()["platform_owner"] is True
    assert api_client.get("/api/workspace").status_code == 401

    response = api_client.get(path)
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    overview = response.json()
    assert overview["owner"]["email"] == credentials["email"]
    assert overview["owner"]["sign_in_count"] == 1
    assert overview["owner"]["last_signed_in_at"]
    assert overview["counts"] == {
        "total": 3, "customers": 2, "merchants": 1, "unverified": 3,
        "merchant_workspaces": 1, "stores": 0, "tryon_requests": 0,
    }
    assert set(overview["accounts"][0]) == {
        "id", "full_name", "email", "kind", "verified", "created_at", "last_signed_in_at", "sign_in_count",
    }
    assert overview["accounts"][0]["verified"] is False
    assert overview["accounts"][0]["last_signed_in_at"] is None
    assert overview["accounts"][0]["sign_in_count"] == 0
    assert all(row["sign_in_count"] == 1 and row["last_signed_in_at"] for row in overview["accounts"][1:])
    assert api_client.get(path, params={"page": 2}).json()["accounts"] == []
    customers = api_client.get(path, params={"kind": "customer"}).json()["accounts"]
    merchants = api_client.get(path, params={"kind": "merchant"}).json()["accounts"]
    assert len(customers) == 2 and all(row["kind"] == "customer" for row in customers)
    assert len(merchants) == 1 and merchants[0]["kind"] == "merchant"

    downloaded = api_client.get(export)
    assert downloaded.status_code == 200
    assert downloaded.headers["cache-control"] == "no-store"
    assert "tryfit-bd-accounts.xlsx" in downloaded.headers["content-disposition"]
    workbook = load_workbook(BytesIO(downloaded.content), read_only=True)
    try:
        assert workbook.sheetnames == ["Customers", "Merchants", "Unassigned"]
        header, pending, customer_row = list(workbook["Customers"].iter_rows())
        _, merchant_row = list(workbook["Merchants"].iter_rows())
        assert len(list(workbook["Unassigned"].iter_rows())) == 1
        assert [cell.value for cell in header][-2:] == ["Last sign-in (UTC)", "Sign-ins"]
        assert pending[0].value == "=1+1" and pending[0].data_type == "s"
        assert customer_row[2].value == "Customer" and customer_row[-1].value == 1
        assert merchant_row[2].value == "Merchant" and merchant_row[-1].value == 1
    finally:
        workbook.close()
