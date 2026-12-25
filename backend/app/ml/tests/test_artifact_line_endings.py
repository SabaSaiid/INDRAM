"""Cross-platform checks for exact frozen artifact integrity."""

import hashlib
import json
import tempfile
from pathlib import Path

import pytest

from app.ml.config import authorize_manifest_artifact, file_sha256

ARTIFACT_ROOT = Path(__file__).resolve().parents[1] / "artifacts"
BACKEND_ROOT = Path(__file__).resolve().parents[3]


def test_valid_manifest_artifact_authorizes_and_content_tampering_fails():
    with tempfile.TemporaryDirectory(dir=BACKEND_ROOT) as temporary:
        artifact_dir = Path(temporary) / "app" / "ml" / "artifacts"
        artifact_dir.mkdir(parents=True)
        artifact = artifact_dir / "integrity_probe.json"
        payload = b'{"value":1}\n'

        manifest = json.loads(
            (ARTIFACT_ROOT / "manifest.json").read_text(encoding="utf-8")
        )
        metadata = dict(manifest["artifacts"][0])
        metadata["artifact_name"] = artifact.name
        metadata["sha256"] = hashlib.sha256(payload).hexdigest()
        manifest["artifacts"] = [metadata]
        manifest_path = artifact_dir / "manifest.json"
        manifest_path.write_text(json.dumps(manifest), encoding="utf-8")

        artifact.write_bytes(payload)
        authorize_manifest_artifact(
            artifact,
            intended_component=metadata["intended_component"],
            manifest_path=manifest_path,
        )

        artifact.write_bytes(payload.replace(b"\n", b"\r\n"))
        authorize_manifest_artifact(
            artifact,
            intended_component=metadata["intended_component"],
            manifest_path=manifest_path,
        )

        artifact.write_bytes(b'{"value":2}\n')
        assert file_sha256(artifact) != metadata["sha256"]
        with pytest.raises(ValueError, match="artifact hash does not match manifest"):
            authorize_manifest_artifact(
                artifact,
                intended_component=metadata["intended_component"],
                manifest_path=manifest_path,
            )


def test_checked_in_frozen_json_artifacts_match_their_exact_manifest_hashes():
    manifest = json.loads((ARTIFACT_ROOT / "manifest.json").read_text(encoding="utf-8"))
    for metadata in manifest["artifacts"]:
        path = ARTIFACT_ROOT / metadata["artifact_name"]
        if path.suffix.casefold() == ".json":
            assert file_sha256(path) == metadata["sha256"], path.name
