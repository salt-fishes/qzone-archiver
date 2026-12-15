"""
生成可发布的「示例档案」：沿用真实导出的数据结构，替换全部身份信息、正文与图片。

输出：website/.demo-archive/public
  ├─ Common/spa/        归档查看器（构建产物，原样复制）
  ├─ Common/json/       user.js（虚构主人）+ config.js
  ├─ Common/images/     主人头像
  ├─ Messages/data/     说说索引与按年数据 + images/
  ├─ Albums/data/       相册索引与相册数据 + <分类>/<相册>/ 图片
  ├─ Friends/data/      好友索引与分组
  └─ 其余模块           仅脱敏，不重写图片

用法：
    python website/scripts/make-demo-archive.py
"""
from __future__ import annotations

import json
import os
import random
import re
import shutil
import sys
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parents[2]
SRC = ROOT / "desktop" / "archive-viewer" / "public"
OUT = ROOT / "website" / ".demo-archive" / "public"

OWNER_UIN = "10000001"
OWNER_NAME = "林小满"
OLD_UIN = "2630805516"

FRIEND_NAMES = [
    "陈屿", "苏禾", "周野", "沈迟", "顾南", "陆青", "程一", "唐棠", "许听", "白露",
    "韩江", "叶澜", "宋岚", "温言", "江照", "方屿", "林深", "许澄", "余温", "夏至",
    "何川", "邵宁", "孟舟", "段溪",
]

POSTS = [
    "开学第一天，教室后排的窗开着，风把卷子吹了一地。",
    "食堂三楼新开了一家面馆，排了四十分钟，值。",
    "今天拍到了今年最好看的一场晚霞。",
    "凌晨两点还在改论文，窗外的路灯比我先困。",
    "毕业照拿到手了，大家笑得都很用力。",
    "第一次一个人坐火车去很远的地方。",
    "下雪了，教学楼前面的草地全是脚印。",
    "把用了四年的旧手机收进抽屉，居然有点舍不得。",
    "图书馆闭馆音乐响起的时候，书还剩三十页。",
    "夏天开始了，风扇转到三档还是热。",
    "和朋友骑车绕了半座城，回来时天已经黑透。",
    "今天学会了一道菜，虽然盐放多了。",
    "搬家第三次，终于有了自己的书桌。",
    "路过以前的学校，门口的梧桐又高了一截。",
    "加班到很晚，楼下便利店的灯还亮着。",
    "第一次拿到工资，请家里吃了一顿饭。",
    "周末去看了海，风很大，照片全是歪的。",
    "把旧照片扫进电脑，发现好多人都想不起名字了。",
    "新买的相机，第一张拍的是楼下那只橘猫。",
    "今天什么都没做，只是把窗帘拉开晒了晒太阳。",
    "地铁上听到一首很久以前的歌，突然想起某个夏天。",
    "和很久没见的朋友吃饭，聊到打烊。",
    "换了新工作，工位在窗边，能看到一小块天。",
    "把房间重新收拾了一遍，扔掉了两大袋东西。",
    "雨下了一整天，适合待在屋里听歌。",
    "楼下的小树开花了，拍下来发给家里人。",
    "今年第一次穿短袖，风还是凉的。",
    "把旧电脑里的照片全部导了出来，一共 37G。",
    "深夜的便利店，关东煮只剩最后两串。",
    "今天走了两万步，脚疼但心情很好。",
    "给阳台添了一盆绿萝，希望它能活过这个月。",
    "翻到十年前的日记，字迹幼稚得可爱。",
    "朋友寄来一张明信片，邮戳有点糊。",
    "在旧书摊淘到一本绝版书，扉页有别人的名字。",
    "冬至，包了饺子，形状都不太一样。",
    "把毕业那年的照片做成了相册，厚厚一本。",
    "第一次自己装好了书架，歪了一点点。",
    "晚高峰的公交车，窗外全是回家的灯。",
    "今天把用了很久的杯子摔了，换了一个新的。",
    "很久没更新了，回来看看。",
]

COMMENTS = [
    "这张拍得真好", "同款回忆", "时间过得真快", "哈哈哈确实", "我也想去",
    "好有画面感", "保存了", "那天我也在", "羡慕", "记得那时候",
    "这地方我认得", "下次一起", "太真实了", "看完有点想家", "突然被戳到",
]

ALBUMS = [
    {"name": "校园的四季", "className": "学生时代", "desc": "从初秋到盛夏，同一个角度拍了很多年。"},
    {"name": "毕业那天", "className": "学生时代", "desc": "散场之后，教室里只剩下椅子和光。"},
    {"name": "路上的风景", "className": "旅行", "desc": "火车、海、山，还有一些叫不出名字的地方。"},
    {"name": "生活的碎片", "className": "日常", "desc": "猫、花、桌子和窗外的天。"},
    {"name": "旧照片", "className": "日常", "desc": "从旧硬盘里找回来的，有些已经褪色。"},
    {"name": "工作的角落", "className": "日常", "desc": "工位、夜景和加班时的那杯咖啡。"},
]

PALETTES = [
    # 清晨
    ((206, 219, 228), (247, 232, 212), (162, 172, 178), (96, 108, 112), (78, 76, 68)),
    # 黄昏
    ((232, 208, 190), (250, 226, 186), (186, 142, 116), (112, 92, 80), (74, 64, 56)),
    # 阴天
    ((204, 214, 220), (238, 238, 230), (150, 160, 156), (96, 106, 100), (66, 72, 66)),
    # 夜
    ((44, 50, 62), (96, 82, 78), (58, 62, 70), (34, 36, 42), (24, 26, 30)),
    # 暖调
    ((236, 220, 200), (250, 238, 218), (206, 176, 150), (150, 120, 100), (104, 84, 70)),
]


# ---------------------------------------------------------------- helpers
def load_js(path: Path) -> tuple[str, object]:
    text = path.read_text(encoding="utf-8", errors="replace")
    m = re.match(r"\s*window\.([A-Za-z0-9_]+)\s*=\s*(.*?);?\s*$", text, re.S)
    if not m:
        raise ValueError(f"无法解析 {path.name}")
    return m.group(1), json.loads(m.group(2))


def write_js(path: Path, var: str, data: object) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":"))
    # 兜底脱敏：旧 QQ 号与外部图片/音乐地址一律不留
    payload = payload.replace(OLD_UIN, OWNER_UIN)
    payload = re.sub(r'https?://[^"]*(?:photo\.store\.qq\.com|qzone\.qq\.com|music\.163\.com)[^"]*', "", payload)
    path.write_text(f"window.{var} = {payload};", encoding="utf-8")


# ---------------------------------------------------------------- images
def film_photo(seed: int, size=(1200, 900)) -> Image.Image:
    """生成一张有胶片感的示例照片：渐变天空 + 光晕 + 层叠远山 + 薄雾 + 颗粒。"""
    rng = random.Random(seed)
    w, h = size
    top, bottom, far, near, ground = rng.choice(PALETTES)

    img = Image.new("RGB", size)
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        t = t ** 0.92
        c = tuple(int(top[i] * (1 - t) + bottom[i] * t) for i in range(3))
        for x in range(w):
            px[x, y] = c

    horizon = int(h * rng.uniform(0.52, 0.66))

    # 光源 + 光晕
    glow = Image.new("RGBA", size, (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    r = rng.randint(int(w * 0.035), int(w * 0.07))
    cx = rng.randint(int(w * 0.12), int(w * 0.88))
    cy = rng.randint(int(h * 0.10), int(h * 0.38))
    gd.ellipse([cx - r * 4, cy - r * 4, cx + r * 4, cy + r * 4], fill=(255, 246, 224, 40))
    gd.ellipse([cx - r * 1.6, cy - r * 1.6, cx + r * 1.6, cy + r * 1.6], fill=(255, 250, 236, 90))
    gd.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(255, 252, 242, 200))
    glow = glow.filter(ImageFilter.GaussianBlur(max(6, r // 2)))
    img = Image.alpha_composite(img.convert("RGBA"), glow).convert("RGB")

    # 远处薄雾
    haze = Image.new("RGBA", size, (0, 0, 0, 0))
    hd = ImageDraw.Draw(haze)
    hd.rectangle([0, horizon - int(h * 0.10), w, horizon + int(h * 0.05)], fill=(255, 246, 228, 60))
    haze = haze.filter(ImageFilter.GaussianBlur(max(10, w // 28)))
    img = Image.alpha_composite(img.convert("RGBA"), haze).convert("RGB")

    d = ImageDraw.Draw(img, "RGBA")

    # 层叠远山：越近越深
    layers = rng.randint(3, 4)
    for layer in range(layers):
        base = horizon - int(h * 0.06) + layer * int(h * 0.055)
        amp = int(h * (0.10 - layer * 0.018))
        mix = layer / max(1, layers - 1)
        col = tuple(int(far[i] * (1 - mix) + near[i] * mix) for i in range(3))
        alpha = 150 + int(80 * mix)
        pts = [(-40, h)]
        x = -40
        while x < w + 60:
            x += rng.randint(int(w * 0.05), int(w * 0.14))
            pts.append((x, base - rng.randint(0, max(6, amp))))
        pts += [(w + 60, h)]
        d.polygon(pts, fill=col + (alpha,))

    # 地面
    d.rectangle([0, horizon + int(h * 0.13), w, h], fill=ground + (255,))
    # 地面上的一层薄光
    d.rectangle([0, horizon + int(h * 0.13), w, horizon + int(h * 0.16)], fill=(255, 246, 228, 26))

    # 颗粒（numpy 加速；无 numpy 时退化为轻微混合）
    try:
        import numpy as np

        arr = np.array(img).astype(np.int16)
        noise = np.random.default_rng(seed).normal(0, 5.5, arr.shape[:2])[..., None]
        arr = np.clip(arr + noise, 0, 255).astype(np.uint8)
        img = Image.fromarray(arr, "RGB")
    except Exception:
        noise = Image.effect_noise(size, 18).convert("L")
        img = Image.blend(img, Image.merge("RGB", (noise, noise, noise)), 0.04)

    # 柔和暗角（只压到原图的 16%，不压成黑）
    mask = Image.new("L", size, 0)
    md = ImageDraw.Draw(mask)
    md.ellipse([-w * 0.18, -h * 0.18, w * 1.18, h * 1.18], fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(w // 7))
    dark = Image.new("RGB", size, (0, 0, 0))
    img = Image.composite(img, Image.blend(img, dark, 0.16), mask)

    return img.filter(ImageFilter.GaussianBlur(0.3))


def _font(size: int):
    for p in (
        r"C:\Windows\Fonts\msyh.ttc",
        r"C:\Windows\Fonts\simhei.ttf",
        r"C:\Windows\Fonts\simsun.ttc",
        "/usr/share/fonts/truetype/noto/NotoSansCJK-Regular.ttc",
    ):
        if os.path.exists(p):
            try:
                return ImageFont.truetype(p, size)
            except Exception:
                continue
    return ImageFont.load_default()


def avatar(name: str, seed: int) -> Image.Image:
    rng = random.Random(seed)
    base = rng.choice([(181, 67, 42), (61, 90, 128), (107, 127, 92), (150, 110, 70), (120, 96, 82)])
    img = Image.new("RGB", (240, 240), base)
    d = ImageDraw.Draw(img)
    d.ellipse([-60, 120, 300, 400], fill=tuple(max(0, c - 18) for c in base))
    d.text((120, 118), name[0], font=_font(112), fill=(253, 249, 239), anchor="mm")
    return img


# ---------------------------------------------------------------- text
def pick_post(i: int) -> str:
    return POSTS[i % len(POSTS)]


def scrub_text(value: str, rng: random.Random) -> str:
    return re.sub(r"\b\d{1,3}(?:\.\d{1,3}){3}\b", "", value or "").strip()


def replace_urls(obj, repl):
    if isinstance(obj, dict):
        for k, v in list(obj.items()):
            if isinstance(v, str) and (v.startswith("http://") or v.startswith("https://")):
                obj[k] = repl(k, v)
            else:
                replace_urls(v, repl)
    elif isinstance(obj, list):
        for item in obj:
            replace_urls(item, repl)


# ---------------------------------------------------------------- main
def main() -> int:
    if not SRC.exists():
        print(f"找不到真实档案目录：{SRC}")
        return 1
    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    # 1) 查看器与配置
    shutil.copytree(SRC / "Common" / "spa", OUT / "Common" / "spa")
    (OUT / "Common" / "json").mkdir(parents=True)
    shutil.copy2(SRC / "Common" / "json" / "config.js", OUT / "Common" / "json" / "config.js")
    # 注意：backup-meta.json 是整份真实档案的镜像（含原始内容），示例档案不使用，直接跳过

    rng = random.Random(20261028)

    # 2) 主人信息
    var, user = load_js(SRC / "Common" / "json" / "user.js")
    user["uin"] = OWNER_UIN
    user["name"] = OWNER_NAME
    user["nickname"] = OWNER_NAME
    user["title"] = f"QQ空间 [http://{OWNER_UIN}.qzone.qq.com]"
    user["description"] = user["title"]
    user["avatar"] = ""
    user["custom_avatar"] = f"Common/images/{OWNER_UIN}"
    user["birthyear"] = 1996
    user["age"] = 30
    user["messages"] = 214
    user["photos"] = 1326
    user["videos"] = 162
    user["friends"] = 150
    user["visitors"] = 24702
    write_js(OUT / "Common" / "json" / "user.js", var, user)

    (OUT / "Common" / "images").mkdir(parents=True, exist_ok=True)
    avatar(OWNER_NAME, 1).resize((160, 160), Image.LANCZOS).save(
        OUT / "Common" / "images" / OWNER_UIN, format="JPEG", quality=90
    )

    # 3) 说说
    msg_dir = OUT / "Messages" / "data"
    msg_img_dir = OUT / "Messages" / "images"
    msg_dir.mkdir(parents=True)
    msg_img_dir.mkdir(parents=True)

    name_map: dict[str, str] = {}
    counter = {"img": 0, "post": 0}

    def new_name(old: str | None) -> str:
        if not old or old == "咸鱼":
            return OWNER_NAME
        if old not in name_map:
            name_map[old] = FRIEND_NAMES[len(name_map) % len(FRIEND_NAMES)]
        return name_map[old]

    def rewrite_person(obj: dict) -> None:
        if "uin" in obj and isinstance(obj["uin"], int):
            obj["uin"] = int(OWNER_UIN) if str(obj["uin"]) == OLD_UIN else obj["uin"]
        for key in ("name", "nick", "ownerName"):
            if isinstance(obj.get(key), str):
                obj[key] = new_name(obj[key])

    def rewrite_message(m: dict, idx: int) -> None:
        text = pick_post(idx)
        m["content"] = text
        m["custom_content"] = text
        m["source_name"] = rng.choice(["手机", "手机", "平板", "电脑"])
        if isinstance(m.get("lbs"), dict):
            m["lbs"] = {"id": "", "idname": "", "name": "", "pos_x": "", "pos_y": ""}

        for key in ("conlist",):
            if isinstance(m.get(key), list):
                for c in m[key]:
                    if isinstance(c, dict):
                        c["con"] = text
                        c["custom_display"] = text

        for key in ("commentlist", "custom_comments"):
            if isinstance(m.get(key), list):
                for c in m[key]:
                    if not isinstance(c, dict):
                        continue
                    c["content"] = rng.choice(COMMENTS)
                    c["stored_extend_info"] = []
                    for reply in c.get("list_3", []) or []:
                        reply["content"] = rng.choice(COMMENTS)
                    rewrite_person(c)
        # 评论数对齐
        m["commenttotal"] = len(m.get("custom_comments") or m.get("commentlist") or [])

        for key in ("likes",):
            if isinstance(m.get(key), list):
                for p in m[key]:
                    if isinstance(p, dict):
                        rewrite_person(p)
                        p["portrait"] = ""
                m["likeTotal"] = len(m[key])

        # 图片：全部换成本地生成的示例图
        images = m.get("custom_images") or m.get("pic") or []
        if images:
            new_paths = []
            for _ in images:
                counter["img"] += 1
                name = f"demo-{counter['img']:03d}"
                img = film_photo(counter["img"] * 7 + idx)
                img.save(msg_img_dir / f"{name}.jpg", "JPEG", quality=82, optimize=True)
                new_paths.append((name, img.size))
            for field in ("pic", "custom_images", "pic_list"):
                if isinstance(m.get(field), list):
                    for i, img_obj in enumerate(m[field]):
                        if not isinstance(img_obj, dict):
                            continue
                        name, size = new_paths[i % len(new_paths)]
                        img_obj.update({
                            "custom_filepath": f"Messages/images/{name}.jpg",
                            "custom_url": "",
                            "smallurl": "",
                            "url1": "",
                            "url2": "",
                            "url3": "",
                            "s_url": "",
                            "t_url": "",
                            "b_url": "",
                            "pic_id": "",
                            "width": size[0],
                            "height": size[1],
                        })
            for key in ("imagetotal", "pictotal"):
                if key in m:
                    m[key] = len(images)

        # 通用脱敏
        for key, value in list(m.items()):
            if isinstance(value, str):
                m[key] = scrub_text(value.replace(OLD_UIN, OWNER_UIN), rng)
        rewrite_person(m)

    # 年度数据先处理，顺便收集索引所需的缩略图与标题
    thumbs_by_tid: dict[str, list[str]] = {}
    content_by_tid: dict[str, str] = {}

    for src_file in sorted((SRC / "Messages" / "data").glob("messages-2*.js")):
        var, items = load_js(src_file)
        for i, m in enumerate(items):
            rewrite_message(m, i + int(src_file.stem.split("-")[-1]) % 97)
            tid = str(m.get("tid") or "")
            if not tid:
                continue
            paths = []
            for img_obj in (m.get("custom_images") or m.get("pic") or [])[:4]:
                fp = (img_obj or {}).get("custom_filepath") or ""
                if fp:
                    paths.append(fp.split("Messages/", 1)[-1])
            thumbs_by_tid[tid] = paths
            content_by_tid[tid] = (m.get("content") or "")[:40]
        write_js(msg_dir / src_file.name, var, items)

    # 索引：标题与缩略图必须和年度数据一致，否则列表只剩占位框
    var, index = load_js(SRC / "Messages" / "data" / "messages-index.js")
    for i, item in enumerate(index):
        tid = str(item.get("tid") or f"demo{i}")
        item["tid"] = tid
        item["title"] = content_by_tid.get(tid) or pick_post(i)[:40]
        item["thumbs"] = thumbs_by_tid.get(tid, [])
        item["imgCount"] = len(item["thumbs"])
    write_js(msg_dir / "messages-index.js", var, index)

    # 4) 相册
    alb_dir = OUT / "Albums" / "data"
    alb_dir.mkdir(parents=True)
    var, albums = load_js(SRC / "Albums" / "data" / "photos-index.js")
    album_meta = {}
    for i, a in enumerate(albums):
        meta = ALBUMS[i % len(ALBUMS)]
        a["name"] = meta["name"]
        a["desc"] = meta["desc"]
        a["className"] = meta["className"]
        a["coverUrl"] = f"Albums/{meta['className']}/{meta['name']}/cover.jpg"
        album_meta[a["albumId"]] = meta
    write_js(alb_dir / "photos-index.js", var, albums)

    for src_file in sorted((SRC / "Albums" / "data").glob("photos-album-*.js")):
        var, album = load_js(src_file)
        meta = album_meta.get(album.get("albumId") or album.get("id")) or ALBUMS[0]
        album["name"] = meta["name"]
        album["desc"] = meta["desc"]
        album["className"] = meta["className"]
        album["ownerName"] = OWNER_NAME
        album["ownerUin"] = int(OWNER_UIN)

        folder = OUT / "Albums" / meta["className"] / meta["name"]
        folder.mkdir(parents=True, exist_ok=True)
        photos = album.get("photoList") or []
        for j, p in enumerate(photos):
            p["is_video"] = False
            p.pop("video_info", None)
            p["desc"] = rng.choice(["", "", "那天的光很好", "随手拍的", "值得留一张"])
            p["name"] = f"{j + 1:03d}"
            p["ownerName"] = OWNER_NAME
            p["ownerUin"] = int(OWNER_UIN)
            p["shootGeo"] = {"id": "", "idname": "", "name": "", "pos_x": "", "pos_y": ""}
            for key in ("custom_url", "url", "pre", "s_url", "t_url", "b_url", "shorturl"):
                p[key] = ""

            if j < 9:
                img = film_photo(1000 + j * 13 + len(photos))
                fname = f"{j + 1:03d}.jpg"
                img.save(folder / fname, "JPEG", quality=82, optimize=True)
                p["custom_filepath"] = f"Albums/{meta['className']}/{meta['name']}/{fname}"
                p["custom_pre_filepath"] = f"Albums/{meta['className']}/{meta['name']}/{fname}"
                p["width"], p["height"] = img.size
            else:
                p["custom_filepath"] = ""
                p["custom_pre_filepath"] = ""

        if photos:
            cover = film_photo(5000 + len(photos))
            cover.save(folder / "cover.jpg", "JPEG", quality=82, optimize=True)
        write_js(alb_dir / src_file.name, var, album)

    # 5) 好友
    fr_dir = OUT / "Friends" / "data"
    fr_dir.mkdir(parents=True)
    for name in ("friends-index.js", "friends-group.js"):
        var, data = load_js(SRC / "Friends" / "data" / name)

        def walk(node):
            if isinstance(node, list):
                for x in node:
                    walk(x)
            elif isinstance(node, dict):
                if "uin" in node:
                    rewrite_person(node)
                    node["portrait"] = ""
                    node["avatar"] = ""
                    node["remark"] = node.get("remark") or ""
                for v in node.values():
                    walk(v)

        walk(data)
        write_js(fr_dir / name, var, data)

    # 6) 其余模块：仅脱敏
    for module in ("Blogs", "Diaries", "Boards", "Shares", "Favorites", "Videos", "Visitors"):
        src = SRC / module / "data"
        if not src.exists():
            continue
        dst = OUT / module / "data"
        dst.mkdir(parents=True, exist_ok=True)
        for f in src.glob("*.js"):
            try:
                var, data = load_js(f)
            except Exception:
                shutil.copy2(f, dst / f.name)
                continue

            def walk2(node):
                if isinstance(node, list):
                    for x in node:
                        walk2(x)
                elif isinstance(node, dict):
                    for k, v in list(node.items()):
                        if isinstance(v, str):
                            node[k] = scrub_text(v.replace(OLD_UIN, OWNER_UIN), rng)
                    if "uin" in node:
                        rewrite_person(node)
                    for v in node.values():
                        walk2(v)

            walk2(data)
            write_js(dst / f.name, var, data)

    print(f"demo archive -> {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
