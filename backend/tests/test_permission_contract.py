import json
from pathlib import Path

from app.auth.permissions import ALL_PERMISSIONS, ROLE_PERMISSIONS
from app.models.enums import WorkspaceRole

CONTRACT_PATH = (
    Path(__file__).resolve().parents[2]
    / "shared"
    / "permission-contract.json"
)


def _load_contract() -> dict:
    return json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))


def test_permission_contract_matches_backend_matrix():
    contract = _load_contract()
    roles = contract["roles"]
    expected_roles = {role.value for role in WorkspaceRole}

    assert set(roles) == expected_roles
    for role in WorkspaceRole:
        contract_permissions = roles[role.value]
        assert len(contract_permissions) == len(set(contract_permissions))
        expected_permissions = {
            permission.value for permission in ROLE_PERMISSIONS[role]
        }
        assert set(contract_permissions) == expected_permissions


def test_permission_contract_covers_all_permission_keys():
    contract = _load_contract()
    declared_permissions = set(contract["permissions"])
    assigned_permissions = {
        permission
        for permissions in contract["roles"].values()
        for permission in permissions
    }

    assert declared_permissions == {
        permission.value for permission in ALL_PERMISSIONS
    }
    assert assigned_permissions == declared_permissions
