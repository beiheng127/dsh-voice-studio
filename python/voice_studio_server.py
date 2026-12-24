# -*- coding: utf-8 -*-
"""
大肥鱼歌房 · 本地后端 worker
纯 stdlib 启动；依赖 venv311 里的 numpy/librosa/edge_tts 等。
监听 127.0.0.1:8791，只做本机服务。
"""
import json, os, re, sys, time, threading, subprocess, urllib.request, urllib.parse, glob, html, difflib, socket, shutil
import ast
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

WS = r"C:\Users\ruia3\Documents\deepseek-harness\default-workspace"
FAN = os.path.join(WS, "work", "翻唱")
RVC = r"C:\Users\ruia3\Desktop\RVC"
def _pick_py():
    # 翻唱/TTS 依赖都在 RVC 的 venv311 里；哪怕 worker 被系统 python 拉起，干活也用它
    cand = os.path.join(RVC, "venv311", "Scripts", "python.exe")
    return cand if os.path.isfile(cand) else sys.executable
PY = _pick_py()
OUT = os.path.join(WS, "work", "voice-studio", "out")
os.makedirs(OUT, exist_ok=True)
PORT = int(os.environ.get("VS_PORT", "8791"))

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/120 Safari/537.36"

def _bili_cred():
    for pat in [os.path.expanduser("~/.dsh/plugins/*/bili_credential.json"),
                os.path.expanduser("~/.dsh/**/bili_credential.json")]:
        for f in glob.glob(pat, recursive=True):
            try:
                return json.load(open(f, encoding="utf-8"))
            except Exception:
                pass
    return None

BILI_CRED = _bili_cred()

def bili_headers():
    h = {"User-Agent": UA, "Referer": "https://www.bilibili.com/"}
    if BILI_CRED:
        c = BILI_CRED
        h["Cookie"] = "SESSDATA=%s; bili_jct=%s; buvid3=%s" % (
            c.get("sessdata", ""), c.get("bili_jct", ""), c.get("buvid3", ""))
    return h

def jfetch(url, headers=None, timeout=25):
    req = urllib.request.Request(url, headers=headers or {"User-Agent": UA})
    raw = urllib.request.urlopen(req, timeout=timeout).read()
    return json.loads(raw.decode("utf-8", "ignore"))

def clean_html(s):
    return html.unescape(re.sub(r"<[^>]+>", "", s or ""))

# ---------------- 歌词：网易云 / LRCLIB ----------------
LRC_TIME_RE = re.compile(r"\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]")
_LYRIC_LOCK = threading.Lock()
_LYRIC_FETCHING = set()
_NETEASE_H = {"User-Agent": UA, "Referer": "https://music.163.com/"}
_NE_LOCK = threading.Lock()
_NE_LAST = [0.0]

def _ne_fetch(url, tries=3):
    """网易云限流很凶：全局串行 + 间隔，遇到 405/-462 退避重试。"""
    d = None
    for i in range(tries):
        with _NE_LOCK:
            wait = 0.45 - (time.time() - _NE_LAST[0])
            if wait > 0:
                time.sleep(wait)
            _NE_LAST[0] = time.time()
            try:
                d = jfetch(url, _NETEASE_H, 20)
            except Exception:
                d = None
        if d is not None:
            code = d.get("code")
            msg = str(d.get("msg") or d.get("message") or "")
            if code == 200:
                return d
            if code not in (405, -462) and "频繁" not in msg and "操作频繁" not in msg:
                return d
        time.sleep(1.6 + i)
    return d or {}

def _norm_txt(s):
    return re.sub(r"[^0-9a-z\u4e00-\u9fff]+", "", (s or "").lower())

def _cjk_ratio(s):
    cjk = len(re.findall(r"[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]", s or ""))
    lat = len(re.findall(r"[A-Za-z]", s or ""))
    return cjk / max(1, cjk + lat)

def _latin_title(s):
    cjk = len(re.findall(r"[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]", s or ""))
    lat = len(re.findall(r"[A-Za-z]", s or ""))
    return lat >= 3 and cjk <= max(1, lat * 0.25)

def _lyric_queries(title, project, info):
    qs = []
    def add(x):
        x = re.sub(r"\s+", " ", x or "").strip(" -–—|｜/《》「」“”\"'、,，")
        if x and 1 < len(x) <= 72 and x not in qs:
            qs.append(x)
    for mm in re.findall(r"[《「]([^》」]{1,60})[》」]", title or ""):
        add(mm)
        add(re.split(r"[-—|｜]", mm)[0])
        add(re.split(r"[（(]", mm)[0])
        add(re.split(r"[，,]", mm)[0])
    p = (project or "").strip()
    p = re.sub(r"(Q弹|司凤版|纯享版|完整版|翻唱版|现场版|版)$", "", p)
    p = re.sub(r"[_\-\s]*\d+$", "", p)
    add(p)
    t = re.sub(r"【[^】]*】", " ", title or "")
    t = re.sub(r"[#＃][^\s#＃]+", " ", t)
    t = re.sub(r"《[^》]*》|「[^」]*」", " ", t)
    t = re.sub(r"\s+", " ", t).strip(" -–—|｜/“”\"'")
    if 1 < len(t) <= 40:
        add(t)
        add(re.split(r"[｜|—]", t)[0])
    return [q for q in qs if q][:6]

VER_RE = re.compile(r"(伴奏|纯音乐|instrumental|karaoke|cover|翻唱|dj|remix|live|acoustic|钢琴版|吉他版|0\.8x|加速版|降调|升调)", re.I)

def _artist_names(artists):
    out = []
    for a in (artists or []):
        if isinstance(a, dict):
            a = a.get("name", "")
        for part in re.split(r"\s*(?:/|&|、|,|;|×|feat\.?|ft\.?|\sx\s)\s*", a or "", flags=re.I):
            part = _norm_txt(part)
            if not part or part in out:
                continue
            if len(part) >= 4 or (len(part) >= 2 and re.search(r"[\u4e00-\u9fff]", part)):
                out.append(part)
    return out

def _artist_hit(artists, hint):
    hn = _norm_txt(hint)
    if not hn:
        return False
    return any(a in hn for a in _artist_names(artists))

def _score_candidate(name, artists, q, dur_ms=0, meta_dur=0, hint=""):
    cn = _norm_txt(name); qn = _norm_txt(q)
    if not cn or not qn:
        return 0.0
    score = difflib.SequenceMatcher(None, cn, qn).ratio()
    if cn == qn:
        score = 1.0
    elif qn in cn or cn in qn:
        score = max(score, 0.78 + 0.2 * min(len(cn), len(qn)) / max(len(cn), len(qn)))
    if VER_RE.search(name or "") and not VER_RE.search(q or ""):
        score -= 0.28
    # 歌手对得上视频标题/UP 主（或网易云候选歌手）就加权，防同名不同歌
    if hint and _artist_hit(artists, hint):
        score += 0.14
    try:
        if dur_ms and meta_dur:
            diff = abs(float(dur_ms) / 1000.0 - float(meta_dur))
            if diff <= 3:
                score += 0.08
            elif diff <= 8:
                score += 0.04
            elif diff > 15:
                score -= 0.06
            elif float(meta_dur) > 90 and diff > max(70, 0.5 * float(meta_dur)):
                score -= 0.12
    except Exception:
        pass
    return score

def _valid_lyric(ly, title):
    if not ly or len(ly.strip()) < 30:
        return False
    body = LRC_TIME_RE.sub("", ly)
    if not re.search(r"[A-Za-z\u4e00-\u9fff]", body):
        return False
    if "纯音乐" in body[:300] and len(body) < 300:
        return False
    if _latin_title(title) and _cjk_ratio(body) > 0.30:
        return False
    return True

def _rescale_lrc(ly, factor):
    """候选版本时长和本项目实际音频差得多时，按比例把 LRC 时间戳缩放到本曲时长。"""
    if not ly or not factor or abs(factor - 1.0) < 0.01 or factor < 0.85 or factor > 1.18:
        return ly
    def rep(m):
        mm, ss, frac = m.group(1), m.group(2), m.group(3) or ""
        t = (int(mm) * 60 + int(ss) + (float("0." + frac) if frac else 0.0)) * factor
        mins = int(t // 60)
        secs = t - mins * 60
        if len(frac) == 3:
            return "[%02d:%06.3f]" % (mins, secs)
        return "[%02d:%05.2f]" % (mins, secs)
    try:
        return LRC_TIME_RE.sub(rep, ly)
    except Exception:
        return ly

def _netease_search(q, limit=8):
    # 旧 search/get/web 现在常回 405「操作频繁」；cloudsearch/pc 实测可用
    d = {}
    for u in ("https://music.163.com/api/cloudsearch/pc?s=%s&type=1&limit=%d&offset=0"
              % (urllib.parse.quote(q), limit),
              "https://music.163.com/api/v1/search/get?s=%s&type=1&limit=%d&offset=0"
              % (urllib.parse.quote(q), limit)):
        try:
            d = _ne_fetch(u)
        except Exception:
            d = {}
        if (d.get("result") or {}).get("songs"):
            break
    out = []
    for s in ((d.get("result") or {}).get("songs") or []):
        out.append({"id": s.get("id"), "name": s.get("name") or "",
                    "artists": s.get("ar") or s.get("artists") or [],
                    "duration": s.get("dt") or s.get("duration") or 0,
                    "album": s.get("al") or s.get("album") or {}})
    return out

def _netease_lyric(sid):
    d = _ne_fetch("https://music.163.com/api/song/lyric?id=%s&lv=1&kv=1&tv=-1" % sid)
    return ((d.get("lrc") or {}).get("lyric") or "").strip()

def ne_search(q, limit=12):
    """网易云音乐搜歌（返回封面/歌手/时长/专辑），比 B 站搜视频更像「找歌」。"""
    out = []
    for s in _netease_search(q, limit):
        arts = [a.get("name", "") for a in (s.get("artists") or []) if a.get("name")]
        al = s.get("album") or {}
        out.append({
            "id": s.get("id"),
            "name": s.get("name") or "",
            "artists": " / ".join(arts),
            "duration": int(round(float(s.get("duration") or 0) / 1000.0)),
            "cover": (al.get("picUrl") or "").replace("http://", "https://", 1),
            "album": al.get("name") or "",
            "fee": s.get("fee"),
        })
    return out

def _ne_song_detail(sid):
    try:
        d = _ne_fetch("https://music.163.com/api/song/detail?ids=[%d]" % int(sid))
        songs = d.get("songs") or []
        if songs:
            return songs[0]
    except Exception:
        pass
    return {}

def _ne_stream_bytes(sid):
    return _fetch_bytes("https://music.163.com/song/media/outer/url?id=%d.mp3" % int(sid), _NETEASE_H, 180)

def ne_download(sid):
    """从网易云下载一首歌进歌房：音频 + 封面 + 带时间轴歌词。"""
    sid = int(sid)
    s = _ne_song_detail(sid)
    if not s:
        # 兜底：按 id 再搜一次拿基本信息
        try:
            d = _ne_fetch("https://music.163.com/api/cloudsearch/pc?s=%d&type=1&limit=1&offset=0" % sid)
            s = ((d.get("result") or {}).get("songs") or [{}])[0]
        except Exception:
            s = {}
    name = (s.get("name") or "").strip()
    if not name:
        raise RuntimeError("没有拿到这首歌的信息")
    arts = [a.get("name", "") for a in (s.get("ar") or s.get("artists") or []) if a.get("name")]
    artists = " / ".join(arts)
    al = s.get("al") or s.get("album") or {}
    dur = round(float(s.get("dt") or s.get("duration") or 0) / 1000.0)
    project = safe_name(name + ((" - " + artists) if artists else ""))
    d = os.path.join(FAN, project)
    m = os.path.join(d, "素材")
    os.makedirs(m, exist_ok=True)
    raw = _ne_stream_bytes(sid)
    if len(raw) < 80000:
        raise RuntimeError("音频没下下来（可能是会员/版权受限曲目）")
    open(os.path.join(m, "src_audio.m4s"), "wb").write(raw)
    # 旧的转换产物清掉，避免换歌后还拿旧 wav
    for old in ("src.wav", "src_vocals.wav"):
        p = os.path.join(m, old)
        if os.path.exists(p):
            try:
                os.remove(p)
            except Exception:
                pass
    pic = (al.get("picUrl") or s.get("picUrl") or "").replace("http://", "https://", 1) or s.get("pic") or ""
    if pic:
        try:
            open(os.path.join(d, "cover.jpg"), "wb").write(_fetch_bytes(pic, _NETEASE_H, 40))
        except Exception:
            pass
    ly = ""
    try:
        ly = _netease_lyric(sid)
    except Exception:
        pass
    if ly:
        open(os.path.join(d, "歌词.lrc"), "w", encoding="utf-8").write(ly)
    info = {
        "title": name, "owner": artists, "bvid": "", "duration": dur,
        "pic": pic, "desc": al.get("name") or "", "album": al.get("name") or "",
        "source": "netease", "neteaseId": sid, "downloadedAt": time.time(),
        "lyricsSource": ("netease:%d" % sid) if ly else "",
        "lyricsTitle": name if ly else "", "lyricsArtist": artists if ly else "",
    }
    json.dump(info, open(os.path.join(d, "info.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return {"id": project, "title": name, "artists": artists, "cover": bool(pic),
            "lyrics": bool(ly), "lyricsSource": info["lyricsSource"], "dir": d}

def _dir_audio_duration(d):
    """用 ffprobe 取实际音频时长，给候选歌词做时长校验。"""
    try:
        cands = [os.path.join(d, "素材", "src.wav"), os.path.join(d, "素材", "src_audio.m4s")]
        fd = os.path.join(d, "成品")
        if os.path.isdir(fd):
            cands += [os.path.join(fd, f) for f in sorted(os.listdir(fd))][:2]
        for p in cands:
            if not os.path.exists(p):
                continue
            for probe in (r"C:\Users\ruia3\Desktop\RVC\ffprobe.exe", "ffprobe"):
                try:
                    o = subprocess.run([probe, "-v", "error", "-show_entries", "format=duration",
                                        "-of", "csv=p=0", p], capture_output=True, text=True, timeout=20).stdout
                    v = float((o or "").strip().splitlines()[0])
                    if v > 1:
                        return v
                except Exception:
                    continue
    except Exception:
        pass
    return 0

def find_online_lyrics(title, project, info, manual_query=None):
    """按歌名去网易云（主）/ LRCLIB（兜底）配词，返回带时间轴的原文歌词。"""
    info = info or {}
    meta_dur = 0
    try:
        meta_dur = float(info.get("duration") or 0)
    except Exception:
        meta_dur = 0
    if meta_dur <= 0 and project:
        meta_dur = _dir_audio_duration(os.path.join(FAN, project))
    hint = " ".join([title or "", project or "", info.get("owner") or ""])
    queries = [manual_query.strip()] if manual_query and manual_query.strip() else _lyric_queries(title, project, info)
    ne_artists = []
    for q in queries:
        try:
            songs = _netease_search(q, 8)
        except Exception:
            songs = []
        scored = []
        for s in songs:
            nm = s.get("name") or ""
            arts = [a.get("name", "") for a in (s.get("artists") or [])]
            sc = _score_candidate(nm, arts, q, s.get("duration") or 0, meta_dur, hint)
            scored.append((sc, s))
        scored.sort(key=lambda x: -x[0])
        # 同名多版本时，前几个可能没词（官方版只放纯音乐/无词），继续往下试
        for sc, s in scored[:8]:
            arts = [a.get("name", "") for a in (s.get("artists") or [])]
            if sc >= 0.62 and arts:
                ne_artists += arts
            if sc < 0.62:
                continue
            try:
                ly = _netease_lyric(s.get("id"))
            except Exception:
                continue
            if _valid_lyric(ly, title):
                try:
                    cdur = float(s.get("duration") or 0) / 1000.0
                    if cdur > 30 and meta_dur > 30 and abs(cdur - meta_dur) > 2:
                        ly = _rescale_lrc(ly, meta_dur / cdur)
                except Exception:
                    pass
                return {"lyrics": ly, "source": "netease:%s" % s.get("id"), "site": "网易云",
                        "title": s.get("name") or "",
                        "artist": " / ".join([a.get("name", "") for a in (s.get("artists") or [])]),
                        "score": round(sc, 3)}
    try:
        lhint = (hint + " " + " ".join(ne_artists)).strip()
        for q in queries[:3]:
            arr = jfetch("https://lrclib.net/api/search?q=" + urllib.parse.quote(q), {"User-Agent": UA}, 20)
            scored = []
            for it in (arr or []):
                sc = _score_candidate(it.get("trackName") or "", [it.get("artistName") or ""], q,
                                      (it.get("duration") or 0) * 1000, meta_dur, lhint)
                if it.get("syncedLyrics"):
                    sc += 0.03
                scored.append((sc, it))
            scored.sort(key=lambda x: -x[0])
            for sc, it in scored[:5]:
                if sc < 0.62:
                    continue
                # 必须歌手对得上（标题/UP主/网易云候选歌手），或时长非常接近；
                # 否则同名不同歌的版本（APT→Jovaan、Die With A Smile→nextcry 之类）会被误配
                dur = float(it.get("duration") or 0)
                ahit = _artist_hit([it.get("artistName") or ""], lhint)
                near = bool(meta_dur > 30 and dur and abs(dur - meta_dur) <= 5)
                # 没有歌手佐证时，只放行「长歌名 + 时长几乎一致」的候选
                if not ahit and not (near and len(_norm_txt(q)) >= 6):
                    continue
                ly = (it.get("syncedLyrics") or it.get("plainLyrics") or "").strip()
                if _valid_lyric(ly, title):
                    if meta_dur > 30 and dur > 30 and abs(dur - meta_dur) > 2:
                        ly = _rescale_lrc(ly, meta_dur / dur)
                    return {"lyrics": ly, "source": "lrclib:%s" % (it.get("id") or ""), "site": "LRCLIB",
                            "title": it.get("trackName") or "", "artist": it.get("artistName") or "",
                            "score": round(sc, 3)}
    except Exception:
        pass
    return None

def _lyric_files(d):
    out = []
    for base in (d, os.path.join(d, "素材")):
        if os.path.isdir(base):
            for pat in ("歌词*.txt", "lyrics*.txt", "*.lrc"):
                out += glob.glob(os.path.join(base, pat))
    return out

def _read_lyrics_file(d):
    for base in (d, os.path.join(d, "素材")):
        if not os.path.isdir(base):
            continue
        for pat in ("歌词.lrc", "*.lrc", "歌词*.txt", "lyrics*.txt"):
            for f in sorted(glob.glob(os.path.join(base, pat))):
                try:
                    txt = open(f, encoding="utf-8", errors="ignore").read()
                except Exception:
                    continue
                if txt.strip():
                    return txt, f
    return "", None

def _lyrics_suspect(lyrics, source, title):
    if not lyrics or len(lyrics.strip()) < 20:
        return True
    src = (source or "").lower()
    if src.startswith("netease") or src.startswith("lrclib"):
        return False
    if LRC_TIME_RE.search(lyrics):
        return False
    if _latin_title(title) and _cjk_ratio(lyrics) > 0.30:
        return True
    return True

def refresh_lyrics(name, query=None):
    d = os.path.join(FAN, name)
    if not os.path.isdir(d):
        return {"ok": False, "error": "找不到项目"}
    ip = os.path.join(d, "info.json")
    try:
        info = json.load(open(ip, encoding="utf-8")) or {}
    except Exception:
        info = {}
    title = info.get("title") or name
    with _LYRIC_LOCK:
        _LYRIC_FETCHING.add(name)
        try:
            res = find_online_lyrics(title, name, info, query)
            if not res:
                return {"ok": False, "error": "没找到匹配的歌词，可以填个更准的歌名再试"}
            fp = os.path.join(d, "歌词.lrc")
            open(fp, "w", encoding="utf-8").write(res["lyrics"])
            for f in _lyric_files(d):
                if os.path.abspath(f) != os.path.abspath(fp):
                    try:
                        os.remove(f)
                    except Exception:
                        pass
            info["lyricsSource"] = res["source"]
            info["lyricsTitle"] = res["title"]
            info["lyricsArtist"] = res["artist"]
            info["lyricsScore"] = res["score"]
            info["lyricsUpdated"] = time.time()
            json.dump(info, open(ip, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
            try:
                open(os.path.join(d, ".lyrics_v2_tried"), "w").write("1")
            except Exception:
                pass
            return {"ok": True, "lyrics": res["lyrics"], "lyricsSource": res["source"], "site": res["site"],
                    "lyricsTitle": res["title"], "lyricsArtist": res["artist"], "score": res["score"]}
        finally:
            _LYRIC_FETCHING.discard(name)

def auto_lyrics_fix(name):
    d = os.path.join(FAN, name)
    marker = os.path.join(d, ".lyrics_v2_tried")
    if os.path.exists(marker):
        return
    try:
        open(marker, "w").write("1")
    except Exception:
        return
    try:
        refresh_lyrics(name)
    except Exception:
        pass

def _file_url(p):
    return "/api/voice-studio/file?path=" + urllib.parse.quote(p, safe="")

# ---------------- 歌房：项目扫描 ----------------
def _first(patterns, root):
    for pat in patterns:
        g = sorted(glob.glob(os.path.join(root, pat)))
        if g:
            return g[0]
    return None

def song_entry(d):
    name = os.path.basename(d)
    m = os.path.join(d, "素材")
    info = {}
    ip = os.path.join(d, "info.json")
    if os.path.exists(ip):
        try:
            info = json.load(open(ip, encoding="utf-8")) or {}
        except Exception:
            info = {}
    cover = None
    for base in (d, m):
        if not os.path.isdir(base):
            continue
        for pat in ("cover*.jpg", "cover*.png", "封面*.jpg", "封面*.png", "*.jpg", "*.png", "*.webp"):
            c = _first((pat,), base)
            if c:
                cover = c
                break
        if cover:
            break
    # 歌词
    lyrics, _lyr_file = _read_lyrics_file(d)
    lsrc = str(info.get("lyricsSource") or "")
    suspect = _lyrics_suspect(lyrics, lsrc, info.get("title") or name)
    lsynced = bool(LRC_TIME_RE.search(lyrics or ""))
    # 成品：只认「成品」目录里的音轨（素材里的 vocal_/mix_/src 不算成品）
    finals = []
    fdir = os.path.join(d, "成品")
    if os.path.isdir(fdir):
        # 成品目录里也可能躺着中间产物（试唱/换声/干声/伴奏…），别把它们当成品推给主人试听
        _mid = re.compile(r"(试唱|试听|试音|RVC换声|换声-|干声|伴奏|demo|测试|uitest|[_-]ui\d+|中间产物|片段)", re.I)
        for fn in os.listdir(fdir):
            fp = os.path.join(fdir, fn)
            if _mid.search(fn):
                continue
            if os.path.isfile(fp) and os.path.splitext(fn)[1].lower() in (".mp3", ".wav", ".m4a", ".flac", ".ogg", ".aac"):
                finals.append({"name": fn, "url": _file_url(fp), "size": os.path.getsize(fp),
                               "mtime": os.path.getmtime(fp)})
    finals.sort(key=lambda x: (0 if x["name"].lower().endswith(".mp3") else 1, -x["mtime"]))
    original = ""
    for op in (os.path.join(m, "src.wav"), os.path.join(m, "src_audio.m4s")):
        if os.path.exists(op):
            original = _file_url(op)
            break
    return {
        "id": name,
        "title": info.get("title") or name,
        "author": info.get("owner") or "",
        "bvid": info.get("bvid") or "",
        "cover": ("/api/voice-studio/file?path=" + urllib.parse.quote(cover, safe="")) if cover else "",
        "audio": [f["url"] for f in finals[:4]],
        "finals": finals,
        "original": original,
        "lyrics": lyrics or "",
        "lyricsSource": lsrc,
        "lyricsSuspect": suspect,
        "lyricsSynced": lsynced,
        "lyricsTitle": info.get("lyricsTitle") or "",
        "lyricsArtist": info.get("lyricsArtist") or "",
        "hasSource": bool(glob.glob(os.path.join(m, "src_vocals.wav")) or glob.glob(os.path.join(m, "vocals", "*.wav")) or glob.glob(os.path.join(m, "src*.wav")) or glob.glob(os.path.join(m, "src*.m4s")) or glob.glob(os.path.join(m, "src*.mp3")) or glob.glob(os.path.join(m, "src*.m4a")) or glob.glob(os.path.join(m, "src*.flac"))),
        "updated": os.path.getmtime(d),
    }

_ENRICHING = set()

def enrich_song_meta(name):
    """给没有封面/歌词的老歌按歌名去 B 站补一次（失败也只试一次）。"""
    if name in _ENRICHING:
        return
    _ENRICHING.add(name)
    try:
        d = os.path.join(FAN, name)
        if not os.path.isdir(d):
            return
        m = os.path.join(d, "素材")
        def find_first(patterns):
            for base in (d, m):
                if not os.path.isdir(base):
                    continue
                for pat in patterns:
                    g = sorted(glob.glob(os.path.join(base, pat)))
                    if g:
                        return g[0]
            return None
        has_cover = bool(find_first(("cover*.jpg", "cover*.png", "封面*.jpg", "封面*.png", "*.jpg", "*.png", "*.webp")))
        has_lyr = bool(find_first(("*.lrc", "歌词*.txt", "lyrics*.txt", "*歌词*.lrc")))
        if has_cover and has_lyr:
            return
        if os.path.exists(os.path.join(d, ".meta_tried")):
            return
        try:
            open(os.path.join(d, ".meta_tried"), "w", encoding="utf-8").write("1")
        except Exception:
            pass
        bvid = ""
        ip = os.path.join(d, "info.json")
        info = {}
        if os.path.exists(ip):
            try:
                info = json.load(open(ip, encoding="utf-8")) or {}
                bvid = info.get("bvid") or ""
            except Exception:
                info = {}
        if not bvid:
            vs = bili_search(name, 8)
            if vs:
                bvid = vs[0].get("bvid") or ""
        if not bvid:
            return
        v = bili_video(bvid)
        if not has_cover and v.get("pic"):
            pic = v["pic"]
            if pic.startswith("//"):
                pic = "https:" + pic
            try:
                cb = _fetch_bytes(pic, {"User-Agent": UA, "Referer": "https://www.bilibili.com/"}, 40)
                open(os.path.join(d, "cover.jpg"), "wb").write(cb)
            except Exception:
                pass
        if not has_lyr and v.get("lyrics"):
            try:
                open(os.path.join(d, "歌词.txt"), "w", encoding="utf-8").write(v["lyrics"])
            except Exception:
                pass
        info.setdefault("bvid", bvid)
        info.setdefault("title", v.get("title") or name)
        info.setdefault("owner", v.get("owner") or "")
        info.setdefault("pic", v.get("pic") or "")
        json.dump(info, open(ip, "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    except Exception:
        pass
    finally:
        _ENRICHING.discard(name)

def list_songs():
    if not os.path.isdir(FAN):
        return []
    out = []
    for n in sorted(os.listdir(FAN)):
        d = os.path.join(FAN, n)
        if os.path.isdir(d) and not n.startswith("_"):
            try:
                e = song_entry(d)
                out.append(e)
                if (not e.get("cover") or not e.get("lyrics")) and not os.path.exists(os.path.join(d, ".meta_tried")):
                    threading.Thread(target=enrich_song_meta, args=(n,), daemon=True).start()
                if (not e.get("lyrics") or e.get("lyricsSuspect")) and not os.path.exists(os.path.join(d, ".lyrics_v2_tried")):
                    threading.Thread(target=auto_lyrics_fix, args=(n,), daemon=True).start()
            except Exception as ex:
                out.append({"id": n, "title": n, "error": str(ex), "audio": [], "cover": "", "lyrics": ""})
    out.sort(key=lambda x: -x.get("updated", 0))
    return out

# ---------------- B站搜索 / 详情 / 下载 ----------------
def bili_search(q, num=12):
    u = ("https://api.bilibili.com/x/web-interface/search/type?search_type=video&page=1&page_size=%d&keyword=%s"
         % (num, urllib.parse.quote(q)))
    d = jfetch(u, bili_headers())
    res = []
    for it in ((d.get("data") or {}).get("result") or []):
        res.append({
            "bvid": it.get("bvid"), "title": clean_html(it.get("title")), "author": it.get("author"),
            "duration": it.get("duration"), "play": it.get("play"), "pic": it.get("pic") or "",
        })
    return res

def bili_subtitles(bvid, cid):
    try:
        d = jfetch("https://api.bilibili.com/x/player/v2?bvid=%s&cid=%s" % (bvid, cid), bili_headers())
        subs = ((d.get("data") or {}).get("subtitle") or {}).get("subtitles") or []
    except Exception:
        subs = []
    for pref in ("zh-CN", "ai-zh", "zh-Hans", "zh"):
        for s in subs:
            if s.get("lan") == pref or (s.get("lan_doc") or "").startswith("中文"):
                url = s.get("subtitle_url") or ""
                if url.startswith("//"):
                    url = "https:" + url
                if not url:
                    continue
                try:
                    j = jfetch(url, {"User-Agent": UA})
                    lines = [b.get("content", "") for b in (j.get("body") or [])]
                    lines = [x for x in lines if x.strip()]
                    if lines:
                        return "\n".join(lines), s.get("lan_doc") or pref
                except Exception:
                    continue
    return "", ""

def bili_video(bvid):
    d = jfetch("https://api.bilibili.com/x/web-interface/view?bvid=" + bvid, bili_headers())
    if d.get("code") != 0:
        raise RuntimeError("bilibili: %s" % d.get("message"))
    v = d["data"]
    cid = v.get("cid")
    lyrics, sub_lan = bili_subtitles(bvid, cid)
    return {
        "bvid": bvid, "title": v.get("title", ""), "owner": (v.get("owner") or {}).get("name", ""),
        "duration": v.get("duration", 0), "pic": v.get("pic", ""), "cid": cid,
        "lyrics": lyrics, "lyricsSource": sub_lan or ("bilibili-subtitle" if lyrics else ""),
        "desc": (v.get("desc") or "")[:500],
    }

def safe_name(s):
    s = re.sub(r"[\\/:*?\"<>|\r\n\t]", "_", s).strip()
    return s[:48] or "未命名"

def _fetch_bytes(url, headers, timeout=120):
    req = urllib.request.Request(url, headers=headers)
    return urllib.request.urlopen(req, timeout=timeout).read()

def download_song(bvid, title_override=""):
    v = bili_video(bvid)
    name = safe_name(title_override or v["title"])
    d = os.path.join(FAN, name)
    m = os.path.join(d, "素材")
    os.makedirs(m, exist_ok=True)
    # 音频
    pu = "https://api.bilibili.com/x/player/playurl?bvid=%s&cid=%d&fnval=16&fourk=1" % (bvid, v["cid"])
    j = jfetch(pu, bili_headers())
    dash = (j.get("data") or {}).get("dash") or {}
    auds = dash.get("audio") or []
    if not auds:
        raise RuntimeError("没有拿到音频流")
    auds.sort(key=lambda a: a.get("bandwidth", 0), reverse=True)
    base = auds[0].get("baseUrl") or auds[0].get("base_url")
    raw_audio = os.path.join(m, "src_audio.m4s")
    open(raw_audio, "wb").write(_fetch_bytes(base, {"User-Agent": UA, "Referer": "https://www.bilibili.com/"}))
    # 封面
    cover = ""
    if v.get("pic"):
        pic = v["pic"]
        if pic.startswith("//"):
            pic = "https:" + pic
        try:
            cb = _fetch_bytes(pic, {"User-Agent": UA, "Referer": "https://www.bilibili.com/"}, 40)
            ext = ".png" if pic.lower().endswith(".png") else ".jpg"
            cover = os.path.join(d, "cover" + ext)
            open(cover, "wb").write(cb)
        except Exception:
            cover = ""
    # 歌词：优先公开歌词库（带时间轴原文），实在没有再退回 B 站字幕
    info = {k: v[k] for k in ("bvid", "title", "owner", "duration", "pic", "desc")}
    ly = ""
    lsrc = ""
    try:
        lr = find_online_lyrics(v.get("title", ""), name, info)
        if lr:
            open(os.path.join(d, "歌词.lrc"), "w", encoding="utf-8").write(lr["lyrics"])
            ly = lr["lyrics"]
            lsrc = lr["source"]
            info["lyricsTitle"] = lr["title"]
            info["lyricsArtist"] = lr["artist"]
            info["lyricsScore"] = lr["score"]
    except Exception:
        ly = ""
    if not ly:
        ly = v.get("lyrics") or ""
        lsrc = v.get("lyricsSource") or ""
        if ly:
            open(os.path.join(d, "歌词.txt"), "w", encoding="utf-8").write(ly)
    info["lyricsSource"] = lsrc
    info["downloadedAt"] = time.time()
    json.dump(info, open(os.path.join(d, "info.json"), "w", encoding="utf-8"), ensure_ascii=False, indent=2)
    return {"id": name, "title": v["title"], "cover": bool(cover), "lyrics": bool(ly), "lyricsSource": lsrc, "dir": d}

# ---------------- 翻唱流水线 ----------------
JOBS = {}
JOBS_LOCK = threading.Lock()

def _job_new(kind, title, project=None):
    with JOBS_LOCK:
        jid = "%d-%d" % (int(time.time()), len(JOBS) + 1)
        JOBS[jid] = {"id": jid, "kind": kind, "title": title, "project": project or title,
                     "status": "running", "stage": "prepare" if kind == "sing" else "",
                     "percent": 1 if kind == "sing" else 0, "log": [], "t0": time.time()}
    return jid

def _job_log(jid, line):
    with JOBS_LOCK:
        j = JOBS.get(jid)
        if j:
            j["log"].append(line.rstrip())
            if len(j["log"]) > 400:
                j["log"] = j["log"][-400:]

def _job_stage(jid, stage=None, percent=None):
    with JOBS_LOCK:
        j = JOBS.get(jid)
        if j:
            if stage:
                j["stage"] = stage
            if percent is not None:
                try:
                    j["percent"] = max(0, min(100, int(round(float(percent)))))
                except Exception:
                    pass
            j["t_last"] = time.time()

def _job_done(jid, status, err=None):
    with JOBS_LOCK:
        j = JOBS.get(jid)
        if j:
            j["status"] = status
            j["t_end"] = time.time()
            if err:
                j["error"] = err
            elif status == "done":
                j["stage"] = "done"
                j["percent"] = 100

def _run(cmd, jid, cwd=None, timeout=None, on_line=None, env=None):
    _job_log(jid, "$ " + " ".join(cmd))
    p = subprocess.Popen(cmd, cwd=cwd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                         text=True, encoding="utf-8", errors="ignore", bufsize=1, env=env)
    t0 = time.time()
    for line in p.stdout:
        _job_log(jid, line.rstrip())
        if on_line:
            try:
                on_line(line)
            except Exception:
                pass
    p.wait(timeout=timeout) if timeout else p.wait()
    if p.returncode != 0:
        raise RuntimeError("命令退出码 %d" % p.returncode)

_FFMPEG_CACHE = None

def _ffmpeg_candidates():
    cands = [os.environ.get("FFMPEG_PATH", "")]
    cands += [os.path.join(RVC, "ffmpeg.exe"), os.path.join(RVC, "ffmpeg", "bin", "ffmpeg.exe"),
              os.path.join(RVC, "venv311", "Scripts", "ffmpeg.exe")]
    w = shutil.which("ffmpeg")
    if w:
        cands.append(w)
    return [c for c in cands if c and os.path.isfile(c)]

def _ffmpeg():
    """找 ffmpeg：环境变量 → RVC 自带 → PATH → 本机其它常见位置 → 依赖包里打包的。找不到就报清楚。"""
    global _FFMPEG_CACHE
    if _FFMPEG_CACHE and os.path.isfile(_FFMPEG_CACHE):
        return _FFMPEG_CACHE
    cands = _ffmpeg_candidates()
    for c in cands:
        try:
            r = subprocess.run([c, "-version"], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, timeout=10)
            if r.returncode == 0:
                _FFMPEG_CACHE = c
                return c
        except Exception:
            continue
    # 依赖包里自带的（imageio-ffmpeg 等）
    probes = [PY, os.path.join(RVC, "venv311", "Scripts", "python.exe")]
    for py in probes:
        if not os.path.isfile(py):
            continue
        try:
            r = subprocess.run([py, "-c", "import imageio_ffmpeg,sys;sys.stdout.write(imageio_ffmpeg.get_ffmpeg_exe())"],
                               capture_output=True, timeout=25)
            p = (r.stdout or b"").decode("utf-8", "ignore").strip()
            if r.returncode == 0 and p and os.path.isfile(p):
                _FFMPEG_CACHE = p
                return p
        except Exception:
            pass
    for base in (os.path.join(RVC, "venv311", "Lib", "site-packages"),):
        for pattern in ("imageio_ffmpeg/binaries/ffmpeg*.exe", "moviepy/**/ffmpeg*.exe"):
            for p in glob.glob(os.path.join(base, pattern), recursive=True):
                _FFMPEG_CACHE = p
                return p
    raise RuntimeError("找不到 ffmpeg：请装上 ffmpeg 并加进 PATH，或设 FFMPEG_PATH 指向 ffmpeg.exe")

def _find_running(kind, project):
    with JOBS_LOCK:
        for j in JOBS.values():
            if j.get("kind") == kind and j.get("project") == project and j.get("status") == "running":
                return j["id"]
    return None

def _voice_env(model=None):
    """RVC 音色模型目录 -> 子进程环境变量。目录没有 .pth 时返回 None。"""
    mid = os.path.basename((model or "").strip()) or "dafeiyu"
    md = os.path.join(RVC, "models", mid)
    if not os.path.isdir(md):
        return None
    pths = sorted(glob.glob(os.path.join(md, "*.pth")))
    if not pths:
        return None
    idxs = sorted(glob.glob(os.path.join(md, "*.index")))
    env = dict(os.environ)
    env["RVC_VOICE"] = mid
    env["RVC_VOICE_PTH"] = pths[0]
    env["RVC_VOICE_INDEX"] = idxs[0] if idxs else ""
    return env


def sing_job(project, tag=None, model=None, style="orig"):
    cur = _find_running("sing", project)
    if cur:
        return cur, True
    env = _voice_env(model)
    if env is None:
        raise RuntimeError("找不到这个音色模型: " + os.path.basename(model or ""))
    mid = env["RVC_VOICE"]
    st = SING_STYLE.get(str(style or "orig").strip(), SING_STYLE["orig"])
    env["SING_STYLE"] = st["id"]
    env["SING_SHIFT"] = str(st["shift"])
    env["SING_RMS"] = str(st["rms"])
    env["SING_PROTECT"] = str(st["protect"])
    env["SING_REVERB"] = str(st["reverb"])
    env["SING_DECAY"] = str(st["decay"])
    if not tag:
        tag = "v%d" % (int(time.time()) % 100000)
    jid = _job_new("sing", project, project)
    with JOBS_LOCK:
        if jid in JOBS:
            JOBS[jid]["voice"] = mid
            JOBS[jid]["style"] = st["id"]
    d = os.path.join(FAN, project)
    def work():
        try:
            _job_stage(jid, "prepare", 3)
            m = os.path.join(d, "素材")
            if not os.path.isdir(m):
                raise RuntimeError("找不到项目素材目录")
            # 1) 准备人声/伴奏
            src = os.path.join(m, "src_audio.m4s")
            wav = os.path.join(m, "src.wav")
            if os.path.exists(src) and not os.path.exists(wav):
                _run([_ffmpeg(), "-y", "-i", src, "-ac", "2", "-ar", "44100", wav], jid)
            need_sep = not (glob.glob(os.path.join(m, "src_vocals.wav")) or glob.glob(os.path.join(m, "vocals", "*.wav")))
            if need_sep and os.path.exists(wav):
                _job_log(jid, "开始人声/伴奏分离（demucs）…")
                _job_stage(jid, "separate", 10)
                try:
                    # demucs 装在 RVC 的 venv311 里（和 torch 同环境），服务端自己的 python 未必有它
                    _dpy = os.path.join(RVC, "venv311", "Scripts", "python.exe")
                    if not os.path.isfile(_dpy):
                        _dpy = PY
                    _run([_dpy, "-m", "demucs", "--two-stems", "vocals", "-n", "htdemucs", "-o", os.path.join(m, "demucs"), wav], jid)
                    vv = glob.glob(os.path.join(m, "demucs", "**", "vocals.wav"), recursive=True)
                    ii = glob.glob(os.path.join(m, "demucs", "**", "no_vocals.wav"), recursive=True)
                    if vv:
                        os.makedirs(os.path.join(m, "vocals"), exist_ok=True)
                        import shutil
                        shutil.copy(vv[0], os.path.join(m, "src_vocals.wav"))
                        open(os.path.join(m, "vocals", "vocals.wav"), "wb").write(open(vv[0], "rb").read())
                    if ii:
                        os.makedirs(os.path.join(m, "instr"), exist_ok=True)
                        open(os.path.join(m, "instr", "instr.wav"), "wb").write(open(ii[0], "rb").read())
                except Exception as e:
                    _job_log(jid, "demucs 失败（继续尝试其他来源）: %s" % e)
            _job_stage(jid, "separate", 44)
            # 2) RVC 翻唱
            _job_stage(jid, "convert", 45)
            prog = {"n": 0, "total": 0}
            def on_line(line):
                s = (line or "").strip()
                if s.startswith("ks "):
                    try:
                        prog["total"] = max(1, len(ast.literal_eval(s[3:].strip())))
                    except Exception:
                        pass
                elif s.startswith("seg "):
                    prog["n"] += 1
                    if prog["total"]:
                        _job_stage(jid, "convert", 45 + 45.0 * min(1.0, prog["n"] / float(prog["total"])))
            _run([PY, "tmp_sing_any.py", project, tag], jid, cwd=RVC, on_line=on_line, env=env)
            # 3) 混音
            _job_stage(jid, "mix", 92)
            _run([PY, "tmp_mix_any.py", project, tag], jid, cwd=RVC, env=env)
            _job_stage(jid, "done", 100)
            _job_log(jid, "完成 ✓")
            _job_done(jid, "done")
        except Exception as e:
            _job_log(jid, "失败: %s" % e)
            _job_done(jid, "failed", str(e))
    threading.Thread(target=work, daemon=True).start()
    return jid, False

# ---------------- TTS（说话） ----------------
VOICES = [
    {"id": "zh-CN-XiaoyiNeural", "name": "晓伊 · 大肥鱼默认", "desc": "甜 · 语速 +18% 音调 +22Hz"},
    {"id": "zh-CN-XiaoxiaoNeural", "name": "晓晓 · 温柔", "desc": "温柔女声"},
    {"id": "zh-CN-XiaoyanNeural", "name": "晓颜", "desc": "清楚利落"},
]
# 情绪/性格预设：rate(%) / pitch(Hz) / volume(%) 是相对基础声线的偏移。
# edge-tts 只开放这三根旋钮（没有真正的情绪模型），所以靠它们叠出差别。
MOODS = [
    {"id": "soft", "name": "撒娇", "rate": 2, "pitch": 25, "volume": 0, "hint": "软一点，尾音上扬"},
    {"id": "tsun", "name": "傲娇", "rate": 8, "pitch": 20, "volume": 4, "hint": "嘴硬心软"},
    {"id": "hype", "name": "兴奋", "rate": 18, "pitch": 30, "volume": 8, "hint": "元气满满"},
    {"id": "calm", "name": "温柔", "rate": -4, "pitch": 10, "volume": -4, "hint": "轻声细语"},
    {"id": "snark", "name": "吐槽", "rate": 14, "pitch": 12, "volume": 2, "hint": "带点坏笑"},
    {"id": "sad", "name": "委屈", "rate": -10, "pitch": 0, "volume": -6, "hint": "鼻子酸酸的"},
    {"id": "genki", "name": "元气", "rate": 12, "pitch": 22, "volume": 6, "hint": "亮堂利落"},
    {"id": "lazy", "name": "慵懒", "rate": -16, "pitch": -6, "volume": -6, "hint": "慢慢悠悠"},
    {"id": "tired", "name": "疲惫", "rate": -18, "pitch": -10, "volume": -8, "hint": "有气无力"},
    {"id": "shy", "name": "害羞", "rate": -2, "pitch": 30, "volume": -12, "hint": "声音发虚"},
    {"id": "angry", "name": "生气", "rate": 10, "pitch": 8, "volume": 10, "hint": "带刺"},
    {"id": "whisper", "name": "耳语", "rate": -10, "pitch": -12, "volume": -36, "hint": "悄悄话"},
    {"id": "sob", "name": "哽咽", "rate": -14, "pitch": -4, "volume": -10, "hint": "带点鼻音"},
    {"id": "flat", "name": "敷衍", "rate": 0, "pitch": -14, "volume": -4, "hint": "平平淡淡"},
    {"id": "news", "name": "播音", "rate": 2, "pitch": 0, "volume": 4, "hint": "字正腔圆"},
    {"id": "spooky", "name": "神秘", "rate": -14, "pitch": -16, "volume": -18, "hint": "压低嗓子"},
]
MOOD = {m["id"]: m for m in MOODS}

# 翻唱唱法：shift=整体变调半音；rms/protect 传给 RVC；reverb/decay 在混音阶段加一点空间感
SING_STYLES = [
    {"id": "orig", "name": "原声", "shift": 0, "rms": 0.10, "protect": 0.33, "reverb": 0.0, "decay": 0.0, "hint": "忠实还原原曲"},
    {"id": "deep", "name": "深情", "shift": 0, "rms": 0.28, "protect": 0.40, "reverb": 0.14, "decay": 0.9, "hint": "起伏更明显，带一点空间感"},
    {"id": "ether", "name": "空灵", "shift": 0, "rms": 0.18, "protect": 0.36, "reverb": 0.32, "decay": 1.8, "hint": "大混响，轻飘飘的"},
    {"id": "bright", "name": "元气", "shift": 2, "rms": 0.18, "protect": 0.33, "reverb": 0.0, "decay": 0.0, "hint": "升 2 个半音，更亮更高"},
    {"id": "mellow", "name": "伤感", "shift": -2, "rms": 0.20, "protect": 0.36, "reverb": 0.18, "decay": 1.1, "hint": "降 2 个半音，低声版"},
]
SING_STYLE = {s["id"]: s for s in SING_STYLES}

def _fmt_pct(v):
    return ("+%d%%" % v) if v >= 0 else ("%d%%" % v)

def _fmt_hz(v):
    return ("+%dHz" % v) if v >= 0 else ("%dHz" % v)

def tts_say(text, voice="zh-CN-XiaoyiNeural", mood="soft", rvc=""):
    text = (text or "").strip()
    if not text:
        raise RuntimeError("文本为空")
    p = MOOD.get(mood, MOOD["soft"])
    rvc = os.path.basename(str(rvc or "").strip())
    if rvc:
        _md = os.path.join(RVC, "models", rvc)
        if not (os.path.isdir(_md) and glob.glob(os.path.join(_md, "*.pth"))):
            raise RuntimeError("找不到这个 RVC 音色：" + rvc)
    fn = os.path.join(OUT, "tts_%d.mp3" % int(time.time() * 1000))
    # edge_tts 装在 RVC 的 venv311 里；worker 自己跑在 uv python 上，没有 edge_tts
    global _TTS_PY
    if not _TTS_PY:
        cands = [os.path.join(RVC, "venv311", "Scripts", "python.exe"), PY]
        for c in cands:
            if not os.path.exists(c):
                continue
            try:
                chk = subprocess.run([c, "-c", "import edge_tts"], capture_output=True, timeout=20)
                if chk.returncode == 0:
                    _TTS_PY = c
                    break
            except Exception:
                pass
        if not _TTS_PY:
            _TTS_PY = PY
    # 注意：用 --rate=xxx 的写法。写成 ["--rate", "-4%"] 时 argparse 会把 -4% 当成选项，报
    # "argument --rate: expected one argument"（温柔 / 委屈 这类负语速情绪就会挂）
    cmd = [_TTS_PY, "-m", "edge_tts", "--voice", voice,
           "--rate=" + _fmt_pct(p["rate"]), "--pitch=" + _fmt_hz(p["pitch"]), "--volume=" + _fmt_pct(p.get("volume", 0)),
           "--text", text, "--write-media", fn]
    # edge-tts 的服务端偶尔会空回（NoAudioReceived），重试一次通常就好
    err = ""
    for _try in range(2):
        if os.path.exists(fn):
            try:
                os.remove(fn)
            except Exception:
                pass
        r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="ignore", timeout=120)
        if r.returncode == 0 and os.path.exists(fn) and os.path.getsize(fn) > 0:
            if not rvc:
                return "/api/voice-studio/file?path=" + urllib.parse.quote(fn, safe="")
            # 选了 RVC 音色：mp3 -> wav -> RVC 换声 -> mp3
            base = fn[:-4]
            win, wout, mout = base + "_in.wav", base + "_rvc.wav", base + "_rvc.mp3"
            try:
                subprocess.run([_ffmpeg(), "-y", "-i", fn, "-ac", "1", "-ar", "44100", win],
                               capture_output=True, timeout=120)
                script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "tts_rvc.py")
                rv = subprocess.run([PY, script, win, wout, rvc], capture_output=True, text=True,
                                    encoding="utf-8", errors="ignore", timeout=600, cwd=RVC)
                if rv.returncode != 0 or not os.path.exists(wout) or os.path.getsize(wout) < 500:
                    raise RuntimeError("RVC 换声失败: " + ((rv.stderr or rv.stdout or "")[-400:]))
                fm = subprocess.run([_ffmpeg(), "-y", "-i", wout, "-b:a", "160k", mout],
                                    capture_output=True, timeout=120)
                if fm.returncode != 0 or not os.path.exists(mout):
                    raise RuntimeError("RVC 换声后的音频转码失败")
                return "/api/voice-studio/file?path=" + urllib.parse.quote(mout, safe="")
            finally:
                for f2 in (win, wout):
                    try:
                        os.remove(f2)
                    except Exception:
                        pass
        err = (r.stderr or "")[-300:]
    raise RuntimeError("edge-tts 失败: " + err)

_TTS_PY = ""

SOVITS = os.path.join(WS, "work", "voice-studio", "sovits")


def _sovits_cfg():
    try:
        with open(os.path.join(SOVITS, "config.json"), "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception:
        return {}


def list_sovits():
    """自训练音色列表：sovits/<id>/voice.json"""
    out = []
    if os.path.isdir(SOVITS):
        for n in sorted(os.listdir(SOVITS)):
            d = os.path.join(SOVITS, n)
            if n.startswith("_") or n.startswith(".") or not os.path.isdir(d):
                continue
            try:
                with open(os.path.join(d, "voice.json"), "r", encoding="utf-8") as f:
                    meta = json.load(f)
            except Exception:
                continue
            out.append({"id": n, "name": meta.get("name") or n,
                        "series": meta.get("series") or "", "desc": meta.get("desc") or ""})
    return out


def sovits_say(text, svid):
    """用 GPT-SoVITS 自训练音色合成一句话，返回可访问的音频 URL。"""
    text = (text or "").strip()
    if not text:
        raise RuntimeError("文本为空")
    vid = os.path.basename(str(svid or "").strip())
    d = os.path.join(SOVITS, vid)
    vp = os.path.join(d, "voice.json")
    if not (vid and os.path.isfile(vp)):
        raise RuntimeError("找不到这个自训练音色：" + vid)
    with open(vp, "r", encoding="utf-8") as f:
        meta = json.load(f)
    cfg = _sovits_cfg()
    root = meta.get("root") or cfg.get("root") or os.environ.get("SOVITS_ROOT", "")
    py = meta.get("python") or cfg.get("python") or "runtime\\python.exe"
    if py and not os.path.isabs(py):
        py = os.path.join(root, py)
    if not root or not os.path.isfile(py):
        raise RuntimeError("GPT-SoVITS 没配好（sovits/config.json 里的 root / python）")

    def _p(x):
        return x if os.path.isabs(x) else os.path.join(root, x)

    gpt, w = _p(meta["gpt"]), _p(meta["sovits"])
    ref = meta.get("ref") or ""
    if ref and not os.path.isabs(ref):
        cand = os.path.join(d, ref)
        ref = cand if os.path.isfile(cand) else os.path.join(root, ref)
    for f0 in (gpt, w, ref):
        if not os.path.isfile(f0):
            raise RuntimeError("音色文件缺失：" + f0)
    out = os.path.join(OUT, "sovits_%d.wav" % int(time.time() * 1000))
    script = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sovits_tts.py")
    cmd = [py, "-s", script, "--root", root, "--gpt", gpt, "--sovits", w, "--ref", ref,
           "--ref-text", meta.get("ref_text", ""), "--text", text, "--out", out,
           "--lang", meta.get("text_lang") or "中文", "--ref-lang", meta.get("ref_lang") or "中文",
           "--speed", str(meta.get("speed") or 1.0)]
    r = subprocess.run(cmd, capture_output=True, text=True, encoding="utf-8", errors="ignore",
                       timeout=600, cwd=root)
    if r.returncode != 0 or not os.path.isfile(out) or os.path.getsize(out) < 500:
        raise RuntimeError("GPT-SoVITS 合成失败: " + ((r.stderr or r.stdout or "")[-500:]))
    return "/api/voice-studio/file?path=" + urllib.parse.quote(out, safe="")


def list_models():
    out = []
    base = os.path.join(RVC, "models")
    if os.path.isdir(base):
        for n in sorted(os.listdir(base)):
            if n.startswith("_") or n.startswith("."):
                continue
            d = os.path.join(base, n)
            if os.path.isdir(d):
                pth = glob.glob(os.path.join(d, "*.pth"))
                if not pth:
                    continue
                idx = sorted(glob.glob(os.path.join(d, "*.index")))
                meta = {}
                try:
                    with open(os.path.join(d, "voice.json"), "r", encoding="utf-8") as f:
                        meta = json.load(f)
                except Exception:
                    meta = {}
                out.append({
                    "id": n,
                    "name": meta.get("name") or n,
                    "series": meta.get("series") or "",
                    "desc": meta.get("desc") or "",
                    "pth": True,
                    "index": bool(idx),
                    "files": [os.path.basename(x) for x in glob.glob(os.path.join(d, "*"))][:8],
                })
    out.sort(key=lambda m: (0 if m["id"] == "dafeiyu" else 1, m["id"]))
    return out

# ---------------- HTTP ----------------
class H(BaseHTTPRequestHandler):
    def log_message(self, *a):
        pass

    def _send(self, code, obj, ctype="application/json; charset=utf-8"):
        body = obj if isinstance(obj, bytes) else json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _json_body(self):
        ln = int(self.headers.get("Content-Length") or 0)
        try:
            return json.loads(self.rfile.read(ln).decode("utf-8")) if ln else {}
        except Exception:
            return {}

    def do_GET(self):
        u = urllib.parse.urlparse(self.path)
        q = urllib.parse.parse_qs(u.query)
        try:
            if u.path == "/health":
                return self._send(200, {"ok": True, "root": WS, "fan": FAN})
            if u.path == "/songs":
                return self._send(200, {"songs": list_songs()})
            if u.path == "/search":
                return self._send(200, {"videos": bili_search(q.get("q", [""])[0])})
            if u.path == "/ne_search":
                return self._send(200, {"songs": ne_search(q.get("q", [""])[0])})
            if u.path == "/ne_lyric":
                sid = q.get("id", [""])[0]
                try:
                    return self._send(200, {"lyrics": _netease_lyric(int(sid))})
                except Exception:
                    return self._send(200, {"lyrics": ""})
            if u.path == "/video":
                return self._send(200, bili_video(q.get("bvid", [""])[0]))
            if u.path == "/models":
                return self._send(200, {"models": list_models()})
            if u.path == "/jobs":
                with JOBS_LOCK:
                    xs = sorted(JOBS.values(), key=lambda j: -j["t0"])[:12]
                    return self._send(200, {"jobs": xs})
            if u.path == "/job":
                with JOBS_LOCK:
                    j = JOBS.get(q.get("id", [""])[0])
                return self._send(200, {"job": j} if j else {"error": "no such job"})
            if u.path == "/file":
                return self._send_file(q.get("path", [""])[0])
            if u.path == "/voices":
                return self._send(200, {
                    "voices": VOICES,
                    "sovits": list_sovits(),
                    "moods": [{"id": m["id"], "name": m.get("name") or m["id"], "hint": m.get("hint", "")} for m in MOODS],
                    "singStyles": [{"id": s["id"], "name": s.get("name") or s["id"], "hint": s.get("hint", "")} for s in SING_STYLES],
                })
            return self._send(404, {"error": "not found"})
        except Exception as e:
            return self._send(500, {"error": str(e)})

    def do_POST(self):
        u = urllib.parse.urlparse(self.path)
        b = self._json_body()
        if not isinstance(b, dict):
            b = {}
        for k, v in urllib.parse.parse_qs(u.query).items():
            if v and v[0] != "":
                b[k] = v[0]
        try:
            if u.path == "/download":
                return self._send(200, download_song(b.get("bvid", ""), b.get("name", "")))
            if u.path == "/ne_download":
                return self._send(200, ne_download(b.get("id", "")))
            if u.path == "/sing":
                tag = re.sub(r"[^0-9A-Za-z_]", "", b.get("tag") or "") or None
                jid, attached = sing_job(b.get("project", ""), tag, b.get("model") or None, b.get("style") or "orig")
                return self._send(200, {"job": jid, "attached": attached})
            if u.path == "/lyrics":
                prj = b.get("project", "")
                q = (b.get("q") or "").strip() or None
                return self._send(200, refresh_lyrics(prj, q))
            if u.path == "/open":
                prj = b.get("project", "")
                d = os.path.join(FAN, prj)
                if not prj or not os.path.isdir(d):
                    return self._send(404, {"error": "找不到项目"})
                fdir = os.path.join(d, "成品")
                nm = os.path.basename(b.get("name") or "")
                target = os.path.join(fdir, nm) if nm else fdir
                if nm and not os.path.isfile(target):
                    return self._send(404, {"error": "找不到这个成品文件"})
                if not nm and not os.path.isdir(fdir):
                    return self._send(404, {"error": "还没有成品，先点翻唱"})
                try:
                    if nm:
                        if b.get("play"):
                            os.startfile(os.path.abspath(target))
                        else:
                            subprocess.Popen(["explorer", "/select," + os.path.abspath(target)])
                    else:
                        os.startfile(os.path.abspath(fdir))
                    return self._send(200, {"ok": True, "path": os.path.abspath(target)})
                except Exception as e:
                    return self._send(500, {"error": str(e)})
            if u.path == "/tts":
                if b.get("sovits"):
                    return self._send(200, {"audio": sovits_say(b.get("text", ""), b.get("sovits"))})
                return self._send(200, {"audio": tts_say(b.get("text", ""), b.get("voice", VOICES[0]["id"]), b.get("mood", "soft"), b.get("rvc", ""))})
            return self._send(404, {"error": "not found"})
        except Exception as e:
            return self._send(500, {"error": str(e)})

    def do_HEAD(self):
        self._head_only = True
        try:
            return self.do_GET()
        finally:
            self._head_only = False

    def _send_file(self, path):
        head = getattr(self, "_head_only", False)
        p = os.path.abspath(path)
        if not (p.startswith(WS + os.sep)):
            return self._send(403, {"error": "forbidden"})
        if not os.path.isfile(p):
            return self._send(404, {"error": "missing"})
        size = os.path.getsize(p)
        ext = os.path.splitext(p)[1].lower()
        ct = {".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp",
              ".mp3": "audio/mpeg", ".wav": "audio/wav", ".m4s": "audio/mp4", ".m4a": "audio/mp4",
              ".flac": "audio/flac", ".ogg": "audio/ogg", ".aac": "audio/aac",
              ".mp4": "video/mp4", ".txt": "text/plain; charset=utf-8", ".lrc": "text/plain; charset=utf-8"}.get(ext, "application/octet-stream")
        rng = self.headers.get("Range")
        if rng and rng.startswith("bytes="):
            try:
                a, b2 = rng[6:].split("-", 1)
                start = int(a) if a else 0
                end = int(b2) if b2 else size - 1
                end = min(end, size - 1)
                with open(p, "rb") as f:
                    f.seek(start)
                    data = f.read(end - start + 1)
                self.send_response(206)
                self.send_header("Content-Type", ct)
                self.send_header("Accept-Ranges", "bytes")
                self.send_header("Content-Range", "bytes %d-%d/%d" % (start, end, size))
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                if not head:
                    self.wfile.write(data)
                return
            except Exception:
                pass
        with open(p, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ct)
        self.send_header("Accept-Ranges", "bytes")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if not head:
            self.wfile.write(data)

class ExclusiveServer(ThreadingHTTPServer):
    daemon_threads = True
    # Windows 上 allow_reuse_address=True 会让多个进程同时绑同一个端口，
    # 结果就是出现“好几个 worker 抢一个 8791”的怪象。这里改成独占绑定。
    allow_reuse_address = False

    def server_bind(self):
        if os.name == "nt":
            try:
                self.socket.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
            except Exception:
                pass
        super().server_bind()

if __name__ == "__main__":
    try:
        srv = ExclusiveServer(("127.0.0.1", PORT), H)
    except OSError as e:
        print("voice-studio worker: port %d already in use (%s)" % (PORT, e), flush=True)
        sys.exit(2)
    print("voice-studio worker on", PORT, flush=True)
    srv.serve_forever()
