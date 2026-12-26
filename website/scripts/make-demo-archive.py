"""
生成 100% 合成的「示例档案」（档案 v2 格式），供官网「卷四 · 图版」截图使用。

与旧版脚本的差别：
  * 旧版读取 archive-viewer/public 下的真实档案做脱敏改写；本脚本**不读取任何真实档案**，
    所有人物、正文、时间、图片全部由本文件内的虚构内容池 + 程序化图像生成。
  * 旧版产出 v1 结构（Common/json/user.js、Messages/data/messages-*.js 等）；本脚本严格按
    docs/archive-v2.md §2.3 的 docKey ↔ 路径表产出 v2 文档注册表格式。

输出：website/.demo-archive/public（已 gitignore；生成前先删掉旧目录）
  ├─ index.html                    根入口（复制自 spa-dist/export-entry.html）
  ├─ Common/archive.js             清单 window.QZ_ARCHIVE（schemaVersion = 2）
  ├─ Common/spa/                   归档查看器（复制自 src/engine/export-resources/spa-dist）
  ├─ Common/images/<uin>           头像（JPEG 字节，无扩展名）
  ├─ Messages/data|images/         说说索引 / 年份 / 已删除 + 说说配图
  ├─ Albums/data/ + <分类>/<相册>/ 相册索引 / 每册一个文档 + 照片
  └─ Blogs / Diaries / Videos / Boards / Favorites / Shares / Visitors / Friends 的 data/

用法：
    python website/scripts/make-demo-archive.py
"""
from __future__ import annotations

import json
import os
import random
import shutil
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path

from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = Path(__file__).resolve().parents[2]
SPA_SRC = ROOT / "src" / "engine" / "export-resources" / "spa-dist"
OUT = ROOT / "website" / ".demo-archive" / "public"

OWNER_UIN = "10000001"
OWNER_NAME = "林小满"
SPACE_NAME = "林小满的空间"
SPACE_DESC = "一个用来存放旧时光的示例空间。"
SIGNATURE = "把日子一条条收好。"

SEED = 20261224
TZ8 = timezone(timedelta(hours=8))
GENERATED_AT = int(datetime(2026, 12, 20, 12, 0, 0, tzinfo=TZ8).timestamp())
LAST_DAY = datetime(2026, 12, 15, 23, 59, 59, tzinfo=TZ8)

# ------------------------------------------------------------------ 内容池（复用旧脚本）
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

# 少量长文，让年报「最长的一条 / 文字累积」有内容（同样为虚构）
LONG_POSTS = [
    "整理旧硬盘的时候翻到了一个文件夹，里面全是大学时的照片：食堂门口排队的队伍、图书馆窗边的位置、"
    "下雨天挤在一把伞下的三个人。那时候总觉得时间过得很慢，慢到可以随便挥霍；现在才明白，慢的其实是"
    "我们愿意停下来看一朵云的时间。",
    "今天从早上九点写到晚上八点，稿子改到第七版。中间下楼买过一次水，看见保安大叔在门口听收音机，"
    "忽然觉得大家都在各自的位置上认真地活着。回来把最后一节改完，窗外已经亮起了路灯。",
    "搬家的时候把书架拆了又装，装了又拆，最后还是多出来四颗螺丝。坐在纸箱上吃外卖的时候想，"
    "一个家大概就是由这些「多出来的东西」慢慢堆起来的：多出来的碗、多出来的椅子、多出来的舍不得。",
    "和很久没联系的老同学通了一个电话，聊了四十分钟，内容无非是工作、房子和各自养的猫。挂掉之后"
    "反而觉得轻松——原来有些关系不需要维护也不会断，它只是安静地放在那里，等某一天被重新翻开。",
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

# ------------------------------------------------------------------ 补充虚构内容池
DEVICES = ["手机", "平板", "电脑"]

LOCATIONS = [
    "图书馆", "教学楼", "操场", "海边", "火车站", "公园",
    "老城区", "天台", "便利店", "夜市", "美术馆", "植物园",
]

FRIEND_GROUPS = [("同学", 1), ("朋友", 2), ("同事", 3), ("家人", 4)]
FRIEND_GROUP_SIZES = {"同学": 8, "朋友": 6, "同事": 6, "家人": 4}

REMARKS = [
    # 同学 8
    "高中同桌", "大学室友", "社团学长", "隔壁班", "", "", "", "",
    # 朋友 6
    "球友", "旅伴", "邻居", "", "", "",
    # 同事 6
    "老同事", "", "", "", "", "",
    # 家人 4
    "表姐", "表哥", "", "",
]

BLOG_TITLES = [
    "关于夏天的十件小事",
    "给十年后的自己",
    "图书馆占座指南",
    "一个人旅行的清单",
    "毕业前的最后一课",
    "我的书桌改造记",
    "雨天适合做的七件事",
    "写给二十六岁",
]
BLOG_CATEGORIES = ["随笔", "生活", "读书", "旅行"]
BLOG_PARAS = [
    "把想到的东西一条条写下来，写完才发现原来自己记得这么多。",
    "有些事情当时觉得平常，过了几年再看，才知道那已经是最好的时候。",
    "我喜欢在傍晚出门走一走，路灯一盏一盏亮起来的时候，城市的轮廓会变得很温柔。",
    "书里说，人是靠记忆活着的。我想这句话大概是真的。",
    "窗外的树又长高了一截，我放在窗台上的那盆绿萝也开了新的叶子。",
]

DIARY_TITLES = [
    "今天也好好吃饭了",
    "加班后的夜跑",
    "周末的菜市场",
    "给妈妈打了电话",
]
DIARY_PARAS = [
    "早上七点起床，煮了粥，煎了一个蛋。日子好像就是这样被一点点过完的。",
    "晚上跑了三公里，出了一身汗，洗澡的时候觉得整个人都轻了。",
    "菜市场的人很多，摊主记得我爱吃什么，每次都会多送一把葱。",
    "电话里妈妈说家里的天气转凉了，让我记得加衣服。",
]

BOARD_TEXTS = [
    "来踩踩，好久没来了～",
    "空间装修得真好看，过来学习一下。",
    "看到以前的照片，突然有点感慨。",
    "生日快乐，新的一岁要开心。",
    "路过，顺手留个脚印。",
    "上次说的那家店，我们什么时候去？",
]

SHARE_SOURCES = [
    ("那些年我们一起拍过的照片", "相册里的老照片整理合集", "相册", 2),
    ("一个人旅行的清单", "出发前先看这一篇", "日志", 1),
    ("关于夏天的十件小事", "写给夏天的备忘录", "日志", 1),
    ("周末去哪儿：城市周边慢游", "不远不近的四个去处", "网页", 4),
    ("雨天的歌单", "适合在窗边听一下午", "音乐", 18),
    ("毕业那天的记录", "散场之后，教室里只剩下椅子和光", "相册", 2),
    ("新买的相机，第一张拍的是猫", "顺手记录一下", "照片", 3),
    ("给十年后的自己", "写给未来的信", "日志", 1),
    ("深夜便利店的关东煮", "只剩最后两串", "照片", 3),
    ("海边的一天", "风很大，照片全是歪的", "相册", 2),
]

FAVORITE_TITLES = [
    ("那些年我们一起拍过的照片", 2, "相片"),
    ("给十年后的自己", 3, "日志"),
    ("周末去哪儿：城市周边慢游", 1, "网页"),
    ("雨天的歌单", 6, "文字"),
    ("深夜便利店的关东煮", 5, "说说"),
    ("毕业那天的记录", 7, "分享"),
]

VIDEO_TITLES = [
    "毕业那天的散场",
    "海边的一天",
    "雨天的窗",
    "夜跑记录",
    "书桌改造过程",
    "相机开箱第一拍",
]

VISITOR_TITLES = [
    "开学第一天，教室后排的窗开着",
    "今天拍到了今年最好看的一场晚霞",
    "周末去看了海，风很大",
    "图书馆闭馆音乐响起的时候",
    "把毕业那年的照片做成了相册",
]

PHOTO_DESCS = ["", "", "那天的光很好", "随手拍的", "值得留一张", "", "调过色的一张", ""]

# ------------------------------------------------------------------ 图像（复用旧脚本）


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


# ------------------------------------------------------------------ 时间与文档工具


def ts_of(year: int, month: int, day: int, hour: int = 12, minute: int = 0, second: int = 0) -> int:
    """UTC+8 墙上时间 → Unix 秒。"""
    return int(datetime(year, month, day, hour, minute, second, tzinfo=TZ8).timestamp())


def year_key(ts: int) -> str:
    """与查看器 utils/formatContent.ts 的 yearKey 完全一致（UTC+8 年份；0 归 '0000'）。"""
    if not isinstance(ts, int) or ts <= 0:
        return "0000"
    return f"{datetime.fromtimestamp(ts + 8 * 3600, tz=timezone.utc).year:04d}"


DOC_REGISTRY: dict[str, str] = {}


def _collect_ids(node: object, out: list[str]) -> None:
    if isinstance(node, dict):
        value = node.get("id")
        if isinstance(value, str) and value:
            out.append(value)
        for v in node.values():
            _collect_ids(v, out)
    elif isinstance(node, list):
        for item in node:
            _collect_ids(item, out)


def assert_unique_ids(doc_key: str, value: object) -> None:
    """规范 §7：同一文档内主键必须唯一。"""
    ids: list[str] = []
    _collect_ids(value, ids)
    seen: set[str] = set()
    dup: set[str] = set()
    for i in ids:
        if i in seen:
            dup.add(i)
        seen.add(i)
    if dup:
        raise ValueError(f"{doc_key} 主键重复：{sorted(dup)[:5]}")


def write_doc(doc_key: str, value: object, rel_path: str) -> None:
    """写一个 v2 数据文档：(window.QZ_ARCHIVE_DATA = ...)[docKey] = <JSON>;"""
    assert_unique_ids(doc_key, value)
    path = OUT / rel_path
    path.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(value, ensure_ascii=False, separators=(",", ":"))
    path.write_text(
        '(window.QZ_ARCHIVE_DATA = window.QZ_ARCHIVE_DATA || {})["%s"] = %s;\n' % (doc_key, payload),
        encoding="utf-8",
    )
    DOC_REGISTRY[doc_key] = rel_path


_UNRESERVED = set("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_.~")
_EXTRA_ENC = set("!'()*")


def encode_album_id(album_id: str) -> str:
    """encodeURIComponent(albumId) + 额外百分号编码 !'()*（与查看器 data-loader.ts 一致）。"""
    out: list[str] = []
    for ch in album_id:
        if ch in _EXTRA_ENC:
            out.append("%%%02X" % ord(ch))
        elif ch in _UNRESERVED:
            out.append(ch)
        else:
            out.append("".join("%%%02X" % b for b in ch.encode("utf-8")))
    return "".join(out)


def person(uin: str, name: str) -> dict:
    """v2 Person：头像一律本地文件，绝不写远程 URL。"""
    return {"uin": uin, "name": name, "avatar": {"path": f"Common/images/{uin}"}}


def clip(text: str, limit: int = 120) -> str:
    text = " ".join((text or "").split())
    return text if len(text) <= limit else text[:limit]


def comment(cid: str, author: dict, content: str, created_at: int, replies: list | None = None) -> dict:
    return {
        "id": cid,
        "author": author,
        "content": content,
        "createdAt": created_at,
        "images": [],
        "replies": replies or [],
    }


# ------------------------------------------------------------------ 人物


def build_people() -> tuple[dict, list[dict], list[dict]]:
    owner = person(OWNER_UIN, OWNER_NAME)
    friends: list[dict] = []
    persons: list[dict] = []
    # 分组按块分配：好友列表相邻同组，查看器才会渲染分组分段头
    group_plan: list[tuple[str, int]] = []
    for name, gid in FRIEND_GROUPS:
        group_plan.extend([(name, gid)] * FRIEND_GROUP_SIZES[name])
    for i, name in enumerate(FRIEND_NAMES):
        uin = str(10000002 + i)
        p = person(uin, name)
        persons.append(p)
        group_name, group_id = group_plan[i]
        added = ts_of(
            2009 + (i * 7) % 16,
            1 + (i * 5) % 12,
            1 + (i * 3) % 27,
            9 + i % 10,
            (i * 13) % 60,
        )
        friends.append(
            {
                "uin": uin,
                "nickname": name,
                "remark": REMARKS[i % len(REMARKS)],
                "searchField": "",
                "avatar": {"path": f"Common/images/{uin}"},
                "groupName": group_name,
                "groupId": group_id,
                "addedAt": added,
                "intimacyScore": 20 + (i * 17) % 80,
                "care": i in (0, 5, 11),
                "isFriend": True,
                "deleted": False,
                "zoneAccess": None if i in (3, 14) else (False if i == 20 else True),
            }
        )
    return owner, friends, persons


# ------------------------------------------------------------------ 说说


MSG_YEAR_COUNTS = {
    2010: 11, 2011: 9, 2012: 10, 2013: 8, 2014: 12, 2015: 13, 2016: 10,
    2017: 11, 2018: 14, 2019: 24, 2020: 18, 2021: 13, 2022: 11, 2023: 12,
    2024: 14, 2025: 14, 2026: 10,
}

HOUR_WEIGHTS = {
    **{h: 1.2 for h in (22, 23, 0, 1, 2, 3, 4, 5)},
    **{h: 0.7 for h in (6, 7, 8, 9)},
    **{h: 1.0 for h in (10, 11, 12, 13, 14, 15, 16, 17)},
    **{h: 1.4 for h in (18, 19, 20, 21)},
}


def pick_ts(rng: random.Random, year: int, used: set[int]) -> int:
    hours = list(HOUR_WEIGHTS)
    weights = [HOUR_WEIGHTS[h] for h in hours]
    for _ in range(200):
        month = rng.randint(1, 12)
        day = rng.randint(1, 28)
        hour = rng.choices(hours, weights=weights, k=1)[0]
        minute = rng.randint(0, 59)
        second = rng.randint(0, 59)
        t = ts_of(year, month, day, hour, minute, second)
        if t > int(LAST_DAY.timestamp()):
            continue
        if t in used:
            continue
        used.add(t)
        return t
    raise RuntimeError(f"无法为 {year} 年分配时间戳")


def build_messages(rng: random.Random, owner: dict, persons: list[dict]) -> tuple[list[dict], dict, int]:
    """返回 (全量说说, 年份分片映射, 配图总数)。"""
    total = sum(MSG_YEAR_COUNTS.values())
    texts: list[str] = []
    while len(texts) < total:
        texts.extend(POSTS)
    texts = texts[:total]
    rng.shuffle(texts)
    # 首条说说固定用「开学第一天」，让看板的档案起点更好看
    texts[0] = POSTS[0]
    for i in range(1, len(texts)):
        if texts[i] == texts[i - 1]:
            texts[i] = POSTS[(POSTS.index(texts[i]) + 1) % len(POSTS)]
    # 掺入几条长文
    for j, long_text in enumerate(LONG_POSTS):
        texts[total - 6 - j * 3] = long_text

    used_ts: set[int] = set()
    stamps: list[int] = []
    for year, count in sorted(MSG_YEAR_COUNTS.items()):
        stamps.extend(sorted(pick_ts(rng, year, used_ts) for _ in range(count)))
    stamps.sort()
    # 最新 8 条强制带图 / 评论 / 点赞，让「说说」图版首屏更饱满
    boost_from = len(stamps) - 8

    messages: list[dict] = []
    img_counter = 0
    cid = 0
    for idx, created_at in enumerate(stamps):
        n = idx + 1
        boost = idx >= boost_from
        mid = str(7000000000 + n)
        text = texts[n - 1]

        # 配图：约 35% 的说说带 1–4 张；其中极少数是「只发图没写字」
        images: list[dict] = []
        if boost or rng.random() < 0.35:
            for _ in range(rng.randint(1, 4)):
                img_counter += 1
                fname = f"demo-{img_counter:04d}.jpg"
                img = film_photo(7000 + img_counter, (800, 600))
                (OUT / "Messages" / "images").mkdir(parents=True, exist_ok=True)
                img.save(OUT / "Messages" / "images" / fname, "JPEG", quality=82, optimize=True)
                images.append({"path": f"Messages/images/{fname}"})

        image_only = bool(images) and n in (17, 58, 103, 151, 188)
        if image_only:
            text = ""

        comments: list[dict] = []
        if boost or rng.random() < 0.32:
            for _ in range(rng.randint(2, 3) if boost else rng.randint(1, 3)):
                cid += 1
                top_id = f"c{cid}"
                author = rng.choice(persons)
                base = created_at + rng.randint(60, 7200)
                replies: list[dict] = []
                for _ in range(rng.randint(1, 2) if boost else rng.randint(0, 2)):
                    cid += 1
                    reply_author = owner if rng.random() < 0.55 else rng.choice(persons)
                    replies.append(
                        comment(
                            f"c{cid}",
                            reply_author,
                            rng.choice(COMMENTS),
                            base + rng.randint(60, 3600),
                        )
                    )
                comments.append(comment(top_id, author, rng.choice(COMMENTS), base, replies))
            # 少数说说由主人自己先开口
            if rng.random() < 0.15:
                cid += 1
                comments.append(
                    comment(f"c{cid}", owner, rng.choice(COMMENTS), created_at + rng.randint(30, 600))
                )

        likes: list[dict] = []
        if boost or rng.random() < 0.45:
            pool = rng.sample(persons, k=rng.randint(3, 8) if boost else rng.randint(1, min(8, len(persons))))
            likes = [dict(p) for p in pool]

        recent_visitors: list[dict] = []
        if rng.random() < 0.12:
            for _ in range(rng.randint(1, 3)):
                recent_visitors.append(
                    {"person": rng.choice(persons), "visitedAt": created_at + rng.randint(600, 86400 * 3)}
                )

        msg: dict = {
            "id": mid,
            "author": dict(owner),
            "content": text,
            "summary": clip(text),
            "createdAt": created_at,
            "source": rng.choice(DEVICES) if rng.random() < 0.18 else "",
            "images": images,
            "videos": [],
            "voices": [],
            "audios": [],
            "magics": [],
            "comments": comments,
            "likes": likes,
            "commentCount": len(comments),
            "likeCount": len(likes),
            "recentVisitorCount": len(recent_visitors),
            "recentVisitors": recent_visitors,
        }
        if rng.random() < 0.08:
            msg["location"] = {"name": rng.choice(LOCATIONS)}
        if rng.random() < 0.03:
            rp_author = rng.choice(persons)
            msg["repost"] = {
                "id": f"r{n}",
                "author": dict(rp_author),
                "content": rng.choice(POSTS),
            }
        messages.append(msg)

    by_year: dict[str, list[dict]] = {}
    for m in messages:
        by_year.setdefault(year_key(m["createdAt"]), []).append(m)
    return messages, by_year, img_counter


def build_deleted(rng: random.Random, owner: dict, persons: list[dict]) -> list[dict]:
    out: list[dict] = []
    for i in range(6):
        created_at = ts_of(2013 + i * 2, 3 + i, 9 + i, 21, 12 + i * 5)
        text = POSTS[(i * 7 + 3) % len(POSTS)]
        comments = [
            comment(f"d{i}c1", rng.choice(persons), rng.choice(COMMENTS), created_at + 120),
        ]
        out.append(
            {
                "id": str(7100000000 + i),
                "author": dict(owner),
                "content": text,
                "summary": clip(text),
                "createdAt": created_at,
                "source": "",
                "images": [],
                "videos": [],
                "voices": [],
                "audios": [],
                "magics": [],
                "comments": comments,
                "likes": [],
                "commentCount": len(comments),
                "likeCount": 0,
                "recentVisitorCount": 0,
                "recentVisitors": [],
                "deleted": True,
            }
        )
    return out


# ------------------------------------------------------------------ 相册

ALBUM_PHOTO_COUNTS = [20, 16, 18, 14, 12, 16]
# (年, 月, 日)：两册一年，相册页按年份分段时首屏能连着看到两册
ALBUM_CREATED = [(2019, 5, 12), (2019, 9, 20), (2021, 4, 8), (2021, 10, 2), (2023, 3, 18), (2023, 8, 6)]


def build_albums(rng: random.Random, owner: dict, persons: list[dict]) -> tuple[list[dict], int]:
    alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"
    albums: list[dict] = []
    total_photos = 0
    seen_ids: set[str] = set()
    for ai, meta in enumerate(ALBUMS):
        while True:
            album_id = "".join(rng.choice(alphabet) for _ in range(13))
            if album_id not in seen_ids:
                seen_ids.add(album_id)
                break
        count = ALBUM_PHOTO_COUNTS[ai]
        folder_rel = f"Albums/{meta['className']}/{meta['name']}"
        folder = OUT / "Albums" / meta["className"] / meta["name"]
        folder.mkdir(parents=True, exist_ok=True)

        created_at = ts_of(*ALBUM_CREATED[ai], 10, 30)
        photos: list[dict] = []
        for j in range(count):
            total_photos += 1
            pid = f"{album_id}-{j + 1:03d}"
            photo_ts = created_at + 3600 * (j + 1) * 6 + rng.randint(0, 3600)
            fname = f"{j + 1:03d}.jpg"
            img = film_photo(1000 + ai * 100 + j, (1200, 900))
            img.save(folder / fname, "JPEG", quality=82, optimize=True)

            comments: list[dict] = []
            if rng.random() < 0.25:
                comments.append(
                    comment(
                        f"p{pid}c1",
                        rng.choice(persons),
                        rng.choice(COMMENTS),
                        photo_ts + rng.randint(120, 86400),
                    )
                )
            likes: list[dict] = []
            if rng.random() < 0.4:
                likes = [dict(p) for p in rng.sample(persons, k=rng.randint(1, 4))]

            photo = {
                "id": pid,
                "name": f"{j + 1:03d}",
                "description": rng.choice(PHOTO_DESCS),
                "createdAt": photo_ts,
                "takenAt": photo_ts - rng.randint(0, 7200) if rng.random() < 0.8 else 0,
                "isVideo": False,
                "source": {"path": f"{folder_rel}/{fname}"},
                "comments": comments,
                "likes": likes,
                "commentCount": len(comments),
                "likeCount": len(likes),
            }
            photos.append(photo)

        cover = film_photo(5000 + ai, (1200, 900))
        cover.save(folder / "cover.jpg", "JPEG", quality=82, optimize=True)

        album_comments = [
            comment(f"a{ai}c1", rng.choice(persons), rng.choice(COMMENTS), created_at + 86400)
        ]
        album_likes = [dict(p) for p in rng.sample(persons, k=3)]
        albums.append(
            {
                "id": album_id,
                "name": meta["name"],
                "description": meta["desc"],
                "category": meta["className"],
                "createdAt": created_at,
                "updatedAt": photos[-1]["createdAt"],
                "cover": {"path": f"{folder_rel}/cover.jpg"},
                "noAccess": False,
                "photos": photos,
                "comments": album_comments,
                "likes": album_likes,
                "commentCount": len(album_comments),
                "likeCount": len(album_likes),
            }
        )
    return albums, total_photos


# ------------------------------------------------------------------ 长文 / 视频 / 留言 / 收藏 / 分享 / 访客


def article_html(paras: list[str], image_rel: str | None = None) -> str:
    parts = ["<div class=\"article\">"]
    for p in paras:
        parts.append(f"<p>{p}</p>")
    if image_rel:
        parts.append(f'<p><img src="{image_rel}" alt="" /></p>')
    parts.append("</div>")
    return "".join(parts)


def build_articles(
    rng: random.Random,
    persons: list[dict],
    *,
    titles: list[str],
    categories: list[str],
    paras_pool: list[str],
    prefix: str,
    years: list[int],
    with_images: int,
    image_dir: str,
) -> list[dict]:
    out: list[dict] = []
    for i, title in enumerate(titles):
        year = years[i % len(years)]
        created_at = ts_of(year, 1 + (i * 5) % 12, 3 + (i * 4) % 25, 20, 10 + i)
        paras = [rng.choice(paras_pool) for _ in range(rng.randint(2, 4))]
        image_rel = None
        images: list[dict] = []
        if i < with_images:
            (OUT / image_dir).mkdir(parents=True, exist_ok=True)
            fname = f"{prefix}-img-{i + 1:02d}.jpg"
            film_photo(9000 + i, (800, 600)).save(
                OUT / image_dir / fname, "JPEG", quality=82, optimize=True
            )
            image_rel = f"{image_dir}/{fname}"
            images.append({"path": image_rel})
        body = "".join(paras)
        comments = [
            comment(f"{prefix}{i}c1", rng.choice(persons), rng.choice(COMMENTS), created_at + 3600)
        ]
        likes = [dict(p) for p in rng.sample(persons, k=rng.randint(1, 4))]
        out.append(
            {
                "id": f"{prefix}-{i + 1:03d}",
                "title": title,
                "category": categories[i % len(categories)],
                "summary": clip(body),
                "createdAt": created_at,
                "contentHtml": article_html(paras, image_rel),
                "images": images,
                "comments": comments,
                "likes": likes,
                "commentCount": len(comments),
                "likeCount": len(likes),
            }
        )
    return out


def build_videos(rng: random.Random, persons: list[dict]) -> list[dict]:
    out: list[dict] = []
    (OUT / "Videos" / "images").mkdir(parents=True, exist_ok=True)
    for i, title in enumerate(VIDEO_TITLES):
        created_at = ts_of(2014 + i * 2, 2 + (i * 3) % 10, 8 + i, 15, 20 + i)
        fname = f"cover-{i + 1:02d}.jpg"
        film_photo(9500 + i, (640, 360)).save(
            OUT / "Videos" / "images" / fname, "JPEG", quality=82, optimize=True
        )
        desc = rng.choice(POSTS)
        comments = [
            comment(f"v{i}c1", rng.choice(persons), rng.choice(COMMENTS), created_at + 1800)
        ]
        likes = [dict(p) for p in rng.sample(persons, k=rng.randint(1, 5))]
        out.append(
            {
                "id": f"video-{i + 1:03d}",
                "title": title,
                "description": desc,
                "summary": clip(desc),
                "createdAt": created_at,
                "isLocal": False,
                "cover": {"path": f"Videos/images/{fname}"},
                "externalUrl": "",
                "comments": comments,
                "likes": likes,
                "commentCount": len(comments),
                "likeCount": len(likes),
            }
        )
    return out


def build_boards(rng: random.Random, persons: list[dict]) -> list[dict]:
    out: list[dict] = []
    for i, text in enumerate(BOARD_TEXTS):
        created_at = ts_of(2012 + i * 2, 4 + i, 11 + i, 19, 30 + i)
        author = persons[(i * 5) % len(persons)]
        replies = [
            comment(f"b{i}r1", persons[(i * 5 + 1) % len(persons)], rng.choice(COMMENTS), created_at + 900)
        ]
        out.append(
            {
                "id": f"board-{i + 1:03d}",
                "author": dict(author),
                "contentHtml": f"<p>{text}</p>",
                "summary": clip(text),
                "createdAt": created_at,
                "secret": i == 3,
                "replies": replies,
                "replyCount": len(replies),
            }
        )
    return out


def build_favorites(
    rng: random.Random, persons: list[dict], albums: list[dict], messages: list[dict]
) -> list[dict]:
    out: list[dict] = []
    photo_pool = [p["source"] for a in albums for p in a["photos"]]
    msg_pool = [img for m in messages for img in m["images"]]
    for i, (title, ftype, label) in enumerate(FAVORITE_TITLES):
        created_at = ts_of(2016 + i, 6 + i, 5 + i * 2, 22, 5 + i)
        author = persons[(i * 3) % len(persons)]
        images: list[dict] = []
        if ftype in (2, 4) and photo_pool:
            images = [dict(rng.choice(photo_pool))]
        elif ftype in (5, 7) and msg_pool:
            images = [dict(rng.choice(msg_pool))]
        out.append(
            {
                "id": f"fav-{i + 1:03d}",
                "type": ftype,
                "typeLabel": label,
                "createdAt": created_at,
                "author": dict(author),
                "title": title,
                "summary": clip(rng.choice(POSTS)),
                "reason": rng.choice(COMMENTS),
                "body": rng.choice(POSTS) if ftype == 5 else "",
                "webUrl": "",
                "shareUrl": "",
                "originalUrl": "",
                "userAgent": "",
                "images": images,
                "videos": [],
                "audios": [],
            }
        )
    return out


def build_shares(
    rng: random.Random, persons: list[dict], albums: list[dict], messages: list[dict]
) -> list[dict]:
    out: list[dict] = []
    photo_pool = [p["source"] for a in albums for p in a["photos"]]
    msg_pool = [img for m in messages for img in m["images"]]
    for i, (title, desc, from_name, stype) in enumerate(SHARE_SOURCES):
        created_at = ts_of(2015 + i, 1 + (i * 2) % 12, 7 + i, 21, 40 + i)
        author = persons[(i * 7) % len(persons)]
        source_images: list[dict] = []
        if stype in (2, 3) and photo_pool:
            source_images = [dict(p) for p in rng.sample(photo_pool, k=rng.randint(1, 3))]
        elif stype == 1 and msg_pool:
            source_images = [dict(rng.choice(msg_pool))]
        comments = [
            comment(f"s{i}c1", rng.choice(persons), rng.choice(COMMENTS), created_at + 2400)
        ]
        likes = [dict(p) for p in rng.sample(persons, k=rng.randint(1, 6))]
        out.append(
            {
                "id": f"share-{i + 1:03d}",
                "author": dict(author),
                "type": stype,
                "typeLabel": {1: "日志", 2: "相册", 3: "照片", 4: "网页", 18: "音乐"}.get(stype, "其他"),
                "createdAt": created_at,
                "description": rng.choice(POSTS),
                "summary": clip(rng.choice(POSTS)),
                "sourceTitle": title,
                "sourceDescription": desc,
                "sourceUrl": "",
                "sourceFromName": from_name,
                "sourceFromUrl": "",
                "sourceCount": rng.randint(0, 40),
                "sourceImages": source_images,
                "comments": comments,
                "likes": likes,
                "commentCount": len(comments),
                "likeCount": len(likes),
                "visitorCount": rng.randint(3, 60),
            }
        )
    return out


def build_visitors(rng: random.Random, persons: list[dict], messages: list[dict]) -> list[dict]:
    out: list[dict] = []
    msg_pool = [img for m in messages for img in m["images"]]
    for i in range(20):
        p = persons[(i * 5 + 2) % len(persons)]
        visited_at = ts_of(2018 + (i % 9), 1 + (i * 3) % 12, 2 + (i * 2) % 26, 8 + i % 14, 15 + i)
        viewed_messages = []
        if msg_pool and i % 2 == 0:
            img = rng.choice(msg_pool)
            viewed_messages = [
                {
                    "id": f"vm{i}",
                    "title": VISITOR_TITLES[i % len(VISITOR_TITLES)],
                    "url": "",
                    "image": dict(img),
                }
            ]
        co_visitors = []
        if i % 3 == 0:
            co_visitors = [
                {"person": persons[(i * 5 + 4) % len(persons)], "visitedAt": visited_at + 60}
            ]
        out.append(
            {
                "id": f"{p['uin']}_{visited_at}",
                "visitor": dict(p),
                "visitedAt": visited_at,
                "source": i % 4,
                "platform": i % 3,
                "serviceSource": 0,
                "hideFrom": 0,
                "hidden": i == 7,
                "yellow": 1 if i % 5 == 0 else 0,
                "superVip": 1 if i % 7 == 0 else 0,
                "viewed": {
                    "messages": viewed_messages,
                    "blogs": [],
                    "photos": [],
                    "shares": [],
                },
                "coVisitors": co_visitors,
            }
        )
    return out


# ------------------------------------------------------------------ main


def main() -> int:
    if not SPA_SRC.exists():
        print(f"找不到查看器构建产物：{SPA_SRC}")
        return 1

    if OUT.exists():
        shutil.rmtree(OUT)
    OUT.mkdir(parents=True)

    # 1) 查看器与根入口（唯一允许从桌面端源码目录复制的内容）
    shutil.copytree(SPA_SRC, OUT / "Common" / "spa")
    shutil.copy2(SPA_SRC / "export-entry.html", OUT / "index.html")

    rng = random.Random(SEED)
    owner, friends, persons = build_people()

    # 2) 头像（本地文件、无扩展名、JPEG 字节）
    (OUT / "Common" / "images").mkdir(parents=True, exist_ok=True)
    avatar(OWNER_NAME, 1).resize((160, 160), Image.LANCZOS).save(
        OUT / "Common" / "images" / OWNER_UIN, format="JPEG", quality=90
    )
    for i, p in enumerate(persons):
        avatar(p["name"], 100 + i).resize((160, 160), Image.LANCZOS).save(
            OUT / "Common" / "images" / p["uin"], format="JPEG", quality=90
        )
    # 查看器 index.html 引用 ../images/favicon.ico，补一个占位图标避免 404
    avatar(OWNER_NAME, 1).resize((32, 32), Image.LANCZOS).save(
        OUT / "Common" / "images" / "favicon.ico", format="ICO", sizes=[(32, 32)]
    )

    # 3) 说说
    messages, messages_by_year, msg_images = build_messages(rng, owner, persons)
    deleted = build_deleted(rng, owner, persons)

    msg_index = [
        {
            "id": m["id"],
            "createdAt": m["createdAt"],
            "summary": m["summary"],
            "imageCount": len(m["images"]),
            "videoCount": len(m["videos"]),
            "thumbs": m["images"][:4],
            "commentCount": m["commentCount"],
            "likeCount": m["likeCount"],
        }
        for m in sorted(messages, key=lambda x: x["createdAt"], reverse=True)
    ]

    write_doc("messages.index", msg_index, "Messages/data/index.js")
    for year, items in sorted(messages_by_year.items()):
        write_doc(f"messages.year.{year}", items, f"Messages/data/year-{year}.js")
    write_doc("messages.deleted", deleted, "Messages/data/deleted.js")

    # 4) 相册
    albums, total_photos = build_albums(rng, owner, persons)
    album_index = [
        {
            "id": a["id"],
            "name": a["name"],
            "description": a["description"],
            "category": a["category"],
            "createdAt": a["createdAt"],
            "updatedAt": a["updatedAt"],
            "cover": a["cover"],
            "photoCount": len(a["photos"]),
            "commentCount": a["commentCount"],
            "likeCount": a["likeCount"],
            "noAccess": a["noAccess"],
        }
        for a in albums
    ]
    write_doc("photos.index", album_index, "Albums/data/index.js")
    for a in albums:
        write_doc(
            f"photos.album.{a['id']}",
            a,
            f"Albums/data/album-{encode_album_id(a['id'])}.js",
        )

    # 5) 日志 / 日记
    blogs = build_articles(
        rng,
        persons,
        titles=BLOG_TITLES,
        categories=BLOG_CATEGORIES,
        paras_pool=BLOG_PARAS,
        prefix="blog",
        years=[2012, 2014, 2016, 2018, 2020, 2021, 2023, 2025],
        with_images=3,
        image_dir="Blogs/images",
    )
    diaries = build_articles(
        rng,
        persons,
        titles=DIARY_TITLES,
        categories=["日记"],
        paras_pool=DIARY_PARAS,
        prefix="diary",
        years=[2019, 2021, 2023, 2025],
        with_images=1,
        image_dir="Diaries/images",
    )

    def write_articles(prefix: str, module_dir: str, items: list[dict]) -> None:
        index = [
            {
                "id": a["id"],
                "title": a["title"],
                "category": a["category"],
                "summary": a["summary"],
                "createdAt": a["createdAt"],
                "hasContent": bool(a["contentHtml"]),
                "hasImages": bool(a["images"]),
                "commentCount": a["commentCount"],
                "likeCount": a["likeCount"],
            }
            for a in sorted(items, key=lambda x: x["createdAt"], reverse=True)
        ]
        write_doc(f"{prefix}.index", index, f"{module_dir}/data/index.js")
        by_year: dict[str, list[dict]] = {}
        for a in items:
            by_year.setdefault(year_key(a["createdAt"]), []).append(a)
        for year, group in sorted(by_year.items()):
            write_doc(f"{prefix}.year.{year}", group, f"{module_dir}/data/year-{year}.js")

    write_articles("blogs", "Blogs", blogs)
    write_articles("diaries", "Diaries", diaries)

    # 6) 视频
    videos = build_videos(rng, persons)
    video_index = [
        {
            "id": v["id"],
            "title": v["title"],
            "summary": v["summary"],
            "createdAt": v["createdAt"],
            "isLocal": v["isLocal"],
            "cover": v["cover"],
            "commentCount": v["commentCount"],
            "likeCount": v["likeCount"],
        }
        for v in sorted(videos, key=lambda x: x["createdAt"], reverse=True)
    ]
    write_doc("videos.index", video_index, "Videos/data/index.js")
    video_by_year: dict[str, list[dict]] = {}
    for v in videos:
        video_by_year.setdefault(year_key(v["createdAt"]), []).append(v)
    for year, group in sorted(video_by_year.items()):
        write_doc(f"videos.year.{year}", group, f"Videos/data/year-{year}.js")

    # 7) 留言
    boards = build_boards(rng, persons)
    write_doc("boards.author", {"message": "欢迎留言，路过也留个脚印。", "sign": OWNER_NAME}, "Boards/data/author.js")
    board_index = [
        {
            "id": b["id"],
            "author": b["author"],
            "summary": b["summary"],
            "createdAt": b["createdAt"],
            "secret": b["secret"],
            "replyCount": b["replyCount"],
        }
        for b in sorted(boards, key=lambda x: x["createdAt"], reverse=True)
    ]
    write_doc("boards.index", board_index, "Boards/data/index.js")
    board_by_year: dict[str, list[dict]] = {}
    for b in boards:
        board_by_year.setdefault(year_key(b["createdAt"]), []).append(b)
    for year, group in sorted(board_by_year.items()):
        write_doc(f"boards.year.{year}", group, f"Boards/data/year-{year}.js")

    # 8) 收藏
    favorites = build_favorites(rng, persons, albums, messages)
    favorite_index = [
        {
            "id": f["id"],
            "type": f["type"],
            "typeLabel": f["typeLabel"],
            "createdAt": f["createdAt"],
            "author": f["author"],
            "title": f["title"],
            "summary": f["summary"],
            "imageCount": len(f["images"]),
            "thumbs": f["images"][:4],
            "videoCount": len(f["videos"]),
            "audioCount": len(f["audios"]),
        }
        for f in sorted(favorites, key=lambda x: x["createdAt"], reverse=True)
    ]
    write_doc("favorites.index", favorite_index, "Favorites/data/index.js")
    fav_by_year: dict[str, list[dict]] = {}
    for f in favorites:
        fav_by_year.setdefault(year_key(f["createdAt"]), []).append(f)
    for year, group in sorted(fav_by_year.items()):
        write_doc(f"favorites.year.{year}", group, f"Favorites/data/year-{year}.js")

    # 9) 分享
    shares = build_shares(rng, persons, albums, messages)
    share_index = [
        {
            "id": s["id"],
            "author": s["author"],
            "type": s["type"],
            "typeLabel": s["typeLabel"],
            "createdAt": s["createdAt"],
            "summary": s["summary"],
            "sourceTitle": s["sourceTitle"],
            "sourceUrl": s["sourceUrl"],
            "sourceFromName": s["sourceFromName"],
            "sourceCount": s["sourceCount"],
            "sourceImageCount": len(s["sourceImages"]),
            "sourceThumbs": s["sourceImages"][:4],
            "commentCount": s["commentCount"],
            "likeCount": s["likeCount"],
            "visitorCount": s["visitorCount"],
        }
        for s in sorted(shares, key=lambda x: x["createdAt"], reverse=True)
    ]
    write_doc("shares.index", share_index, "Shares/data/index.js")
    share_by_year: dict[str, list[dict]] = {}
    for s in shares:
        share_by_year.setdefault(year_key(s["createdAt"]), []).append(s)
    for year, group in sorted(share_by_year.items()):
        write_doc(f"shares.year.{year}", group, f"Shares/data/year-{year}.js")

    # 10) 访客
    visitors = build_visitors(rng, persons, messages)
    visitor_index = [
        {
            "id": v["id"],
            "visitor": v["visitor"],
            "visitedAt": v["visitedAt"],
            "source": v["source"],
            "platform": v["platform"],
            "hidden": v["hidden"],
            "yellow": v["yellow"],
            "superVip": v["superVip"],
            "messageCount": len(v["viewed"]["messages"]),
            "blogCount": len(v["viewed"]["blogs"]),
            "photoCount": len(v["viewed"]["photos"]),
            "shareCount": len(v["viewed"]["shares"]),
            "coVisitorCount": len(v["coVisitors"]),
        }
        for v in sorted(visitors, key=lambda x: x["visitedAt"], reverse=True)
    ]
    write_doc("visitors.index", visitor_index, "Visitors/data/index.js")
    visitor_by_year: dict[str, list[dict]] = {}
    for v in visitors:
        visitor_by_year.setdefault(year_key(v["visitedAt"]), []).append(v)
    for year, group in sorted(visitor_by_year.items()):
        write_doc(f"visitors.year.{year}", group, f"Visitors/data/year-{year}.js")

    # 11) 好友
    write_doc("friends.index", friends, "Friends/data/index.js")

    # 12) 清单
    assert total_photos == sum(len(a["photos"]) for a in albums), "stats.photos 与相册实际照片数不一致"
    stats = {
        "messages": len(msg_index),
        "blogs": len(blogs),
        "diaries": len(diaries),
        "photos": total_photos,
        "videos": len(videos),
        "boards": len(boards),
        "favorites": len(favorites),
        "shares": len(shares),
        "friends": len(friends),
        "visitors": len(visitors),
    }
    manifest = {
        "schema": "qzone-archive",
        "schemaVersion": 2,
        "generatedAt": GENERATED_AT,
        "profile": {
            "uin": OWNER_UIN,
            "nickname": OWNER_NAME,
            "avatar": {"path": f"Common/images/{OWNER_UIN}"},
            "isOwner": True,
            "spaceName": SPACE_NAME,
            "description": SPACE_DESC,
            "signature": SIGNATURE,
        },
        "stats": stats,
    }
    (OUT / "Common" / "archive.js").write_text(
        "window.QZ_ARCHIVE = %s;\n" % json.dumps(manifest, ensure_ascii=False, separators=(",", ":")),
        encoding="utf-8",
    )

    # 13) 自检：每个 docKey 对应文件必须存在；统计与实际数据一致；产物不含外部地址
    missing = [k for k, v in DOC_REGISTRY.items() if not (OUT / v).exists()]
    if missing:
        print("缺少数据文档：", missing)
        return 1

    banned = ("http://", "https://", "qlogo", "photo.store.qq.com", "qzone.qq.com")
    leaks: list[str] = []
    for f in OUT.rglob("*.js"):
        if f.is_relative_to(OUT / "Common" / "spa"):
            continue
        text = f.read_text(encoding="utf-8")
        for token in banned:
            if token in text:
                leaks.append(f"{f.relative_to(OUT)} -> {token}")
    if leaks:
        print("产物中出现外部地址：", leaks)
        return 1

    total_records = (
        stats["messages"] + stats["blogs"] + stats["diaries"] + stats["photos"] + stats["videos"]
        + stats["boards"] + stats["favorites"] + stats["shares"] + stats["friends"]
    )
    years = sorted(messages_by_year)
    size = sum(f.stat().st_size for f in OUT.rglob("*") if f.is_file())

    print(f"demo archive v2 -> {OUT}")
    print(f"  说说 {stats['messages']}（已删除 {len(deleted)}）· 配图 {msg_images} 张 · 年份 {years[0]}–{years[-1]}（{len(years)} 年）")
    print(f"  相册 {len(albums)} · 照片 {total_photos} · 视频 {stats['videos']} · 好友 {stats['friends']} · 访客 {stats['visitors']}")
    print(f"  日志 {stats['blogs']} · 日记 {stats['diaries']} · 留言 {stats['boards']} · 分享 {stats['shares']} · 收藏 {stats['favorites']}")
    print(f"  记录总数（不含访客）{total_records} · 数据文档 {len(DOC_REGISTRY)} 个 · 总体积 {size / 1048576:.1f} MB")
    return 0


if __name__ == "__main__":
    sys.exit(main())
