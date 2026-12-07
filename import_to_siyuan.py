#!/usr/bin/env python3
"""Import & sync the Linear Algebra (Strang Ch1-6 + BUPT Ch1-7) Markdown textbook into SiYuan Note.

Features:
- Uploads all images from ./images/ to SiYuan assets via /api/asset/upload (reuses already-uploaded assets cleanly without creating duplicates)
- Converts HTML <div style="..."> boxes into native SiYuan Superblocks ({{{row ...}}}) with dark/light-adaptive Kramdown IAL so inner Markdown & LaTeX render cleanly
- Preserves all 4-color <span style="color: ..."> explanations natively
- Converts internal relative .md links into native SiYuan bidirectional block links ((doc_id "label"))
- Non-destructive by default: reuses existing notebook (renaming from --rename-from if present), preserves all existing documents & user annotations/highlights/block IDs, and only creates missing documents unless explicitly listed in --refresh-path

Usage:
  python import_to_siyuan.py --url http://127.0.0.1:6806 --token-from-conf "G:\\siyuan\\conf\\conf.json" --refresh-path "/00 总目录与学习导航"
"""
import argparse
import json
import mimetypes
import os
import pathlib
import re
import ssl
import sys
import time
import urllib.error
import urllib.request
import uuid
from urllib.parse import unquote

ROOT = pathlib.Path(__file__).resolve().parent
DEFAULT_NOTEBOOK = "线性代数导论·北邮融合精讲（第1-6章）"
DEFAULT_RENAME_FROM = "线性代数导论·北邮融合精讲（第1-2章）"

DOC_SPECS = [
    # (rel_md_path_or_None, siyuan_doc_path, display_title)
    ("README.md", "/00 总目录与学习导航", "00 总目录与学习导航"),
    ("00_前置工具箱_数学预备知识.md", "/01 前置工具箱：数学预备知识", "01 前置工具箱：数学预备知识"),

    (None, "/02 第1章 向量引论", "02 第1章 向量引论"),
    ("第1章/1.1_向量与线性组合.md", "/02 第1章 向量引论/1.1 向量与线性组合", "1.1 向量与线性组合"),
    ("第1章/1.2_长度与点积.md", "/02 第1章 向量引论/1.2 长度与点积", "1.2 长度与点积"),
    ("第1章/1.3_矩阵.md", "/02 第1章 向量引论/1.3 矩阵", "1.3 矩阵"),

    (None, "/03 第2章 线性方程组的求解", "03 第2章 线性方程组的求解"),
    ("第2章/2.1_向量与线性方程组.md", "/03 第2章 线性方程组的求解/2.1 向量与线性方程组", "2.1 向量与线性方程组"),
    ("第2章/2.2_高斯消元法.md", "/03 第2章 线性方程组的求解/2.2 高斯消元法", "2.2 高斯消元法"),
    ("第2章/2.3_利用矩阵进行消元.md", "/03 第2章 线性方程组的求解/2.3 利用矩阵进行消元", "2.3 利用矩阵进行消元"),
    ("第2章/2.4_矩阵运算的规则.md", "/03 第2章 线性方程组的求解/2.4 矩阵运算的规则", "2.4 矩阵运算的规则"),
    ("第2章/2.5_逆矩阵.md", "/03 第2章 线性方程组的求解/2.5 逆矩阵", "2.5 逆矩阵"),
    ("第2章/2.6_消元等于分解_A=LU.md", "/03 第2章 线性方程组的求解/2.6 消元等于分解 A=LU", "2.6 消元等于分解 A=LU"),
    ("第2章/2.7_转置与置换.md", "/03 第2章 线性方程组的求解/2.7 转置与置换", "2.7 转置与置换"),
    ("第2章/2.8_讲义专题_相抵标准形与矩阵的秩.md", "/03 第2章 线性方程组的求解/2.8 讲义专题：相抵标准形与矩阵的秩", "2.8 讲义专题：相抵标准形与矩阵的秩"),

    (None, "/04 第3章 向量空间", "04 第3章 向量空间"),
    ("第3章/3.0_讲义专题_三维向量代数与空间解析几何.md", "/04 第3章 向量空间/3.0 讲义专题：三维向量代数与空间解析几何", "3.0 讲义专题：三维向量代数与空间解析几何"),
    ("第3章/3.1_向量空间.md", "/04 第3章 向量空间/3.1 向量空间", "3.1 向量空间"),
    ("第3章/3.2_A的零空间_求解Ax=0与Rx=0.md", "/04 第3章 向量空间/3.2 A的零空间：求解 Ax=0 与 Rx=0", "3.2 A的零空间：求解 Ax=0 与 Rx=0"),
    ("第3章/3.3_Ax=b的全解.md", "/04 第3章 向量空间/3.3 Ax=b 的全解", "3.3 Ax=b 的全解"),
    ("第3章/3.4_线性无关_基与维数.md", "/04 第3章 向量空间/3.4 线性无关、基与维数", "3.4 线性无关、基与维数"),
    ("第3章/3.5_四个子空间的维数.md", "/04 第3章 向量空间/3.5 四个子空间的维数", "3.5 四个子空间的维数"),

    (None, "/05 第4章 正交性", "05 第4章 正交性"),
    ("第4章/4.1_四个子空间的正交性.md", "/05 第4章 正交性/4.1 四个子空间的正交性", "4.1 四个子空间的正交性"),
    ("第4章/4.2_投影.md", "/05 第4章 正交性/4.2 投影", "4.2 投影"),
    ("第4章/4.3_最小二乘估计.md", "/05 第4章 正交性/4.3 最小二乘估计", "4.3 最小二乘估计"),
    ("第4章/4.4_标准正交基与格拉姆-施密特方法.md", "/05 第4章 正交性/4.4 标准正交基与格拉姆-施密特方法", "4.4 标准正交基与格拉姆-施密特方法"),

    (None, "/06 第5章 行列式", "06 第5章 行列式"),
    ("第5章/5.1_行列式的性质.md", "/06 第5章 行列式/5.1 行列式的性质", "5.1 行列式的性质"),
    ("第5章/5.2_排列与代数余子式.md", "/06 第5章 行列式/5.2 排列与代数余子式", "5.2 排列与代数余子式"),
    ("第5章/5.3_克拉默法则_逆矩阵与体积.md", "/06 第5章 行列式/5.3 克拉默法则、逆矩阵与体积", "5.3 克拉默法则、逆矩阵与体积"),

    (None, "/07 第6章 特征值与特征向量", "07 第6章 特征值与特征向量"),
    ("第6章/6.0_讲义专题_一般线性空间与线性变换.md", "/07 第6章 特征值与特征向量/6.0 讲义专题：一般线性空间与线性变换", "6.0 讲义专题：一般线性空间与线性变换"),
    ("第6章/6.1_特征值简介.md", "/07 第6章 特征值与特征向量/6.1 特征值简介", "6.1 特征值简介"),
    ("第6章/6.2_矩阵对角化.md", "/07 第6章 特征值与特征向量/6.2 矩阵对角化", "6.2 矩阵对角化"),
    ("第6章/6.3_微分方程组.md", "/07 第6章 特征值与特征向量/6.3 微分方程组", "6.3 微分方程组"),
    ("第6章/6.4_对称矩阵.md", "/07 第6章 特征值与特征向量/6.4 对称矩阵", "6.4 对称矩阵"),
    ("第6章/6.5_正定矩阵.md", "/07 第6章 特征值与特征向量/6.5 正定矩阵", "6.5 正定矩阵"),
]


class SiYuanClient:
    def __init__(self, base_url: str, token: str = "", auth_code: str = "", insecure: bool = False):
        self.base_url = base_url.rstrip("/")
        self.token = token
        self.auth_code = auth_code
        self.cookie = ""
        self.ssl_ctx = ssl._create_unverified_context() if insecure else ssl.create_default_context()
        self.opener = urllib.request.build_opener(
            urllib.request.ProxyHandler({}),
            urllib.request.HTTPSHandler(context=self.ssl_ctx),
        )

    def login_with_auth_code(self):
        if not self.auth_code:
            return
        req = urllib.request.Request(
            self.base_url + "/api/system/loginAuth",
            data=json.dumps({"authCode": self.auth_code}).encode("utf-8"),
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with self.opener.open(req, timeout=30) as resp:
            cookies = resp.headers.get_all("Set-Cookie") or []
            cookie_parts = [c.split(";", 1)[0] for c in cookies if "=" in c]
            if cookie_parts:
                self.cookie = "; ".join(cookie_parts)
            body = json.loads(resp.read().decode("utf-8"))
            if body.get("code") != 0:
                raise RuntimeError(f"loginAuth failed: {body}")

    def _headers(self, content_type="application/json"):
        h = {}
        if content_type:
            h["Content-Type"] = content_type
        if self.token:
            h["Authorization"] = f"Token {self.token}"
        if self.cookie:
            h["Cookie"] = self.cookie
        return h

    def call(self, endpoint: str, payload: dict | None = None, retries: int = 6):
        data = json.dumps(payload or {}, ensure_ascii=False).encode("utf-8")
        last_err = None
        for attempt in range(retries):
            req = urllib.request.Request(
                self.base_url + endpoint,
                data=data,
                headers=self._headers("application/json"),
                method="POST",
            )
            try:
                with self.opener.open(req, timeout=120) as resp:
                    res = json.loads(resp.read().decode("utf-8"))
                if res.get("code") == 0:
                    return res
                msg = str(res.get("msg", ""))
                d = res.get("data")
                if (isinstance(d, dict) and d.get("reason") == "indexUnavailable") or "index" in msg.lower():
                    time.sleep(2.0)
                    last_err = RuntimeError(f"API {endpoint} retrying: {res}")
                    continue
                raise RuntimeError(f"API {endpoint} error: {res}")
            except urllib.error.URLError as e:
                last_err = e
                time.sleep(2.0)
        raise last_err

    def upload_asset(self, file_path: pathlib.Path) -> str:
        boundary = f"----SiYuanBoundary{uuid.uuid4().hex}"
        mime = mimetypes.guess_type(str(file_path))[0] or "application/octet-stream"
        raw = file_path.read_bytes()
        parts = [
            (
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="assetsDirPath"\r\n\r\n'
                f"/assets/\r\n"
            ).encode("utf-8"),
            (
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="file[]"; filename="{file_path.name}"\r\n'
                f"Content-Type: {mime}\r\n\r\n"
            ).encode("utf-8")
            + raw
            + b"\r\n",
            f"--{boundary}--\r\n".encode("utf-8"),
        ]
        body = b"".join(parts)
        req = urllib.request.Request(
            self.base_url + "/api/asset/upload",
            data=body,
            headers=self._headers(f"multipart/form-data; boundary={boundary}"),
            method="POST",
        )
        with self.opener.open(req, timeout=60) as resp:
            res = json.loads(resp.read().decode("utf-8"))
        if res.get("code") != 0:
            raise RuntimeError(f"Upload failed for {file_path.name}: {res}")
        succ = (res.get("data") or {}).get("succMap") or {}
        if file_path.name not in succ:
            raise RuntimeError(f"Upload missing succMap entry for {file_path.name}: {res}")
        return succ[file_path.name]


def convert_div_boxes_to_superblocks(md: str) -> str:
    """Convert <div style="...">...</div> textbook boxes into native SiYuan {{{row ...}}} superblocks."""
    lines = md.splitlines()
    out = []
    in_code = False
    in_box = False
    box_buf = []
    box_style = "border: 1.5px solid #666; border-radius: 8px; padding: 12px 16px; background-color: var(--b3-theme-surface);"

    for line in lines:
        stripped = line.strip()
        if stripped.startswith("```"):
            in_code = not in_code
            (box_buf if in_box else out).append(line)
            continue
        if in_code:
            (box_buf if in_box else out).append(line)
            continue

        if not in_box and re.match(r"^<div\b[^>]*>\s*$", stripped):
            in_box = True
            box_buf = []
            continue

        if in_box and stripped == "</div>":
            in_box = False
            inner = "\n".join(box_buf).strip("\n")
            out.append("{{{row")
            out.append("")
            out.append(inner)
            out.append("")
            out.append("}}}")
            out.append(f'{{: style="{box_style}"}}')
            continue

        if in_box:
            box_buf.append(line)
        else:
            out.append(line)

    if in_box:
        out.extend(box_buf)
    return "\n".join(out)


def rewrite_images_and_links(md: str, src_rel_path: str, asset_map: dict, doc_id_map: dict) -> str:
    src_dir = (ROOT / src_rel_path).parent

    # 1. Rewrite Markdown image paths ![alt](path)
    def repl_img(m):
        alt = m.group(1)
        target = m.group(2).strip().split()[0]
        if target.startswith(("http://", "https://", "assets/")):
            return m.group(0)
        resolved = (src_dir / unquote(target)).resolve()
        if resolved.name in asset_map:
            return f"![{alt}]({asset_map[resolved.name]})"
        return m.group(0)

    md = re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", repl_img, md)

    # 2. Rewrite relative .md links [label](path.md) -> ((doc_id "label"))
    def repl_link(m):
        prefix = m.group(1)
        if prefix == "!":
            return m.group(0)
        label = m.group(2)
        target = m.group(3).strip().split()[0]
        if target.startswith(("http://", "https://", "mailto:", "#", "siyuan://")):
            return m.group(0)
        target_no_anchor = target.split("#")[0]
        if not target_no_anchor.endswith(".md"):
            return m.group(0)
        resolved = (src_dir / unquote(target_no_anchor)).resolve()
        try:
            rel_key = resolved.relative_to(ROOT).as_posix()
        except ValueError:
            return m.group(0)
        if rel_key in doc_id_map:
            safe_label = label.replace('"', "'")
            return f'{prefix}(({doc_id_map[rel_key]} "{safe_label}"))'
        return m.group(0)

    md = re.sub(r"(.?)\[([^\]]+)\]\(([^)]+)\)", repl_link, md)
    return md


CHAPTER_OVERVIEWS = {
    1: (
        "本章对应 Gilbert Strang《线性代数导论（第5版）》第 1 章（1.1–1.3），从向量的线性组合、点积几何一路搭建到矩阵乘法与差分/累加互逆直觉。",
        [
            ("第1章/1.1_向量与线性组合.md", "1.1 向量与线性组合（Strang 1.1 + 3 张原图）"),
            ("第1章/1.2_长度与点积.md", "1.2 长度与点积（Strang 1.2 + 4 张原图）"),
            ("第1章/1.3_矩阵.md", "1.3 矩阵（Strang 1.3 + 北邮讲义 1.2.1 & 2.1.2 补全）"),
        ],
    ),
    2: (
        "本章对应 Gilbert Strang《线性代数导论（第5版）》第 2 章（2.1–2.7）与北邮《线性代数与矩阵论》第 1–2 章主体理论及全部核心计算/证明习题。",
        [
            ("第2章/2.1_向量与线性方程组.md", "2.1 向量与线性方程组（行图 vs 列图 + 讲义 1.1.1/1.1.2）"),
            ("第2章/2.2_高斯消元法.md", "2.2 高斯消元法（讲义 1.1–1.3 全覆盖 + 习题 1.1–1.6）"),
            ("第2章/2.3_利用矩阵进行消元.md", "2.3 利用矩阵进行消元（讲义 2.4.1 三类初等阵 + 习题 2.12–2.13）"),
            ("第2章/2.4_矩阵运算的规则.md", "2.4 矩阵运算的规则（讲义 2.1–2.3 全覆盖 + 习题 2.1–2.6, 2.8–2.11）"),
            ("第2章/2.5_逆矩阵.md", "2.5 逆矩阵（讲义 2.4.2 全覆盖 + 习题 2.14–2.19, 2.27）"),
            ("第2章/2.6_消元等于分解_A=LU.md", "2.6 消元等于分解 A=LU（LU/LDU 分解与复杂度直觉）"),
            ("第2章/2.7_转置与置换.md", "2.7 转置与置换（含补充材料《求导运算的转置》+ 讲义 2.1.3/2.3 + 习题 2.7）"),
            ("第2章/2.8_讲义专题_相抵标准形与矩阵的秩.md", "2.8 讲义专题：相抵标准形与矩阵的秩（讲义 2.5 全覆盖 + 习题 2.20–2.26, 2.28–2.31）"),
        ],
    ),
    3: (
        "本章对应 Gilbert Strang《线性代数导论（第5版）》第 3 章（3.1–3.5）与北邮讲义第 3–4 章，打通三维解析几何、数组向量空间、零空间/全解结构、线性无关与四个基本子空间。",
        [
            ("第3章/3.0_讲义专题_三维向量代数与空间解析几何.md", "3.0 讲义专题：三维向量代数与空间解析几何（讲义 3.1–3.2 + 习题 3.1–3.12）"),
            ("第3章/3.1_向量空间.md", "3.1 向量空间（子空间公理与列空间 + 讲义 4.1 同步补全）"),
            ("第3章/3.2_A的零空间_求解Ax=0与Rx=0.md", "3.2 A的零空间：求解 Ax=0 与 Rx=0（行最简形与基础解系 + 习题 4.21）"),
            ("第3章/3.3_Ax=b的全解.md", "3.3 Ax=b 的全解（通解=特解+齐次解 + 习题 1.7–1.18, 4.22–4.25）"),
            ("第3章/3.4_线性无关_基与维数.md", "3.4 线性无关、基与维数（极大无关组与等价替换 + 习题 4.1–4.14）"),
            ("第3章/3.5_四个子空间的维数.md", "3.5 四个子空间的维数（线性代数基本定理第一部分 + 习题 4.15–4.20）"),
        ],
    ),
    4: (
        "本章对应 Gilbert Strang《线性代数导论（第5版）》第 4 章（4.1–4.4）与北邮讲义第 7.1–7.2.1 节、10.1.2 节，系统展开正交补、投影矩阵、最小二乘法与 Gram-Schmidt 正交化 / QR 分解。",
        [
            ("第4章/4.1_四个子空间的正交性.md", "4.1 四个子空间的正交性（线性代数基本定理第二部分 + 讲义 7.1 内积空间）"),
            ("第4章/4.2_投影.md", "4.2 投影（直线/子空间正交投影与投影矩阵性质）"),
            ("第4章/4.3_最小二乘估计.md", "4.3 最小二乘估计（正规方程、直线拟合与讲义 10.1.2 同步补全）"),
            ("第4章/4.4_标准正交基与格拉姆-施密特方法.md", "4.4 标准正交基与格拉姆-施密特方法（正交矩阵、A=QR 与讲义 7.2.1）"),
        ],
    ),
    5: (
        "本章对应 Gilbert Strang《线性代数导论（第5版）》第 5 章（5.1–5.3）与北邮讲义第 5 章全部内容及习题 5.1–5.22，已采用 Gemini 4 Carbon (High) 全文自然中文精讲重构。",
        [
            ("第5章/5.1_行列式的性质.md", "5.1 行列式的性质（十大公理性质与五大 n 阶套路 + 习题 5.3–5.12）"),
            ("第5章/5.2_排列与代数余子式.md", "5.2 排列与代数余子式（逆序数、Leibniz/Laplace 展开 + 习题 5.1–5.2, 5.14, 5.16–5.19）"),
            ("第5章/5.3_克拉默法则_逆矩阵与体积.md", "5.3 克拉默法则、逆矩阵与体积（伴随阵与秩三分律 + 习题 5.13, 5.15, 5.20–5.22）"),
        ],
    ),
    6: (
        "本章对应 Gilbert Strang《线性代数导论（第5版）》第 6 章（6.1–6.5，含全部 5 处补充材料）与北邮讲义第 6–7 章全部核心理论及习题 6.1–6.34、7.1–7.25，已采用 Gemini 4 Carbon (High) 全文精讲重构。",
        [
            ("第6章/6.0_讲义专题_一般线性空间与线性变换.md", "6.0 讲义专题：一般线性空间与线性变换（基变换与相似表示 + 习题 6.1–6.13）"),
            ("第6章/6.1_特征值简介.md", "6.1 特征值简介（含补充材料 eigshow + 习题 6.14–6.15, 6.19, 6.26）"),
            ("第6章/6.2_矩阵对角化.md", "6.2 矩阵对角化（含补充材料 AB与BA特征值 + 习题 6.16–6.18, 6.20–6.25, 6.27–6.34）"),
            ("第6章/6.3_微分方程组.md", "6.3 微分方程组（矩阵指数、稳定性判据与补充材料）"),
            ("第6章/6.4_对称矩阵.md", "6.4 对称矩阵（实对称谱定理与讲义 7.2.2 + 习题 7.1–7.14）"),
            ("第6章/6.5_正定矩阵.md", "6.5 正定矩阵（二次型、惯性定理、二次曲面与两大补充材料 + 习题 7.15–7.25）"),
        ],
    ),
}


def build_chapter_overview(chapter_num: int, doc_id_map: dict) -> str:
    intro, items = CHAPTER_OVERVIEWS[chapter_num]
    lines = [
        f"# 第 {chapter_num} 章导览",
        "",
        f'> <span style="color: #1565C0;">**💡 本章概览**：{intro}</span>',
        "",
        "## 本章小节目录",
        "",
    ]
    for rel_key, label in items:
        did = doc_id_map[rel_key]
        lines.append(f'- (({did} "{label}"))')
    lines.append("")
    lines.append(f'↩️ 返回 (({doc_id_map["README.md"]} "总目录与学习导航"))')
    return "\n".join(lines)


def chapter_num_from_path(sy_path: str) -> int:
    m = re.search(r"第(\d+)章", sy_path)
    if not m:
        raise ValueError(f"Cannot infer chapter number from {sy_path}")
    return int(m.group(1))


def load_existing_assets(client: SiYuanClient) -> dict[str, str]:
    """Return mapping of local image filename (e.g. fig1_1.png) -> existing assets/... path if already uploaded."""
    existing_files = []
    try:
        entries = client.call("/api/file/readDir", {"path": "/data/assets"}).get("data") or []
        existing_files = [e["name"] for e in entries if not e.get("isDir")]
    except Exception:
        return {}

    reused = {}
    img_dir = ROOT / "images"
    for img in sorted(img_dir.glob("*.png")):
        stem = img.stem
        cands = [n for n in existing_files if n.startswith(stem + "-") and n.endswith(img.suffix)]
        if cands:
            reused[img.name] = "assets/" + sorted(cands)[-1]
    return reused


def replace_doc_content_inplace(client: SiYuanClient, doc_id: str, markdown: str):
    """Replace all child blocks of an existing doc without changing its doc_id."""
    children = client.call("/api/block/getChildBlocks", {"id": doc_id}).get("data") or []
    old_ids = [c["id"] for c in children]
    client.call(
        "/api/block/appendBlock",
        {"dataType": "markdown", "data": markdown, "parentID": doc_id},
    )
    for oid in old_ids:
        client.call("/api/block/deleteBlock", {"id": oid})


def patch_doc_28_next_link(client: SiYuanClient, doc_28_id: str, doc_30_id: str):
    """Safely append next-chapter link to 2.8's bottom navigation block if not already linked."""
    children = client.call("/api/block/getChildBlocks", {"id": doc_28_id}).get("data") or []
    if not children:
        return False
    last_id = children[-1]["id"]
    kramdown = client.call("/api/block/getBlockKramdown", {"id": last_id})["data"]["kramdown"]
    if doc_30_id in kramdown or "3.0" in kramdown:
        return False
    # Strip trailing IAL {: id="..."} before updating block markdown
    body = re.sub(r"\n?\{:[^}]*\}\s*$", "", kramdown).rstrip()
    new_md = f'{body} ｜ ➡️ 下一节：(({doc_30_id} "3.0 讲义专题：三维向量代数与空间解析几何"))'
    client.call(
        "/api/block/updateBlock",
        {"dataType": "markdown", "data": new_md, "id": last_id},
    )
    return True


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--url", default="", help="SiYuan base URL, e.g. http://127.0.0.1:6806")
    parser.add_argument("--token", default="", help="SiYuan API token")
    parser.add_argument("--token-env", default="", help="Environment variable holding SiYuan API token")
    parser.add_argument("--token-from-conf", default="", help="Path to local SiYuan conf.json")
    parser.add_argument("--auth-code-env", default="", help="Environment variable holding SiYuan accessAuthCode")
    parser.add_argument("--creds-file", default="", help="Path to JSON creds file containing url and accessAuthCode/token")
    parser.add_argument("--notebook", default=DEFAULT_NOTEBOOK)
    parser.add_argument("--rename-from", default=DEFAULT_RENAME_FROM, help="Existing notebook name to rename in-place if target notebook does not exist")
    parser.add_argument("--refresh-path", action="append", default=[], help="SiYuan doc hpath to refresh in-place even if it already exists (repeatable)")
    parser.add_argument("--reset-notebook", action="store_true", help="Remove existing target notebook before re-importing (DESTRUCTIVE)")
    parser.add_argument("--insecure", action="store_true", help="Skip TLS cert verification")
    args = parser.parse_args()

    url = args.url
    token = args.token
    auth_code = os.environ.get(args.auth_code_env, "") if args.auth_code_env else ""
    if args.creds_file:
        creds = json.loads(pathlib.Path(args.creds_file).read_text(encoding="utf-8"))
        url = url or creds.get("url", "")
        token = token or creds.get("token", "")
        auth_code = auth_code or creds.get("accessAuthCode", "")
    if not token and args.token_env:
        token = os.environ.get(args.token_env, "")
    if not token and args.token_from_conf:
        conf = json.loads(pathlib.Path(args.token_from_conf).read_text(encoding="utf-8"))
        token = (conf.get("api") or {}).get("token", "")
    if not url:
        raise SystemExit("Error: --url or --creds-file is required")

    client = SiYuanClient(url, token=token, auth_code=auth_code, insecure=args.insecure)
    if auth_code and not token:
        client.login_with_auth_code()
        try:
            conf_res = client.call("/api/system/getConf")
            api_tok = (((conf_res.get("data") or {}).get("conf") or {}).get("api") or {}).get("token", "")
            if api_tok:
                client.token = api_tok
        except Exception:
            pass

    ver = client.call("/api/system/version")["data"]
    print(f"Connected to SiYuan v{ver} at {url}")

    # 1. Find, rename, or create notebook (NEVER touch unrelated notebooks)
    nbs = (client.call("/api/notebook/lsNotebooks")["data"] or {}).get("notebooks") or []
    existing = [n for n in nbs if n["name"] == args.notebook]
    if not existing and args.rename_from:
        old_matches = [n for n in nbs if n["name"] == args.rename_from]
        if old_matches:
            old_nb = old_matches[0]
            if old_nb.get("closed"):
                client.call("/api/notebook/openNotebook", {"notebook": old_nb["id"]})
            if not args.reset_notebook:
                print(f"Renaming existing notebook {old_nb['id']}: '{args.rename_from}' -> '{args.notebook}'")
                client.call("/api/notebook/renameNotebook", {"notebook": old_nb["id"], "name": args.notebook})
                old_nb["name"] = args.notebook
                existing = [old_nb]
            else:
                existing = [old_nb]

    if existing and args.reset_notebook:
        print(f"Resetting existing notebook {existing[0]['id']} ({existing[0]['name']})...")
        client.call("/api/notebook/removeNotebook", {"notebook": existing[0]["id"]})
        existing = []
        time.sleep(1)

    if existing:
        nb_id = existing[0]["id"]
        if existing[0].get("closed"):
            client.call("/api/notebook/openNotebook", {"notebook": nb_id})
        print(f"Using existing notebook: {nb_id} ({args.notebook})")
    else:
        nb_id = client.call("/api/notebook/createNotebook", {"name": args.notebook})["data"]["notebook"]["id"]
        print(f"Created notebook: {nb_id} ({args.notebook})")

    # Set notebook sort mode to Name ASC (0) so 00..07 & 1.1..6.5 sort cleanly
    try:
        nb_conf = client.call("/api/notebook/getNotebookConf", {"notebook": nb_id})["data"]["conf"]
        nb_conf["sortMode"] = 0
        client.call("/api/notebook/setNotebookConf", {"notebook": nb_id, "conf": nb_conf})
    except Exception as e:
        print(f"Warning: could not set sortMode: {e}")

    # 2. Reuse already-uploaded images & upload missing images in ./images/
    img_dir = ROOT / "images"
    img_files = sorted(img_dir.glob("*.png"))
    asset_map = load_existing_assets(client)
    reused_cnt = len(asset_map)
    uploaded_cnt = 0
    for img in img_files:
        if img.name not in asset_map:
            asset_map[img.name] = client.upload_asset(img)
            uploaded_cnt += 1
    print(f"Assets ready: {len(asset_map)} total ({reused_cnt} reused, {uploaded_cnt} newly uploaded).")

    # 3. Pass 1: Discover existing docs & create missing docs to reserve all 38 doc IDs
    doc_id_map = {}      # rel_md_path -> doc_id
    siyuan_path_ids = {} # siyuan_doc_path -> doc_id
    existing_paths = set()
    refresh_set = set(args.refresh_path)

    for rel_md, sy_path, title in DOC_SPECS:
        ids = client.call(
            "/api/filetree/getIDsByHPath",
            {"notebook": nb_id, "path": sy_path},
        ).get("data") or []
        if ids:
            did = ids[0]
            existing_paths.add(sy_path)
            status = "KEEP (refresh)" if sy_path in refresh_set else "KEEP (untouched)"
        else:
            did = client.call(
                "/api/filetree/createDocWithMd",
                {"notebook": nb_id, "path": sy_path, "markdown": "正在导入内容……"},
            )["data"]
            status = "CREATE"
        siyuan_path_ids[sy_path] = did
        if rel_md:
            doc_id_map[rel_md] = did
        print(f"  [Pass 1] {status:16s} {did} -> {sy_path}")

    # 4. Pass 2: Populate newly created docs and explicitly refreshed docs
    populated = 0
    skipped = 0
    for rel_md, sy_path, title in DOC_SPECS:
        did = siyuan_path_ids[sy_path]
        if sy_path in existing_paths and sy_path not in refresh_set:
            skipped += 1
            continue

        if rel_md is None:
            ch_num = chapter_num_from_path(sy_path)
            converted = build_chapter_overview(ch_num, doc_id_map)
        else:
            raw_md = (ROOT / rel_md).read_text(encoding="utf-8")
            converted = convert_div_boxes_to_superblocks(raw_md)
            converted = rewrite_images_and_links(converted, rel_md, asset_map, doc_id_map)

        replace_doc_content_inplace(client, did, converted)
        populated += 1
        tag = "REFRESH" if sy_path in existing_paths else "IMPORT "
        print(f"  [Pass 2] {tag} {sy_path} ({len(converted)} chars)")

    # 5. If 2.8 was kept untouched, gently patch only its bottom nav block to link forward to 3.0
    doc_28_rel = "第2章/2.8_讲义专题_相抵标准形与矩阵的秩.md"
    doc_30_rel = "第3章/3.0_讲义专题_三维向量代数与空间解析几何.md"
    if doc_28_rel in doc_id_map and doc_30_rel in doc_id_map:
        if patch_doc_28_next_link(client, doc_id_map[doc_28_rel], doc_id_map[doc_30_rel]):
            print("  [Bridge] Patched 2.8 bottom nav -> 3.0 cleanly (preserving all other blocks).")

    # 6. Final DOM verification across representative chapters (README + Ch 3-6)
    check_keys = [
        "README.md",
        "第3章/3.0_讲义专题_三维向量代数与空间解析几何.md",
        "第3章/3.5_四个子空间的维数.md",
        "第4章/4.4_标准正交基与格拉姆-施密特方法.md",
        "第5章/5.1_行列式的性质.md",
        "第5章/5.3_克拉默法则_逆矩阵与体积.md",
        "第6章/6.0_讲义专题_一般线性空间与线性变换.md",
        "第6章/6.5_正定矩阵.md",
    ]
    time.sleep(1.5)
    warnings = 0
    for check_key in check_keys:
        did = doc_id_map[check_key]
        dom = client.call("/api/block/getBlockDOM", {"id": did})["data"]["dom"]
        has_raw_div = "&lt;/div&gt;" in dom or "NodeHTMLBlock" in dom
        math_cnt = dom.count("NodeMathBlock") + dom.count("inline-math")
        img_cnt = dom.count('data-type="img"') + dom.count("<img ")
        ref_cnt = dom.count('data-type="block-ref"')
        print(f"  [Verify] {check_key}: raw_div_leak={has_raw_div}, math_nodes={math_cnt}, imgs={img_cnt}, block_refs={ref_cnt}")
        if has_raw_div:
            warnings += 1
            print(f"    WARNING: raw div detected in {check_key}!")

    print(
        f"\nDONE! Notebook '{args.notebook}' ({nb_id}): {len(DOC_SPECS)} total docs "
        f"({populated} imported/refreshed, {skipped} preserved untouched), "
        f"{len(asset_map)} images ({uploaded_cnt} new), warnings={warnings}."
    )


if __name__ == "__main__":
    main()
