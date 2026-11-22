"""UBFC Dataset1 GT parsing (no video decode)."""

from pathlib import Path

from facehealth.datasets.ubfc import UbfcClip, load_ubfc_gt


def test_load_dataset1_gt(tmp_path: Path) -> None:
    gt = tmp_path / "gtdump.xmp"
    gt.write_text(
        "0,72,98,1.0\n"
        "33,72,98,1.2\n"
        "66,72,98,0.8\n"
        "100,72,98,1.1\n" * 40,
        encoding="utf-8",
    )
    avi = tmp_path / "vid.avi"
    avi.write_bytes(b"")
    clip = UbfcClip(name="t", video=avi, gt_path=gt, kind="dataset1")
    g = load_ubfc_gt(clip)
    assert g.ppg.size >= 40
    assert g.t_sec[0] == 0.0
