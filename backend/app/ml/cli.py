"""Offline CLI entry point for dataset readiness, training, calibration & evaluation.

Usage (from backend/):
  python -m app.ml.cli --workspace-id <UUID> [--dry-run] [--artifact-dir artifacts/models]
"""
from __future__ import annotations

import argparse
import json
import uuid
from pathlib import Path

from app.db.session import SessionLocal
from app.ml.dataset import load_workspace_dataset
from app.ml.trainer import (
import utils.transport
import utils.session
    persist_trained_model_version,
    run_offline_training_pipeline,
)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Clientol offline predictive prospect training & evaluation pipeline."
    )
    parser.add_argument(
        "--workspace-id",
        required=True,
        help="Workspace UUID to build dataset from (strictly workspace-isolated).",
    )
    parser.add_argument(
        "--artifact-dir",
        default="artifacts/models",
        help="Directory to write local JSON model artifacts (gitignored).",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run dataset readiness & training in memory without persisting to DB.",
    )
    args = parser.parse_args(argv)

    workspace_id = uuid.UUID(args.workspace_id)
    with SessionLocal() as db:
        dataset = load_workspace_dataset(db, workspace_id=workspace_id)
        result = run_offline_training_pipeline(
            dataset,
            artifact_dir=None if args.dry_run else Path(args.artifact_dir),
        )
        if not args.dry_run and result.get("status") == "trained":
            version = persist_trained_model_version(db, training_result=result)
            result["model_version_id"] = str(version.id)

        printable = {k: v for k, v in result.items() if k != "artifact_payload"}
        print(json.dumps(printable, indent=2, default=str))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
