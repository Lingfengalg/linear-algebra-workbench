# -*- coding: utf-8 -*-
r"""
Compile static content bundles for Linear Algebra Study Workbench.
Reads READ-ONLY from F:\线性代数导论\ original 31 .md files + images/ +
workbench/supplement_chapters/ + scratch/reclassified_exercises.json.
Writes static JSON chunks + copied images under F:\线性代数导论\workbench\public\.
NEVER modifies any original textbook .md file or siyuan-sync-kit.
"""
import json, os, re, shutil
from collections import defaultdict

WORKBENCH_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
TEXTBOOK_ROOT = os.path.dirname(WORKBENCH_ROOT)
SUPP_MD = os.path.join(WORKBENCH_ROOT, 'supplement_chapters', '3.0.2_讲义补全_一般空间曲面_旋转曲面与空间曲线投影.md')
EX_JSON = os.path.join(WORKBENCH_ROOT, 'data_source', 'reclassified_exercises.json')
PUB_DATA = os.path.join(WORKBENCH_ROOT, 'public', 'data')
PUB_CHAPS = os.path.join(PUB_DATA, 'chapters')
PUB_IMAGES = os.path.join(WORKBENCH_ROOT, 'public', 'images')

CHAPTER_MANIFEST = [
    ('00',    '序章 · 数学工具',   '00 前置工具箱：数学预备知识',         '00_前置工具箱_数学预备知识.md'),
    ('1.1',   '第 1 章 向量引论',  '1.1 向量与线性组合',                   r'第1章\1.1_向量与线性组合.md'),
    ('1.2',   '第 1 章 向量引论',  '1.2 长度与点积',                       r'第1章\1.2_长度与点积.md'),
    ('1.3',   '第 1 章 向量引论',  '1.3 矩阵与 Ax',                        r'第1章\1.3_矩阵.md'),
    ('2.1',   '第 2 章 矩阵与消元','2.1 向量与线性方程组',                 r'第2章\2.1_向量与线性方程组.md'),
    ('2.2',   '第 2 章 矩阵与消元','2.2 高斯消元法',                       r'第2章\2.2_高斯消元法.md'),
    ('2.3',   '第 2 章 矩阵与消元','2.3 利用矩阵进行消元',                 r'第2章\2.3_利用矩阵进行消元.md'),
    ('2.4',   '第 2 章 矩阵与消元','2.4 矩阵运算的规则',                   r'第2章\2.4_矩阵运算的规则.md'),
    ('2.5',   '第 2 章 矩阵与消元','2.5 逆矩阵',                           r'第2章\2.5_逆矩阵.md'),
    ('2.6',   '第 2 章 矩阵与消元','2.6 消元 = 分解：A=LU',                r'第2章\2.6_消元等于分解_A=LU.md'),
    ('2.7',   '第 2 章 矩阵与消元','2.7 转置与置换',                       r'第2章\2.7_转置与置换.md'),
    ('2.8',   '第 2 章 矩阵与消元','2.8 专题：相抵标准形与矩阵的秩',       r'第2章\2.8_讲义专题_相抵标准形与矩阵的秩.md'),
    ('3.0',   '第 3 章 空间与方程','3.0 专题：三维向量代数与空间解析几何', r'第3章\3.0_讲义专题_三维向量代数与空间解析几何.md'),
    ('3.0.2', '第 3 章 空间与方程','3.0+ 讲义补全：空间曲面、旋转曲面与投影', SUPP_MD),
    ('3.1',   '第 3 章 空间与方程','3.1 向量空间',                         r'第3章\3.1_向量空间.md'),
    ('3.2',   '第 3 章 空间与方程','3.2 A 的零空间：求解 Ax=0 与 Rx=0',    r'第3章\3.2_A的零空间_求解Ax=0与Rx=0.md'),
    ('3.3',   '第 3 章 空间与方程','3.3 Ax=b 的全解',                      r'第3章\3.3_Ax=b的全解.md'),
    ('3.4',   '第 3 章 空间与方程','3.4 线性无关、基与维数',               r'第3章\3.4_线性无关_基与维数.md'),
    ('3.5',   '第 3 章 空间与方程','3.5 四个子空间的维数',                 r'第3章\3.5_四个子空间的维数.md'),
    ('4.1',   '第 4 章 正交与投影','4.1 四个子空间的正交性',               r'第4章\4.1_四个子空间的正交性.md'),
    ('4.2',   '第 4 章 正交与投影','4.2 投影',                             r'第4章\4.2_投影.md'),
    ('4.3',   '第 4 章 正交与投影','4.3 最小二乘估计',                     r'第4章\4.3_最小二乘估计.md'),
    ('4.4',   '第 4 章 正交与投影','4.4 标准正交基与格拉姆–施密特方法',    r'第4章\4.4_标准正交基与格拉姆-施密特方法.md'),
    ('5.1',   '第 5 章 行列式',    '5.1 行列式的性质',                     r'第5章\5.1_行列式的性质.md'),
    ('5.2',   '第 5 章 行列式',    '5.2 排列与代数余子式',                 r'第5章\5.2_排列与代数余子式.md'),
    ('5.3',   '第 5 章 行列式',    '5.3 克拉默法则、逆矩阵与体积',         r'第5章\5.3_克拉默法则_逆矩阵与体积.md'),
    ('6.0',   '第 6 章 特征值与二次型','6.0 专题：一般线性空间与线性变换', r'第6章\6.0_讲义专题_一般线性空间与线性变换.md'),
    ('6.1',   '第 6 章 特征值与二次型','6.1 特征值简介',                   r'第6章\6.1_特征值简介.md'),
    ('6.2',   '第 6 章 特征值与二次型','6.2 矩阵对角化',                   r'第6章\6.2_矩阵对角化.md'),
    ('6.3',   '第 6 章 特征值与二次型','6.3 微分方程组',                   r'第6章\6.3_微分方程组.md'),
    ('6.4',   '第 6 章 特征值与二次型','6.4 对称矩阵',                     r'第6章\6.4_对称矩阵.md'),
    ('6.5',   '第 6 章 特征值与二次型','6.5 正定矩阵、二次型与二次曲面',   r'第6章\6.5_正定矩阵.md'),
]

# Filename basename -> section id map for internal textbook links
FILE_TO_SEC = {}
for sid, _, _, rel in CHAPTER_MANIFEST:
    FILE_TO_SEC[os.path.basename(rel)] = sid

def rewrite_markdown_links(md_text):
    # 1. Normalize image paths: ![alt](../images/foo.png) or ![alt](images/foo.png) -> ![alt](./images/foo.png)
    md_text = re.sub(r'!\[([^\]]*)\]\((?:\.\./)?images/([^)]+)\)', r'![\1](./images/\2)', md_text)
    md_text = re.sub(r'src=(["\'])(?:\.\./)?images/([^"\']+)\1', r'src=\1./images/\2\1', md_text)
    # 2. Sanitize minor KaTeX syntax quirks in source lectures without touching source files
    md_text = md_text.replace(
        r'\begin{array}{cccc|c} 1 & 0 & 3 & 1 & 2 \\ 1 & -3 & 0 & 1 & -1 \\ 2 & 1 & 7 & 2 & 5 \\ 4 & 2 & 14 & 0 & 6 \end{cases}\right)',
        r'\begin{array}{cccc|c} 1 & 0 & 3 & 1 & 2 \\ 1 & -3 & 0 & 1 & -1 \\ 2 & 1 & 7 & 2 & 5 \\ 4 & 2 & 14 & 0 & 6 \end{array}\right)',
    )
    md_text = re.sub(r'(\\begin\{array\}\{[^}]*)\\\|([^}]*\})', r'\1|\2', md_text)
    # 3. Rewrite internal textbook .md links -> SPA hash route #/chapter/<sid>
    def repl_link(m):
        label, target = m.group(1), m.group(2)
        base = os.path.basename(target.split('#')[0])
        if base in FILE_TO_SEC:
            return f'[{label}](#/chapter/{FILE_TO_SEC[base]})'
        if base == 'README.md':
            return f'[{label}](#/)'
        return m.group(0)
    md_text = re.sub(r'(?<!!)\[([^\]]+)\]\(([^)]+\.md(?:#[^)]*)?)\)', repl_link, md_text)
    return md_text

def extract_toc(md_text):
    toc = []
    # Strip math & code blocks to avoid # inside code
    in_code = False
    for line in md_text.splitlines():
        s = line.strip()
        if s.startswith('```'):
            in_code = not in_code
            continue
        if in_code:
            continue
        m = re.match(r'^(#{2,3})\s+(.+)$', s)
        if m:
            lvl = len(m.group(1))
            raw = m.group(2).strip()
            # Clean plain display text
            plain = re.sub(r'`([^`]+)`', r'\1', raw)
            plain = re.sub(r'\*\*([^*]+)\*\*', r'\1', plain)
            toc.append({'level': lvl, 'raw': raw, 'text': plain})
    return toc

def main():
    os.makedirs(PUB_DATA, exist_ok=True)
    os.makedirs(PUB_CHAPS, exist_ok=True)
    os.makedirs(PUB_IMAGES, exist_ok=True)

    # 1. Copy all images cleanly
    src_img_dir = os.path.join(TEXTBOOK_ROOT, 'images')
    copied_imgs = set()
    for fname in os.listdir(src_img_dir):
        src = os.path.join(src_img_dir, fname)
        if os.path.isfile(src):
            shutil.copy2(src, os.path.join(PUB_IMAGES, fname))
            copied_imgs.add(fname)
    print(f'Copied {len(copied_imgs)} images to {PUB_IMAGES}')

    # 2. Load reclassified exercises
    exercises = json.load(open(EX_JSON, encoding='utf-8'))
    by_target = defaultdict(list)
    unlocks_by_prereq = defaultdict(list)
    for ex in exercises:
        tgt = ex['target_section']
        by_target[tgt].append(ex)
        for pr in ex['prereq_sections']:
            if pr != tgt:
                unlocks_by_prereq[pr].append({
                    'id': ex['id'],
                    'target_section': tgt,
                    'main_l_name': ex['main_l_name'],
                    'pdf_chapter': ex['pdf_chapter'],
                    'prereq_sections': ex['prereq_sections'],
                })

    # Verify every image ref inside all 32 chapters exists in copied_imgs
    missing_imgs = []

    curriculum = []
    for idx, (sid, grp, title, rel_path) in enumerate(CHAPTER_MANIFEST):
        full_p = rel_path if os.path.isabs(rel_path) else os.path.join(TEXTBOOK_ROOT, rel_path)
        raw_md = open(full_p, encoding='utf-8').read()
        md = rewrite_markdown_links(raw_md)
        for img_m in re.finditer(r'!\[[^\]]*\]\(\./images/([^)]+)\)', md):
            if img_m.group(1) not in copied_imgs:
                missing_imgs.append((sid, img_m.group(1)))

        toc = extract_toc(md)
        sec_exs = by_target.get(sid, [])
        # Order section exercises: direct section exercises first (sorted by PDF id), then cross-chapter synthesis!
        sec_exs_sorted = sorted(sec_exs, key=lambda x: (1 if x['is_synthesis'] else 0, tuple(int(k) for k in x['id'].split('.'))))
        direct_cnt = sum(1 for e in sec_exs_sorted if not e['is_synthesis'])
        synth_cnt = sum(1 for e in sec_exs_sorted if e['is_synthesis'])
        future_unlocks = unlocks_by_prereq.get(sid, [])

        # Extract brief intro summary (first blockquote or first non-heading paragraph)
        word_count = len(re.sub(r'\s+', '', md))
        read_mins = max(8, min(60, round(word_count / 380)))

        prev_id = CHAPTER_MANIFEST[idx - 1][0] if idx > 0 else None
        next_id = CHAPTER_MANIFEST[idx + 1][0] if idx + 1 < len(CHAPTER_MANIFEST) else None

        chap_bundle = {
            'id': sid,
            'group': grp,
            'title': title,
            'prevId': prev_id,
            'nextId': next_id,
            'readMinutes': read_mins,
            'toc': toc,
            'markdown': md,
            'exercises': sec_exs_sorted,
            'futureUnlocks': future_unlocks,
            'isSupplement': (sid == '3.0.2'),
        }
        with open(os.path.join(PUB_CHAPS, f'{sid}.json'), 'w', encoding='utf-8') as f:
            json.dump(chap_bundle, f, ensure_ascii=False)

        curriculum.append({
            'id': sid,
            'index': idx,
            'group': grp,
            'title': title,
            'readMinutes': read_mins,
            'directCount': direct_cnt,
            'synthesisCount': synth_cnt,
            'totalCount': len(sec_exs_sorted),
            'futureUnlockCount': len(future_unlocks),
            'isSupplement': (sid == '3.0.2'),
            'topicNames': sorted({e['main_l_name'] for e in sec_exs_sorted if e['main_l_name']}),
        })

    if missing_imgs:
        raise RuntimeError(f'Missing referenced images: {missing_imgs}')

    with open(os.path.join(PUB_DATA, 'curriculum.json'), 'w', encoding='utf-8') as f:
        json.dump(curriculum, f, ensure_ascii=False, indent=2)

    with open(os.path.join(PUB_DATA, 'exercises_all.json'), 'w', encoding='utf-8') as f:
        json.dump(exercises, f, ensure_ascii=False)

    print(f'Built {len(curriculum)} chapter bundles, {len(exercises)} total exercises cleanly!')

if __name__ == '__main__':
    main()
