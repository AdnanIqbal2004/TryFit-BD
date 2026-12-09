"""Read-only, platform-wide reporting for the configured owner."""

from io import BytesIO
from typing import Literal

from fastapi import APIRouter, HTTPException, Query, Request, Response
from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell

from app.core.security import SESSION_COOKIE, token_digest
from app.services.saas_store import SaaSStore

router = APIRouter(prefix="/api/platform", tags=["platform owner"])


def _owner_context(request: Request) -> tuple[SaaSStore, dict]:
    store: SaaSStore = request.app.state.saas_store
    session = request.cookies.get(SESSION_COOKIE)
    user = store.get_session_user(token_digest(session)) if session else None
    if not user:
        raise HTTPException(401, "Sign in to continue.")
    if not user["is_platform_owner"]:
        raise HTTPException(403, "This dashboard is only available to the platform owner.")
    if not user["email_verified_at"]:
        raise HTTPException(401, "Sign in with your configured platform owner account.")
    return store, user


@router.get("/overview")
def overview(
    request: Request, response: Response, page: int = Query(default=1, ge=1, le=1_000_000),
    kind: Literal["customer", "merchant", "unassigned"] | None = None,
):
    store, owner = _owner_context(request)
    response.headers["Cache-Control"] = "no-store"
    return {
        **store.platform_overview(page=page, page_size=20, kind=kind),
        "owner": {key: owner[key] for key in ("full_name", "email", "last_signed_in_at", "sign_in_count")},
    }


@router.get("/accounts.xlsx")
def export_accounts(request: Request) -> Response:
    store, _ = _owner_context(request)
    workbook = Workbook(write_only=True)
    sheets = {
        kind: workbook.create_sheet(title)
        for kind, title in (("customer", "Customers"), ("merchant", "Merchants"), ("unassigned", "Unassigned"))
    }
    for sheet in sheets.values():
        sheet.freeze_panes = "A2"
        for column, width in zip("ABCDEFG", (28, 36, 18, 18, 34, 34, 13)):
            sheet.column_dimensions[column].width = width
        sheet.append(("Name", "Email", "Account type", "Email status", "Joined (UTC)", "Last sign-in (UTC)", "Sign-ins"))
    for account in store.platform_accounts():
        sheet = sheets[account["kind"]]
        fields = (
            account["full_name"], account["email"], account["kind"].title(),
            "Verified" if account["verified"] else "Unverified",
            account["created_at"], account["last_signed_in_at"] or "",
        )
        row = []
        for value in fields:
            # Force user-controlled values to remain text in Excel.
            cell = WriteOnlyCell(sheet, value=value)
            cell.data_type = "s"
            row.append(cell)
        sheet.append([*row, account["sign_in_count"]])

    output = BytesIO()
    workbook.save(output)
    return Response(
        output.getvalue(),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Cache-Control": "no-store", "Content-Disposition": 'attachment; filename="tryfit-bd-accounts.xlsx"'},
    )
