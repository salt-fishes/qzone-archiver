"""把示例档案截图压成站点素材（PNG@2x → JPG q84，宽 1600）。

用法：
    python website/scripts/optimize_demo_shots.py
"""
import os
import sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
IMG = os.path.join(ROOT, "public", "img")
TMP = os.path.join(os.environ.get("TEMP", "/tmp"), "opencode")

MAP = {
    "demo-dashboard.png": "viewer-dashboard.jpg",
    "demo-messages.png": "viewer-messages.jpg",
    "demo-photos.png": "viewer-photos.jpg",
    "demo-report.png": "viewer-report.jpg",
    "demo-friends.png": "viewer-friends.jpg",
}


def main() -> int:
    total = 0
    for src_name, dst_name in MAP.items():
        src = os.path.join(TMP, src_name)
        if not os.path.exists(src):
            print("  skip  %s" % src_name)
            continue
        dst = os.path.join(IMG, dst_name)
        with Image.open(src) as im:
            im = im.convert("RGB")
            if im.width > 1600:
                im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS)
            im.save(dst, "JPEG", quality=84, optimize=True, progressive=True)
        size = os.path.getsize(dst)
        total += size
        print("  ok    %-22s -> %-24s %6.1f KB" % (src_name, dst_name, size / 1024))
    print("total %.2f MB" % (total / 1048576))
    return 0


if __name__ == "__main__":
    sys.exit(main())
