#!/usr/bin/env python3
"""Project Map CAD conversion worker.

Reads a JSON job from --job or stdin and writes JSON to stdout.
Does not print logs on stdout.
"""
from __future__ import annotations

import json
import os
import shutil
import subprocess
import sys
import tempfile
import traceback


def emit(payload: dict) -> None:
    sys.stdout.write(json.dumps(payload))
    sys.stdout.flush()


def load_job(argv: list[str]) -> dict:
    if "--job" in argv:
        idx = argv.index("--job")
        path = argv[idx + 1]
        with open(path, "r", encoding="utf-8") as handle:
            return json.load(handle)
    return json.load(sys.stdin)


def sniff_kind(source_path: str) -> str:
    with open(source_path, "rb") as handle:
        head = handle.read(32)
    text = head.lstrip().decode("latin-1", errors="ignore")
    if text.startswith("0") or "SECTION" in text.upper() or text.startswith("AutoCAD"):
        # ASCII DXF often starts with "  0\nSECTION"
        sample = head.decode("latin-1", errors="ignore")
        if "SECTION" in sample.upper() or sample.lstrip().startswith("0"):
            if not head.startswith(b"AC10"):
                return "dxf"
    if head.startswith(b"AC10"):
        return "dwg"
    ext = os.path.splitext(source_path)[1].lower()
    if ext in {".dwg", ".dwh"}:
        return "dwg"
    if ext == ".dxf":
        return "dxf"
    return ext.lstrip(".")


def run_cmd(args: list[str], timeout: int = 180) -> subprocess.CompletedProcess:
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout)


def convert_dwg_to_dxf(source_path: str, dest_dxf: str) -> None:
    errors = []
    os.makedirs(os.path.dirname(dest_dxf) or ".", exist_ok=True)

    node_script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "dwgToDxf.mjs")
    node_bin = shutil.which("node") or ("/usr/local/bin/node" if os.path.isfile("/usr/local/bin/node") else None)
    if node_bin and os.path.isfile(node_script):
        result = run_cmd([node_bin, node_script, source_path, dest_dxf], timeout=180)
        if os.path.isfile(dest_dxf) and os.path.getsize(dest_dxf) > 0:
            return
        errors.append((result.stderr or result.stdout or "LibreDWG conversion failed")[:400])

    dwg2dxf = shutil.which("dwg2dxf")
    if dwg2dxf:
        for args in (
            [dwg2dxf, "-y", "-o", dest_dxf, source_path],
            [dwg2dxf, "-o", dest_dxf, source_path],
            [dwg2dxf, source_path, dest_dxf],
        ):
            result = run_cmd(args, timeout=300)
            if os.path.isfile(dest_dxf) and os.path.getsize(dest_dxf) > 0:
                return
            sibling = os.path.splitext(source_path)[0] + ".dxf"
            if os.path.isfile(sibling) and os.path.getsize(sibling) > 0:
                shutil.copyfile(sibling, dest_dxf)
                return
            errors.append((result.stderr or result.stdout or "dwg2dxf produced no file")[:400])

    detail = " | ".join(errors) if errors else "LibreDWG DWG converter is not available"
    raise RuntimeError(f"This DWG could not be converted. {detail}")


def load_drawing(source_path: str):
    import ezdxf

    kind = sniff_kind(source_path)
    if kind == "dxf":
        return ezdxf.readfile(source_path)
    if kind == "dwg":
        tmp = tempfile.NamedTemporaryFile(suffix=".dxf", delete=False)
        tmp.close()
        try:
            convert_dwg_to_dxf(source_path, tmp.name)
            return ezdxf.readfile(tmp.name)
        finally:
            try:
                os.unlink(tmp.name)
            except OSError:
                pass
    raise RuntimeError(f"Unsupported CAD type: {kind}")


def list_layers(doc) -> list[str]:
    names = []
    for layer in doc.layers:
        name = str(layer.dxf.name)
        if name:
            names.append(name)
    return names


def _norm_layer(name) -> str:
    return str(name or "").strip().casefold()


def _entity_layer(entity) -> str:
    try:
        return entity.dxf.layer
    except Exception:  # noqa: BLE001
        return "0"


def apply_layer_visibility(doc, visible_layers):
    """Hide unselected layers in the in-memory drawing.

    Returns None when every layer should stay visible. Otherwise returns a
    predicate used while drawing so off layers are not painted.
    """
    if visible_layers is None:
        return None
    wanted = {_norm_layer(name) for name in visible_layers}

    def is_wanted(layer_name) -> bool:
        return _norm_layer(layer_name) in wanted

    for layer in doc.layers:
        name = str(layer.dxf.name)
        if is_wanted(name):
            layer.on()
            try:
                layer.thaw()
            except Exception:  # noqa: BLE001
                pass
        else:
            layer.off()
            try:
                layer.freeze()
            except Exception:  # noqa: BLE001
                pass

    layouts = [doc.modelspace()]
    try:
        layouts.extend(list(doc.blocks))
    except Exception:  # noqa: BLE001
        pass
    for layout in layouts:
        try:
            entities = list(layout)
        except TypeError:
            continue
        for entity in entities:
            if is_wanted(_entity_layer(entity)):
                continue
            try:
                layout.delete_entity(entity)
            except Exception:  # noqa: BLE001
                try:
                    entity.dxf.invisible = 1
                except Exception:  # noqa: BLE001
                    pass
    return is_wanted


def render_image(doc, output_path: str, config: dict) -> dict:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from ezdxf.addons.drawing import Frontend, RenderContext
    from ezdxf.addons.drawing.matplotlib import MatplotlibBackend

    is_wanted = apply_layer_visibility(doc, config.get("visible_layers"))
    background = str(config.get("background") or "#ffffff")
    dpi = int(config.get("dpi") or 150)
    dpi = max(72, min(dpi, 300))

    fig = plt.figure(figsize=(16, 12), facecolor=background)
    ax = fig.add_axes([0.01, 0.01, 0.98, 0.98])
    ax.set_facecolor(background)
    ctx = RenderContext(doc)
    backend = MatplotlibBackend(ax)
    frontend = Frontend(ctx, backend)

    def filter_func(entity) -> bool:
        if is_wanted is None:
            return True
        return is_wanted(_entity_layer(entity))

    try:
        frontend.draw_layout(doc.modelspace(), finalize=True, filter_func=filter_func)
    except TypeError:
        frontend.draw_layout(doc.modelspace(), finalize=True)
    os.makedirs(os.path.dirname(output_path), exist_ok=True)
    fig.savefig(output_path, dpi=dpi, facecolor=background)
    width_px = int(fig.get_size_inches()[0] * dpi)
    height_px = int(fig.get_size_inches()[1] * dpi)
    try:
        from PIL import Image

        with Image.open(output_path) as image:
            width_px, height_px = image.size
    except Exception:  # noqa: BLE001
        pass
    plt.close(fig)
    return {"image_width": width_px, "image_height": height_px, "rendered_image_path": output_path}


def main() -> int:
    try:
        job = load_job(sys.argv[1:])
        action = job.get("action")
        source_path = job.get("source_path")
        if not source_path or not os.path.isfile(source_path):
            raise RuntimeError("source_path is missing or not a file")
        doc = load_drawing(source_path)
        if action == "layers":
            emit({"ok": True, "layers": list_layers(doc)})
            return 0
        if action == "render":
            output_path = job.get("output_image")
            if not output_path:
                raise RuntimeError("output_image is required")
            meta = render_image(doc, output_path, job)
            emit({"ok": True, **meta, "layers": list_layers(doc)})
            return 0
        raise RuntimeError(f"Unknown action: {action}")
    except Exception as exc:  # noqa: BLE001
        emit(
            {
                "ok": False,
                "error": str(exc),
                "trace": traceback.format_exc()[-2000:],
            }
        )
        return 1


if __name__ == "__main__":
    raise SystemExit(main())
