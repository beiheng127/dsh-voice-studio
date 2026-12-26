/**
 * 大肥鱼歌房 · 浏览器端
 * 浮层按钮 + 全屏弹层 / 设置页内嵌：歌房（封面/歌词/试听/开唱）、找歌（B站搜索/下载）、说话（TTS）、音色（RVC 模型）
 */
window.__ModuleLoader__.load({
  id: '@local/dsh-voice-studio',
  factory: (require) => {
    const React = require('react');
    const h = React.createElement;
    const { useState, useEffect, useRef, useCallback, useMemo } = React;
    const API = '/api/voice-studio';

    const jget = (p) => fetch(API + p, { credentials: 'same-origin' }).then((r) => r.json());
    const jpost = (p, body) => {
      const q = Object.entries(body || {})
        .map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v == null ? '' : String(v)))
        .join('&');
      return fetch(API + p + (q ? '?' + q : ''), {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
      }).then((r) => r.json());
    };

    const CSS = `
[data-vs-fab]{position:fixed;right:22px;bottom:22px;z-index:2147483000;display:flex;align-items:center;gap:9px;
  padding:11px 18px 11px 14px;border-radius:999px;border:1px solid rgba(140,205,255,.5);cursor:pointer;
  background:linear-gradient(135deg,#0f2c55 0%,#1b4b8f 45%,#3b86e0 100%);color:#f0f8ff;font-size:13.5px;font-weight:700;
  letter-spacing:.03em;box-shadow:0 10px 30px rgba(8,40,100,.5),0 0 0 1px rgba(255,255,255,.08) inset,0 0 26px rgba(64,150,255,.35);
  backdrop-filter:blur(10px);transition:transform .18s ease,box-shadow .18s ease;
  user-select:none;-webkit-user-select:none;touch-action:none;-webkit-touch-callout:none;}
[data-vs-fab]:hover{transform:translateY(-2px) scale(1.02);box-shadow:0 16px 40px rgba(20,80,170,.58),0 0 34px rgba(80,170,255,.5);}
[data-vs-fab]:active{transform:scale(.98);}
[data-vs-fab][data-drag]{cursor:grabbing;transition:none;transform:scale(1.04);box-shadow:0 18px 44px rgba(20,80,170,.65),0 0 0 2px rgba(150,215,255,.75);}
[data-vs-fab][data-drag]:hover,[data-vs-fab][data-drag]:active{transform:scale(1.04);}
[data-vs-fabdot]{width:8px;height:8px;border-radius:50%;background:#7fe7ff;box-shadow:0 0 10px #7fe7ff;animation:vsPulse 2.2s ease-in-out infinite;}
@keyframes vsPulse{0%,100%{opacity:1}50%{opacity:.35}}
[data-vs-mask]{position:fixed;inset:0;z-index:2147483001;background:rgba(3,8,20,.74);backdrop-filter:blur(8px);
  display:flex;align-items:center;justify-content:center;padding:22px;animation:vsFade .18s ease;}
@keyframes vsFade{from{opacity:0}to{opacity:1}}
[data-vs-modal]{width:min(1120px,95vw);height:min(800px,91vh);display:flex;flex-direction:column;overflow:hidden;
  border-radius:22px;border:1px solid rgba(120,190,255,.26);
  background:radial-gradient(1100px 480px at 12% -8%,rgba(56,138,255,.30),transparent 62%),
             radial-gradient(760px 420px at 100% 112%,rgba(124,92,255,.24),transparent 60%),
             linear-gradient(180deg,#0b1528 0%,#080f1d 100%);
  color:#e8f1ff;box-shadow:0 34px 90px rgba(0,0,0,.65),0 0 0 1px rgba(255,255,255,.04) inset;
  animation:vsRise .22s cubic-bezier(.2,.9,.3,1);}
@keyframes vsRise{from{opacity:0;transform:translateY(14px) scale(.985)}to{opacity:1;transform:none}}
[data-vs-head]{display:flex;align-items:center;gap:14px;padding:16px 22px 14px;border-bottom:1px solid rgba(255,255,255,.07);
  background:linear-gradient(180deg,rgba(255,255,255,.035),transparent);}
[data-vs-logo]{width:34px;height:34px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:19px;
  background:linear-gradient(135deg,#1d5bb8,#4aa3ff);box-shadow:0 6px 18px rgba(30,110,230,.45);}
[data-vs-title]{font-size:16px;font-weight:800;letter-spacing:.02em;line-height:1.2;}
[data-vs-sub]{font-size:12px;color:#8ea6c6;line-height:1.5;}
[data-vs-tabs]{display:flex;gap:4px;margin-left:10px;padding:3px;border-radius:999px;background:rgba(255,255,255,.055);border:1px solid rgba(255,255,255,.07);}
[data-vs-tab]{padding:6px 15px;border-radius:999px;font-size:12.5px;cursor:pointer;border:1px solid transparent;color:#9fb6d4;
  transition:all .15s ease;user-select:none;white-space:nowrap;}
[data-vs-tab]:hover{color:#dcebff;}
[data-vs-tab][data-on]{color:#fff;background:linear-gradient(135deg,#1d4f95,#3f86e0);border-color:rgba(150,210,255,.42);
  box-shadow:0 4px 14px rgba(25,95,200,.4);}
[data-vs-x]{margin-left:auto;width:32px;height:32px;border-radius:50%;border:1px solid rgba(255,255,255,.14);
  background:rgba(255,255,255,.05);color:#bcd2ee;cursor:pointer;font-size:14px;line-height:1;transition:all .15s ease;}
[data-vs-x]:hover{background:rgba(255,110,130,.22);border-color:rgba(255,140,160,.5);color:#fff;}
[data-vs-body]{flex:1;overflow:auto;padding:18px 22px 22px;scrollbar-width:thin;scrollbar-color:rgba(120,180,255,.28) transparent;}
[data-vs-body]::-webkit-scrollbar{width:8px;height:8px;}
[data-vs-body]::-webkit-scrollbar-thumb{background:rgba(120,180,255,.26);border-radius:8px;}
[data-vs-grid]{display:grid;grid-template-columns:repeat(auto-fill,minmax(184px,1fr));gap:15px;}
[data-vs-card]{border-radius:16px;overflow:hidden;background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.085);
  cursor:pointer;transition:transform .16s ease,border-color .16s ease,box-shadow .16s ease;position:relative;}
[data-vs-card]:hover{transform:translateY(-4px);border-color:rgba(130,195,255,.55);box-shadow:0 16px 34px rgba(20,70,150,.42);}
[data-vs-covwrap]{position:relative;overflow:hidden;}
[data-vs-cov]{width:100%;aspect-ratio:16/10;object-fit:cover;display:block;background:linear-gradient(135deg,#183663,#2c5fa6);transition:transform .35s ease;}
[data-vs-card]:hover [data-vs-cov]{transform:scale(1.045);}
[data-vs-covph]{width:100%;aspect-ratio:16/10;display:flex;align-items:center;justify-content:center;font-size:34px;
  background:linear-gradient(135deg,#17355f,#2e63ad);color:rgba(255,255,255,.72);}
[data-vs-play]{position:absolute;right:9px;bottom:9px;width:30px;height:30px;border-radius:50%;display:flex;align-items:center;
  justify-content:center;background:rgba(8,18,38,.72);border:1px solid rgba(150,205,255,.5);color:#eaf5ff;font-size:12px;
  opacity:0;transform:translateY(4px);transition:all .16s ease;backdrop-filter:blur(6px);}
[data-vs-card]:hover [data-vs-play]{opacity:1;transform:none;}
[data-vs-meta]{padding:10px 12px 12px;}
[data-vs-name]{font-size:13px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;letter-spacing:.01em;}
[data-vs-sm]{font-size:11.5px;color:#8ea6c6;margin-top:4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
[data-vs-row]{display:flex;gap:9px;align-items:center;margin-bottom:14px;flex-wrap:wrap;}
[data-vs-inp]{flex:1;min-width:200px;padding:10px 13px;border-radius:11px;border:1px solid rgba(140,190,255,.22);
  background:rgba(255,255,255,.055);color:#eaf3ff;font-size:13px;outline:none;transition:border-color .15s ease,box-shadow .15s ease;
  font-family:inherit;}
[data-vs-inp]:focus{border-color:rgba(140,200,255,.72);box-shadow:0 0 0 3px rgba(80,150,255,.16);}
[data-vs-inp]::placeholder{color:#6f86a6;}
[data-vs-btn]{padding:9px 17px;border-radius:11px;border:1px solid rgba(140,200,255,.4);cursor:pointer;font-size:12.5px;
  background:linear-gradient(135deg,#1e5294,#3b82d8);color:#fff;font-weight:650;transition:all .15s ease;letter-spacing:.02em;}
[data-vs-btn]:hover:not(:disabled){filter:brightness(1.12);box-shadow:0 6px 18px rgba(30,100,210,.36);}
[data-vs-btn]:disabled{opacity:.5;cursor:default;}
[data-vs-btn2]{padding:8px 14px;border-radius:10px;border:1px solid rgba(255,255,255,.16);cursor:pointer;font-size:12px;
  background:rgba(255,255,255,.06);color:#d5e4f8;transition:all .15s ease;}
[data-vs-btn2]:hover{background:rgba(255,255,255,.11);border-color:rgba(255,255,255,.28);}
[data-vs-btnpink]{padding:9px 17px;border-radius:11px;border:1px solid rgba(255,150,190,.45);cursor:pointer;font-size:12.5px;
  background:linear-gradient(135deg,#a03a6a,#e0609a);color:#fff;font-weight:650;transition:all .15s ease;}
[data-vs-btnpink]:hover:not(:disabled){filter:brightness(1.1);box-shadow:0 6px 18px rgba(220,70,140,.36);}
[data-vs-btnpink]:disabled{opacity:.5;cursor:default;}
[data-vs-list]{display:flex;flex-direction:column;gap:9px;}
[data-vs-item]{display:flex;gap:13px;align-items:center;padding:9px 11px;border-radius:13px;background:rgba(255,255,255,.045);
  border:1px solid rgba(255,255,255,.07);cursor:pointer;transition:all .15s ease;}
[data-vs-item]:hover{background:rgba(255,255,255,.08);border-color:rgba(130,195,255,.4);transform:translateX(2px);}
[data-vs-item] img{width:104px;height:64px;object-fit:cover;border-radius:9px;flex:none;background:#1a3a66;}
[data-vs-itemmain]{flex:1;min-width:0;}
[data-vs-detail]{display:flex;gap:20px;flex-wrap:wrap;align-items:flex-start;}
[data-vs-bigcov]{width:310px;max-width:100%;border-radius:18px;object-fit:cover;box-shadow:0 18px 44px rgba(0,0,0,.5);aspect-ratio:1/1;background:linear-gradient(135deg,#17355f,#2e63ad);}
[data-vs-dcol]{flex:1;min-width:270px;display:flex;flex-direction:column;gap:11px;}
[data-vs-h2]{font-size:20px;font-weight:800;line-height:1.3;letter-spacing:.01em;}
[data-vs-lyr]{max-height:290px;overflow:auto;white-space:pre-wrap;line-height:1.8;font-size:13px;color:#c9dcf4;
  background:rgba(0,0,0,.24);border-radius:13px;padding:13px 15px;border:1px solid rgba(255,255,255,.06);}
[data-vs-lybox]{position:relative;max-height:300px;overflow:auto;background:rgba(0,0,0,.24);border-radius:13px;
  padding:8px 10px;border:1px solid rgba(255,255,255,.06);scrollbar-width:thin;}
[data-vs-lybox]::-webkit-scrollbar{width:6px;}
[data-vs-lybox]::-webkit-scrollbar-thumb{background:rgba(120,180,255,.26);border-radius:6px;}
[data-vs-lyline]{padding:5px 10px;border-radius:9px;font-size:13.5px;line-height:1.7;color:#89a0bd;opacity:.55;transition:all .18s ease;}
[data-vs-lyline][data-past]{opacity:.38;}
[data-vs-lyline][data-act]{opacity:1;font-size:17px;font-weight:750;color:#fff;background:rgba(70,140,255,.14);
  box-shadow:inset 3px 0 0 #6fc3ff;padding:7px 10px;}
[data-vs-kara]{background:linear-gradient(90deg,#eaf6ff var(--p,0%),#7f9bc0 var(--p,0%));-webkit-background-clip:text;
  background-clip:text;color:transparent;}
[data-vs-prog]{padding:11px 14px;border-radius:13px;background:rgba(255,255,255,.045);border:1px solid rgba(255,255,255,.08);display:flex;flex-direction:column;gap:8px;}
[data-vs-progtop]{display:flex;align-items:center;gap:8px;font-size:12.5px;color:#cfe2fa;}
[data-vs-bar]{height:7px;border-radius:999px;background:rgba(255,255,255,.09);overflow:hidden;}
[data-vs-barfill]{height:100%;border-radius:999px;background:linear-gradient(90deg,#2a7ee8,#78d2ff);transition:width .4s ease;box-shadow:0 0 12px rgba(90,190,255,.5);}
[data-vs-steps]{display:flex;gap:6px;flex-wrap:wrap;}
[data-vs-step]{font-size:11px;padding:3px 9px;border-radius:999px;border:1px solid rgba(255,255,255,.12);color:#7e96b5;background:rgba(255,255,255,.03);}
[data-vs-step][data-cur]{color:#fff;border-color:rgba(130,205,255,.7);background:rgba(60,140,255,.28);}
[data-vs-step][data-done]{color:#a7e8c0;border-color:rgba(90,220,140,.35);background:rgba(60,190,120,.12);}
[data-vs-files]{display:flex;flex-direction:column;gap:6px;}
[data-vs-file]{display:flex;align-items:center;gap:8px;padding:7px 10px;border-radius:11px;background:rgba(255,255,255,.045);
  border:1px solid rgba(255,255,255,.08);font-size:12.5px;cursor:pointer;transition:all .14s ease;}
[data-vs-file]:hover{background:rgba(255,255,255,.09);border-color:rgba(130,195,255,.4);}
[data-vs-file][data-on]{border-color:rgba(130,205,255,.7);background:rgba(60,140,255,.18);}
[data-vs-filename]{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
[data-vs-lymeta]{font-size:11px;color:#7f97b8;}
[data-vs-warn]{font-size:12px;color:#ffd08a;background:rgba(200,140,40,.14);border:1px solid rgba(255,190,90,.35);
  padding:8px 11px;border-radius:10px;}
[data-vs-qrow]{display:flex;gap:7px;align-items:center;flex-wrap:wrap;}
[data-vs-log]{margin-top:13px;max-height:160px;overflow:auto;white-space:pre-wrap;font-size:11px;line-height:1.55;
  background:rgba(0,0,0,.38);border-radius:11px;padding:11px 12px;color:#9fd0a8;border:1px solid rgba(255,255,255,.06);
  font-family:Consolas,'SF Mono',monospace;}
[data-vs-audio]{width:100%;height:38px;margin-top:4px;filter:invert(.92) hue-rotate(180deg);border-radius:10px;}
[data-vs-audiowrap]{background:rgba(255,255,255,.04);border:1px solid rgba(255,255,255,.07);border-radius:12px;padding:6px 9px 8px;}
[data-vs-audiolab]{font-size:11px;color:#8ea6c6;margin-bottom:3px;letter-spacing:.02em;}
[data-vs-audio]{display:none;}
[data-vs-player]{display:flex;align-items:center;gap:9px;margin-top:4px;}
[data-vs-playbtn]{width:36px;height:36px;border-radius:50%;border:0;background:#2f8fff;color:#fff;font-size:14px;cursor:pointer;flex:none;display:flex;align-items:center;justify-content:center;}
[data-vs-playbtn]:disabled{opacity:.4;cursor:default;}
[data-vs-seek]{flex:1;min-width:0;height:22px;accent-color:#63b3ff;cursor:pointer;}
[data-vs-ptime]{font-size:11.5px;color:#9db6d4;font-variant-numeric:tabular-nums;flex:none;}
[data-vs-skip]{border:1px solid rgba(255,255,255,.12);background:rgba(255,255,255,.05);color:#cfe2fa;border-radius:8px;padding:3px 7px;font-size:11px;cursor:pointer;flex:none;}
[data-vs-err]{color:#ff9b9b;font-size:12.5px;background:rgba(200,50,70,.13);border:1px solid rgba(255,110,130,.32);
  padding:8px 11px;border-radius:10px;margin-bottom:10px;}
[data-vs-ok]{color:#9fe6b4;font-size:12.5px;background:rgba(50,170,100,.13);border:1px solid rgba(90,220,140,.3);
  padding:8px 11px;border-radius:10px;margin-bottom:10px;}
[data-vs-chip]{display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border-radius:999px;font-size:12px;
  border:1px solid rgba(255,255,255,.14);background:rgba(255,255,255,.05);color:#c6d9f2;cursor:pointer;transition:all .13s ease;user-select:none;}
[data-vs-chip]:hover{border-color:rgba(140,200,255,.55);color:#fff;}
[data-vs-chip][data-on]{background:linear-gradient(135deg,#2a6fc9,#57a6ff);border-color:rgba(170,220,255,.6);color:#fff;font-weight:650;box-shadow:0 4px 14px rgba(40,120,230,.35);}
[data-vs-tag]{display:inline-block;font-size:10.5px;padding:2px 8px;border-radius:999px;background:rgba(120,190,255,.17);color:#a9d2ff;margin-left:6px;vertical-align:middle;}
[data-vs-tagok]{background:rgba(70,210,140,.18);color:#9ff0c0;}
[data-vs-stat]{display:flex;gap:16px;flex-wrap:wrap;padding:11px 14px;border-radius:13px;background:rgba(255,255,255,.04);
  border:1px solid rgba(255,255,255,.07);margin-bottom:14px;}
[data-vs-statn]{font-size:20px;font-weight:800;line-height:1.1;background:linear-gradient(180deg,#ffffff,#9fd0ff);-webkit-background-clip:text;background-clip:text;color:transparent;}
[data-vs-statl]{font-size:11px;color:#8ea6c6;margin-top:2px;}
[data-vs-spin]{display:inline-block;width:14px;height:14px;border:2px solid rgba(255,255,255,.22);border-top-color:#8ec6ff;
  border-radius:50%;animation:vsSpin .8s linear infinite;vertical-align:-2px;margin-right:6px;}
@keyframes vsSpin{to{transform:rotate(360deg)}}
[data-vs-empty]{text-align:center;padding:40px 16px;color:#8ea6c6;font-size:13px;line-height:1.8;}
[data-vs-empty] b{display:block;font-size:34px;margin-bottom:10px;opacity:.75;}
[data-vs-sec]{font-size:12px;font-weight:700;color:#a9c6ea;letter-spacing:.05em;margin:16px 0 8px;text-transform:uppercase;}
[data-vs-textarea]{width:100%;box-sizing:border-box;padding:12px 14px;border-radius:13px;border:1px solid rgba(140,190,255,.22);
  background:rgba(255,255,255,.055);color:#eaf3ff;font-size:14px;outline:none;resize:vertical;min-height:96px;line-height:1.7;
  font-family:inherit;transition:border-color .15s ease,box-shadow .15s ease;}
[data-vs-textarea]:focus{border-color:rgba(140,200,255,.72);box-shadow:0 0 0 3px rgba(80,150,255,.16);}
[data-vs-quick]{display:flex;gap:7px;flex-wrap:wrap;margin:10px 0 4px;}
[data-vs-model]{display:flex;gap:12px;align-items:center;padding:12px 14px;border-radius:13px;background:rgba(255,255,255,.045);
  border:1px solid rgba(255,255,255,.075);}
[data-vs-micon]{width:38px;height:38px;border-radius:11px;display:flex;align-items:center;justify-content:center;font-size:18px;
  background:linear-gradient(135deg,#1d4d8f,#3b7fd4);flex:none;}
[data-vs-toast]{position:fixed;left:50%;bottom:30px;transform:translateX(-50%);z-index:2147483002;padding:10px 18px;border-radius:12px;
  background:rgba(16,34,62,.96);border:1px solid rgba(140,200,255,.4);color:#eaf6ff;font-size:12.5px;box-shadow:0 12px 34px rgba(0,0,0,.5);
  max-width:80vw;}
`;

    const fmtDur = (d) => {
      if (d == null) return '';
      if (typeof d === 'number') return Math.floor(d / 60) + ':' + String(d % 60).padStart(2, '0');
      return String(d);
    };
    const fmtSize = (n) => {
      if (!n) return '';
      if (n > 1048576) return (n / 1048576).toFixed(1) + ' MB';
      return Math.max(1, Math.round(n / 1024)) + ' KB';
    };
    const SRC_LABEL = (src) => {
      const s = String(src || '');
      if (s.startsWith('netease')) return '网易云音乐（时间轴）';
      if (s.startsWith('lrclib')) return 'LRCLIB（时间轴）';
      return s || '网易云音乐（时间轴）';
    };
    const STAGES = [
      ['prepare', '准备素材'], ['separate', '分离人声 / 伴奏'], ['convert', 'RVC 翻唱转换'],
      ['mix', '混音合成'], ['done', '完成'],
    ];
    const MOODS = [
      ['soft', '撒娇'], ['tsun', '傲娇'], ['hype', '兴奋'],
      ['calm', '温柔'], ['snark', '吐槽'], ['sad', '委屈'],
      ['genki', '元气'], ['lazy', '慵懒'], ['tired', '疲惫'], ['shy', '害羞'],
      ['angry', '生气'], ['whisper', '耳语'], ['sob', '哽咽'], ['flat', '敷衍'],
      ['news', '播音'], ['spooky', '神秘'],
    ];
    const SING_STYLES = [
      ['orig', '原声', '忠实还原原曲'], ['deep', '深情', '起伏更明显，带一点空间感'],
      ['ether', '空灵', '大混响，轻飘飘的'], ['bright', '元气', '升 2 个半音，更亮更高'],
      ['mellow', '伤感', '降 2 个半音，低声版'],
    ];
    const QUICK = ['主人，欢迎回来~', '笨蛋，这个我早就会了', '今天也要好好干活呀', '哼，才不是想你呢', '鲸鲸在呢，说吧', '再点一下我就跑咯'];
    const TABS = [['room', '🎵 歌房'], ['search', '🔍 找歌'], ['say', '🗣 说话'], ['voice', '🎙 音色']];

    // LRC 解析：返回 [{t, text}]，没有时间轴返回 null
    const parseLrc = (txt) => {
      if (!txt || !/\[\d{1,2}:\d{2}/.test(txt)) return null;
      const out = [];
      const tagRe = /\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
      txt.split(/\r?\n/).forEach((raw) => {
        const line = raw.trim();
        if (!line) return;
        const tags = line.match(tagRe);
        if (!tags) return;
        const text = line.replace(tagRe, '').trim();
        if (!text) return;
        if (/^(作词|作曲|编曲|制作人?|混音|母带|吉他|贝斯|鼓|和声|录音|监制|出品|统筹|企划|发行|词|曲|OP|SP|作詞|作曲)[ :：]/.test(text)) return;
        tags.forEach((tg) => {
          const m = tg.match(/\[(\d{1,2}):(\d{1,2})(?:[.:](\d{1,3}))?\]/);
          if (!m) return;
          let frac = 0;
          if (m[3]) frac = m[3].length === 3 ? Number(m[3]) / 1000 : Number(m[3]) / 100;
          out.push({ t: Number(m[1]) * 60 + Number(m[2]) + frac, text });
        });
      });
      if (!out.length) return null;
      out.sort((a, b) => a.t - b.t);
      return out;
    };

    // 歌词：有 LRC 时间轴就逐句高亮，行内按进度做逐字渐变
    function LyricView({ lyrics, time }) {
      const lines = useMemo(() => parseLrc(lyrics), [lyrics]);
      const boxRef = useRef(null);
      const rowRefs = useRef([]);
      let cur = -1;
      if (lines) {
        for (let i = 0; i < lines.length; i++) {
          if (lines[i].t <= time + 0.05) cur = i; else break;
        }
      }
      useEffect(() => {
        const box = boxRef.current;
        const el = cur >= 0 ? rowRefs.current[cur] : null;
        if (box && el) {
          const top = el.offsetTop - box.clientHeight / 2 + el.clientHeight / 2;
          try { box.scrollTo({ top: Math.max(0, top), behavior: 'smooth' }); } catch (e) { box.scrollTop = top; }
        }
      }, [cur]);
      if (!lines) {
        return h('div', { 'data-vs-lyr': '' }, lyrics || '这首歌没有拿到歌词');
      }
      return h('div', { 'data-vs-lybox': '', ref: boxRef },
        lines.map((L, i) => {
          const nextT = i + 1 < lines.length ? lines[i + 1].t : L.t + 8;
          const span = Math.max(0.4, nextT - L.t);
          const p = Math.max(0, Math.min(1, (time - L.t) / span));
          if (i === cur) {
            return h('div', { key: i, 'data-vs-lyline': '', 'data-act': '', ref: (el) => { rowRefs.current[i] = el; } },
              h('span', { 'data-vs-kara': '', style: { '--p': (p * 100).toFixed(1) + '%' } }, L.text));
          }
          return h('div', { key: i, 'data-vs-lyline': '', 'data-past': i < cur ? '' : undefined, ref: (el) => { rowRefs.current[i] = el; } }, L.text);
        }),
      );
    }

    function Studio({ embedded }) {
      const [open, setOpen] = useState(!!embedded);
      const [tab, setTab] = useState(() => {
        try { return localStorage.getItem('vs.tab') || 'room'; } catch (e) { return 'room'; }
      });
      const [songs, setSongs] = useState([]);
      const [songsLoading, setSongsLoading] = useState(false);
      const [q, setQ] = useState('');
      const [results, setResults] = useState([]);
      const [src, setSrc] = useState('ne');
      const [busy, setBusy] = useState('');
      const [err, setErr] = useState('');
      const [ok, setOk] = useState('');
      const [detail, setDetail] = useState(null);
      const [jobId, setJobId] = useState('');
      const [job, setJob] = useState(null);
      const [voices, setVoices] = useState([]);
      const [voice, setVoice] = useState('zh-CN-XiaoyiNeural');
      const [ttsModel, setTtsModel] = useState('');
      const [sovits, setSovits] = useState('');
      const [sovitsList, setSovitsList] = useState([]);
      const [mood, setMood] = useState('soft');
      const [text, setText] = useState('');
      const [ttsAudio, setTtsAudio] = useState('');
      const [models, setModels] = useState([]);
      const [model, setModel] = useState(() => {
        try { return localStorage.getItem('vs.model') || 'dafeiyu'; } catch (e) { return 'dafeiyu'; }
      });
      const [singStyle, setSingStyle] = useState(() => {
        try { return localStorage.getItem('vs.style') || 'orig'; } catch (e) { return 'orig'; }
      });
      const [filter, setFilter] = useState('');
      const [showLog, setShowLog] = useState(false);
      const [track, setTrack] = useState(0);
      const [time, setTime] = useState(0);
      const [playing, setPlaying] = useState(false);
      const [blobSrc, setBlobSrc] = useState('');
      const [dur, setDur] = useState(0);
      const [trackLoading, setTrackLoading] = useState(false);
      const [lyricQ, setLyricQ] = useState('');
      const [lyricBusy, setLyricBusy] = useState(false);
      const toastTimer = useRef(null);
      const audioRef = useRef(null);
      const pendingPlay = useRef(false);
      const blobUrlRef = useRef('');

      // 歌房悬浮按钮：长按 420ms 后拖动，松手记位置（localStorage）；普通点击仍然打开歌房
      const [fabPos, setFabPos] = useState(() => {
        try {
          const raw = localStorage.getItem('vs.fabPos');
          const p = raw ? JSON.parse(raw) : null;
          if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) return p;
        } catch (e) {}
        return null;
      });
      const fabRef = useRef(null);
      const fabDrag = useRef(null);
      const fabSkip = useRef(false);
      const fabOnDown = (e) => {
        if (e.button !== undefined && e.button !== 0) return;
        const el = e.currentTarget;
        const r = el.getBoundingClientRect();
        const st = {
          id: e.pointerId, x0: e.clientX, y0: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top,
          w: r.width, h: r.height, timer: 0, on: false, moved: false, px: null, py: null, el,
        };
        try { el.setPointerCapture(e.pointerId); } catch (err) {}
        st.timer = setTimeout(() => {
          if (fabDrag.current !== st) return;
          st.on = true;
          el.setAttribute('data-drag', '');
          try { navigator.vibrate && navigator.vibrate(12); } catch (err) {}
        }, 420);
        fabDrag.current = st;
      };
      const fabOnMove = (e) => {
        const st = fabDrag.current;
        if (!st || st.id !== e.pointerId) return;
        if (!st.on) {
          if (Math.hypot(e.clientX - st.x0, e.clientY - st.y0) > 8) {
            st.moved = true;
            fabSkip.current = true;
            clearTimeout(st.timer);
            st.timer = 0;
          }
          return;
        }
        if (e.cancelable) e.preventDefault();
        const x = Math.max(6, Math.min(window.innerWidth - st.w - 6, e.clientX - st.ox));
        const y = Math.max(6, Math.min(window.innerHeight - st.h - 6, e.clientY - st.oy));
        st.px = Math.round(x); st.py = Math.round(y);
        st.el.style.left = st.px + 'px'; st.el.style.top = st.py + 'px';
        st.el.style.right = 'auto'; st.el.style.bottom = 'auto';
        fabSkip.current = true;
      };
      const fabOnUp = (e) => {
        const st = fabDrag.current;
        if (!st || st.id !== e.pointerId) return;
        if (st.timer) clearTimeout(st.timer);
        if (st.on) {
          st.el.removeAttribute('data-drag');
          if (st.px != null) {
            const p = { x: st.px, y: st.py };
            setFabPos(p);
            try { localStorage.setItem('vs.fabPos', JSON.stringify(p)); } catch (err) {}
          }
        }
        if (st.on || st.moved) {
          fabSkip.current = true;
          setTimeout(() => { fabSkip.current = false; }, 350);
        }
        fabDrag.current = null;
      };
      const fabOnClick = () => {
        if (fabSkip.current) { fabSkip.current = false; return; }
        setOpen(true);
      };
      useEffect(() => {
        if (!fabPos) return;
        const clampFab = () => {
          const el = fabRef.current;
          if (!el) return;
          const r = el.getBoundingClientRect();
          const nx = Math.max(6, Math.min(window.innerWidth - r.width - 6, fabPos.x));
          const ny = Math.max(6, Math.min(window.innerHeight - r.height - 6, fabPos.y));
          if (nx !== fabPos.x || ny !== fabPos.y) {
            const p = { x: nx, y: ny };
            setFabPos(p);
            try { localStorage.setItem('vs.fabPos', JSON.stringify(p)); } catch (err) {}
          }
        };
        window.addEventListener('resize', clampFab);
        return () => window.removeEventListener('resize', clampFab);
      }, [fabPos]);

      const flash = useCallback((msg, isErr) => {
        if (isErr) setErr(msg); else { setErr(''); setOk(msg); }
        if (toastTimer.current) clearTimeout(toastTimer.current);
        toastTimer.current = setTimeout(() => { setOk(''); setErr(''); }, isErr ? 8000 : 4000);
      }, []);

      const loadSongs = useCallback(async () => {
        setSongsLoading(true);
        try {
          const r = await jget('/songs');
          const arr = r.songs || [];
          setSongs(arr);
          setSongsLoading(false);
          return arr;
        } catch (e) { flash(String(e), true); setSongsLoading(false); return null; }
      }, [flash]);

      useEffect(() => {
        if (!open) return;
        loadSongs();
        jget('/voices').then((r) => { setVoices(r.voices || []); setSovitsList(r.sovits || []); }).catch(() => {});
        jget('/models').then((r) => {
          const arr = r.models || [];
          setModels(arr);
          setModel((cur) => (arr.some((m) => m.id === cur && m.pth) ? cur : (((arr.find((m) => m.pth) || arr[0] || {}).id) || cur)));
        }).catch(() => {});
        jget('/jobs').then((r) => {
          const run = (r.jobs || []).find((j) => j.status === 'running' && j.kind === 'sing');
          if (run) { setJob(run); setJobId(run.id); }
        }).catch(() => {});
        const onKey = (e) => { if (e.key === 'Escape' && !embedded) setOpen(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
      }, [open, loadSongs, embedded]);

      useEffect(() => { try { localStorage.setItem('vs.tab', tab); } catch (e) {} }, [tab]);
      useEffect(() => { try { localStorage.setItem('vs.model', model); } catch (e) {} }, [model]);

      useEffect(() => {
        if (!jobId) return;
        let alive = true;
        const tick = async () => {
          try {
            const r = await jget('/job?id=' + encodeURIComponent(jobId));
            if (!alive) return;
            if (r.job) {
              setJob(r.job);
              if (r.job.status === 'done') {
                setJobId(''); setOk('翻唱完成 ✓ 成品已经出现在下面'); loadSongs();
                setDetail((d) => {
                  if (d && d.kind === 'song') return { ...d, reloading: (d.reloading || 0) + 1 };
                  return d;
                });
              } else if (r.job.status === 'failed') {
                setJobId(''); flash('翻唱失败：' + (r.job.error || '看日志'), true);
              } else setTimeout(tick, 1200);
            } else setTimeout(tick, 2500);
          } catch (e) { if (alive) setTimeout(tick, 2500); }
        };
        tick();
        return () => { alive = false; };
      }, [jobId, loadSongs, flash]);

      // 成品/歌词更新后，把正在看的详情同步成最新
      useEffect(() => {
        if (!detail || detail.kind !== 'song' || !detail.reloading) return;
        let alive = true;
        jget('/songs').then((r) => {
          if (!alive) return;
          const found = (r.songs || []).find((x) => x.id === detail.id);
          if (found) {
            setDetail((d) => (d && d.id === found.id ? { ...found, kind: 'song' } : d));
            setSongs(r.songs || []);
          }
        }).catch(() => {});
        return () => { alive = false; };
      }, [detail && detail.reloading]);

      const openSong = (s) => {
        setDetail({ ...s, kind: 'song' });
        setTrack(0); setTime(0); setPlaying(false); setLyricQ('');
        setDur(0); setBlobSrc('');
        if (blobUrlRef.current) { try { URL.revokeObjectURL(blobUrlRef.current); } catch (e) {} blobUrlRef.current = ''; }
      };

      // 把整首成品一次性抓成 Blob 再播：不靠 Range，进度条想拖到哪就拖到哪
      const loadTrack = async (i) => {
        const s = detail;
        const lst = s ? (s.finals && s.finals.length ? s.finals : []) : [];
        const f = lst[i];
        if (!f || !f.url) return;
        setTrack(i); setTime(0); setDur(0); setPlaying(false);
        setTrackLoading(true);
        try {
          const res = await fetch(f.url);
          if (!res.ok) throw new Error('HTTP ' + res.status);
          const blob = await res.blob();
          const u = URL.createObjectURL(blob);
          if (blobUrlRef.current) { try { URL.revokeObjectURL(blobUrlRef.current); } catch (e) {} }
          blobUrlRef.current = u;
          pendingPlay.current = true;
          setBlobSrc(u);
        } catch (e) {
          flash('成品加载失败：' + (e && e.message ? e.message : String(e)), true);
        }
        setTrackLoading(false);
      };

      const playTrack = (i) => {
        const a = audioRef.current;
        if (i === track && blobSrc) {
          if (a) { if (a.paused) a.play().catch(() => {}); else a.pause(); }
          return;
        }
        loadTrack(i);
      };

      const seekTo = (t) => {
        const a = audioRef.current;
        const v = Math.max(0, Math.min(Number(dur) || 0, Number(t) || 0));
        if (a) { try { a.currentTime = v; } catch (e) {} }
        setTime(v);
      };

      useEffect(() => () => {
        if (blobUrlRef.current) { try { URL.revokeObjectURL(blobUrlRef.current); } catch (e) {} blobUrlRef.current = ''; }
      }, []);

      const refetchLyrics = async (song) => {
        setLyricBusy(true); setErr('');
        try {
          const r = await jpost('/lyrics', { project: song.id, q: lyricQ });
          if (!r.ok) { flash(r.error || '没找到匹配歌词', true); }
          else {
            flash('歌词已更新 ✓ ' + (r.lyricsTitle || '') + (r.lyricsArtist ? ' - ' + r.lyricsArtist : ''));
            const all = await loadSongs();
            const found = (all || []).find((x) => x.id === song.id);
            if (found) setDetail({ ...found, kind: 'song' });
          }
        } catch (e) { flash(String(e), true); }
        setLyricBusy(false);
      };

      const doSearch = async () => {
        if (!q.trim()) return;
        setBusy('search'); setErr(''); setResults([]);
        try {
          if (src === 'ne') {
            const r = await jget('/ne_search?q=' + encodeURIComponent(q));
            setResults(r.songs || []);
            if (r.error) flash(r.error, true);
            else if ((r.songs || []).length === 0) flash('没搜到，换个关键词试试');
          } else {
            const r = await jget('/search?q=' + encodeURIComponent(q));
            setResults(r.videos || []);
            if (r.error) flash(r.error, true);
            else if ((r.videos || []).length === 0) flash('没搜到，换个关键词试试');
          }
        } catch (e) { flash(String(e), true); }
        setBusy('');
      };
      const openVideo = async (v) => {
        setDetail({ ...v, loading: true, kind: 'video' });
        try { const d = await jget('/video?bvid=' + encodeURIComponent(v.bvid)); setDetail({ ...v, ...d, loading: false, kind: 'video' }); }
        catch (e) { setDetail({ ...v, error: String(e), loading: false, kind: 'video' }); }
      };
      const download = async (v) => {
        setBusy('download'); setErr('');
        try {
          const r = await jpost('/download', { bvid: v.bvid });
          if (r.error) flash(r.error, true);
          else { setDetail(null); setTab('room'); setOk('已下载到歌房 ✓'); await loadSongs(); }
        } catch (e) { flash(String(e), true); }
        setBusy('');
      };
      const openNe = async (s) => {
        setDetail({ ...s, loading: true, kind: 'ne' });
        try {
          const d = await jget('/ne_lyric?id=' + encodeURIComponent(s.id));
          setDetail({ ...s, loading: false, kind: 'ne', lyrics: d.lyrics || '' });
        } catch (e) { setDetail({ ...s, loading: false, kind: 'ne', error: String(e), lyrics: '' }); }
      };
      const downloadNe = async (s) => {
        setBusy('download'); setErr('');
        try {
          const r = await jpost('/ne_download', { id: s.id });
          if (r.error) flash(r.error, true);
          else { setDetail(null); setTab('room'); setOk('已下载到歌房 ✓'); await loadSongs(); }
        } catch (e) { flash(String(e), true); }
        setBusy('');
      };
      const startSing = async (song) => {
        setErr('');
        try {
          const r = await jpost('/sing', { project: song.id, model, style: singStyle });
          if (r.error) flash(r.error, true);
          else {
            setJobId(r.job); setJob({ status: 'running', stage: 'prepare', percent: 1, project: song.id, log: [] });
            setShowLog(false);
            if (r.attached) flash('这首歌已经在唱了，已经把进度接回来');
          }
        } catch (e) { flash(String(e), true); }
      };
      const openFinal = async (song, name, play) => {
        try {
          const r = await jpost('/open', { project: song.id, name: name || '', play: !!play });
          if (r.error) flash(r.error, true);
        } catch (e) { flash(String(e), true); }
      };
      const doTts = async () => {
        if (!text.trim()) return;
        setBusy('tts'); setErr('');
        try {
          const r = await jpost('/tts', sovits ? { text, sovits } : { text, voice, mood, rvc: ttsModel });
          if (r.error) flash(r.error, true);
          else {
            setTtsAudio(r.audio + '&t=' + Date.now());
            setOk(sovits
              ? '自训练音色合成好了 ✓ · ' + ((sovitsList.find((v) => v.id === sovits) || {}).name || sovits)
              : (ttsModel ? '换声合成好了 ✓ · 音色：' + ((models.find((m) => m.id === ttsModel) || {}).name || ttsModel) : '合成好了 ✓'));
          }
        } catch (e) { flash(String(e), true); }
        setBusy('');
      };

      if (!open) {
        const fabStyle = fabPos ? { left: fabPos.x + 'px', top: fabPos.y + 'px', right: 'auto', bottom: 'auto' } : undefined;
        return h('button', {
          ref: fabRef, 'data-vs-fab': '', style: fabStyle,
          onClick: fabOnClick, onPointerDown: fabOnDown, onPointerMove: fabOnMove,
          onPointerUp: fabOnUp, onPointerCancel: fabOnUp,
          onContextMenu: (e) => e.preventDefault(),
          title: '大肥鱼歌房（长按可拖动）',
        }, h('span', { 'data-vs-fabdot': '' }), h('span', null, '🐋 歌房'));
      }

      const tag = (txt, ok) => h('span', { 'data-vs-tag': '', 'data-vs-tagok': ok ? '' : undefined }, txt);

      const stagePill = (key, label, curKey, done) => {
        const cur = curKey === key;
        const isDone = done || ['prepare', 'separate', 'convert', 'mix', 'done'].indexOf(key) < ['prepare', 'separate', 'convert', 'mix', 'done'].indexOf(curKey);
        return h('span', { key, 'data-vs-step': '', 'data-cur': cur ? '' : undefined, 'data-done': !cur && isDone ? '' : undefined }, label);
      };

      const jobBox = (s) => {
        if (!job || job.status !== 'running' || (s && job.project && s.id && job.project !== s.id)) return null;
        const pct = Math.max(0, Math.min(100, Number(job.percent) || 0));
        return h('div', null,
          h('div', { 'data-vs-prog': '' },
            h('div', { 'data-vs-progtop': '' },
              h('span', { 'data-vs-spin': '' }),
              h('span', null, '翻唱中 · ' + (STAGES.find((x) => x[0] === job.stage) || ['', '处理中'])[1]),
              h('span', { style: { marginLeft: 'auto', color: '#9fd0ff', fontWeight: 700 } }, pct + '%')),
            h('div', { 'data-vs-bar': '' }, h('div', { 'data-vs-barfill': '', style: { width: pct + '%' } })),
            h('div', { 'data-vs-steps': '' }, STAGES.map(([k, lab]) => stagePill(k, lab, job.stage, false))),
            h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
              h('span', { 'data-vs-sub': '' }, '关了窗口也会继续，回来会自动接上进度'),
              h('button', { 'data-vs-btn2': '', style: { marginLeft: 'auto', padding: '4px 10px' }, onClick: () => setShowLog(!showLog) }, showLog ? '收起日志' : '看日志'),
            ),
          ),
          showLog ? h('div', { 'data-vs-log': '' }, (job.log || []).slice(-80).join('\n') || '翻唱任务运行中…') : null
        );
      };

      const roomBody = () => {
        if (detail && detail.kind !== 'video') {
          const s = detail;
          const canSing = s.hasSource;
          const finals = (s.finals && s.finals.length ? s.finals : (s.audio || []).map((u, i) => ({ name: '成品 ' + (i + 1), url: u, size: 0 })));
          const curFinal = finals[track] || finals[0];
          const singing = job && job.status === 'running' && (!job.project || job.project === s.id);
          return h('div', { 'data-vs-detail': '' },
            s.cover ? h('img', { 'data-vs-bigcov': '', src: s.cover })
              : h('div', { 'data-vs-bigcov': '', style: { display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 46 } }, '🎵'),
            h('div', { 'data-vs-dcol': '' },
              h('div', { 'data-vs-h2': '' }, s.title || s.id),
              h('div', { 'data-vs-sub': '' }, (s.author || '未署名') + (s.bvid ? ' · ' + s.bvid : '') + ' · 成品 ' + finals.length + ' 个' + (canSing ? ' · 可开唱' : ' · 缺干声')),
              finals.length > 0 ? h('div', null,
                h('div', { 'data-vs-sec': '', style: { marginTop: 2 } }, '成品'),
                h('div', { 'data-vs-files': '' },
                  finals.map((f, i) => h('div', { key: i, 'data-vs-file': '', 'data-on': i === track && playing ? '' : undefined, onClick: () => playTrack(i) },
                    h('span', null, i === track && playing ? '⏸' : '▶'),
                    h('span', { 'data-vs-filename': '', title: f.name }, f.name),
                    f.size ? h('span', { 'data-vs-lymeta': '' }, fmtSize(f.size)) : null,
                    h('button', {
                      'data-vs-btn2': '', style: { padding: '3px 9px', fontSize: 11 },
                      onClick: (e) => { e.stopPropagation(); openFinal(s, f.name, true); },
                      title: '用系统默认播放器打开这个成品',
                    }, '外部打开'),
                  )),
                ),
                curFinal && curFinal.url ? h('div', { 'data-vs-audiowrap': '' },
                  h('div', { 'data-vs-audiolab': '' }, (blobSrc && finals[track] ? '正在播放：' + finals[track].name : '点 ▶ 载入整首：' + curFinal.name) + '（进度条可拖到任意位置）'),
                  h('audio', {
                    'data-vs-audio': '', ref: audioRef, src: blobSrc || undefined, preload: 'auto',
                    onTimeUpdate: (e) => setTime(e.currentTarget.currentTime),
                    onLoadedMetadata: (e) => {
                      setDur(Number(e.currentTarget.duration) || 0);
                      if (pendingPlay.current) { pendingPlay.current = false; e.currentTarget.play().catch(() => {}); }
                    },
                    onPlay: () => setPlaying(true), onPause: () => setPlaying(false), onEnded: () => setPlaying(false),
                  }),
                  h('div', { 'data-vs-player': '' },
                    h('button', {
                      'data-vs-playbtn': '', disabled: !blobSrc,
                      onClick: () => { const a = audioRef.current; if (!a) return; if (a.paused) a.play().catch(() => {}); else a.pause(); },
                      title: '播放 / 暂停',
                    }, playing ? '⏸' : '▶'),
                    h('button', { 'data-vs-skip': '', disabled: !blobSrc, onClick: () => seekTo((audioRef.current ? audioRef.current.currentTime : time) - 10) }, '−10s'),
                    h('input', {
                      'data-vs-seek': '', type: 'range', min: 0, max: dur || 0, step: 0.1,
                      value: Math.min(time || 0, dur || 0), disabled: !blobSrc,
                      onChange: (e) => seekTo(e.target.value),
                    }),
                    h('button', { 'data-vs-skip': '', disabled: !blobSrc, onClick: () => seekTo((audioRef.current ? audioRef.current.currentTime : time) + 10) }, '+10s'),
                    h('span', { 'data-vs-ptime': '' }, fmtDur(Math.floor(time || 0)) + ' / ' + fmtDur(Math.floor(dur || 0))),
                  ),
                  trackLoading ? h('div', { 'data-vs-sub': '' }, '加载中…') : null,
                ) : null,
                h('div', { 'data-vs-row': '', style: { marginTop: 2, marginBottom: 6 } },
                  h('button', { 'data-vs-btn': '', disabled: !curFinal || !curFinal.url, onClick: () => { if (curFinal) playTrack(track); } },
                    playing ? '⏸ 暂停' : '▶ 一键播放成品'),
                  h('button', { 'data-vs-btn2': '', onClick: () => openFinal(s, '', false) }, '📂 打开成品文件夹'),
                ),
              ) : h('div', { 'data-vs-sub': '' }, '还没有成品，点「开唱」让它动起来'),
              h('div', { 'data-vs-row': '', style: { marginTop: 2 } },
                h('span', { 'data-vs-sub': '' }, '唱法'),
                SING_STYLES.map(([st, lab, hint]) => h('div', {
                  key: st, 'data-vs-chip': '', 'data-on': singStyle === st ? '' : undefined, title: hint,
                  onClick: () => { setSingStyle(st); try { localStorage.setItem('vs.style', st); } catch (e) {} },
                }, lab)),
              ),
              h('div', { 'data-vs-row': '', style: { marginTop: 2 } },
                models.length ? h('select', {
                  'data-vs-modelpick': '', value: model, title: '翻唱用哪个音色（下次开唱生效）',
                  onChange: (e) => setModel(e.target.value),
                  style: { background: '#0f2036', color: '#d6e9ff', border: '1px solid #2b4a6b', borderRadius: 8, padding: '7px 10px', fontSize: 12, maxWidth: 190 },
                }, models.filter((m) => m.pth).map((m) => h('option', { key: m.id, value: m.id }, (m.name || m.id) + (m.series ? ' · ' + m.series : '')))) : null,
                h('button', { 'data-vs-btn': '', disabled: !!jobId && singing || !canSing, onClick: () => startSing(s), title: canSing ? '' : '这首歌还没有干声素材' },
                  singing ? h('span', null, h('span', { 'data-vs-spin': '' }), '翻唱中…') : (finals.length ? '↻ 再唱一版' : '▶ 开唱')),
                h('button', { 'data-vs-btn2': '', onClick: () => { setDetail(null); setTime(0); loadSongs(); } }, '← 回歌房'),
                finals.length > 0 && !singing ? h('span', { 'data-vs-sub': '' }, '选好音色和唱法再唱一版，不换音色/唱法会复用已转好的片段') : null,
              ),
              jobBox(s),
              s.lyrics && s.lyricsSynced ? h('div', null,
                h('div', { 'data-vs-sec': '' }, '歌词 · 跟唱进度'),
                h(LyricView, { lyrics: s.lyrics, time }),
                h('div', { 'data-vs-lymeta': '', style: { marginTop: 4 } },
                  '来源：' + SRC_LABEL(s.lyricsSource) + (s.lyricsTitle ? ' · 《' + s.lyricsTitle + '》' : '') + (s.lyricsArtist ? ' - ' + s.lyricsArtist : '')),
              ) : null,
              (!s.lyrics || s.lyricsSuspect) ? h('div', { 'data-vs-warn': '' },
                (s.lyrics ? '这份歌词可能对不上（音译/误配），' : '这首歌还没找到歌词，') + '可以点「重新找词」按歌名去网上配一版带时间轴的') : null,
              (!s.lyricsSynced && s.lyrics) ? h('div', null,
                h('div', { 'data-vs-sec': '' }, '歌词 · 无时间轴'),
                h('div', { 'data-vs-lyr': '' }, s.lyrics)) : null,
              h('div', { 'data-vs-qrow': '' },
                h('input', {
                  'data-vs-inp': '', value: lyricQ, placeholder: '歌名不准？填「云与海 阿YueYue」或歌名再找一次…',
                  onChange: (e) => setLyricQ(e.target.value), style: { minWidth: 180, padding: '7px 11px', fontSize: 12 },
                }),
                h('button', { 'data-vs-btn2': '', disabled: lyricBusy, onClick: () => refetchLyrics(s) }, lyricBusy ? '找词中…' : '🎯 重新找词'),
              ),
              h('div', { style: { display: 'flex', gap: 8, alignItems: 'center' } },
                h('span', { 'data-vs-sec': '', style: { margin: 0 } }, '过程日志'),
                h('button', { 'data-vs-btn2': '', style: { padding: '3px 10px', fontSize: 11 }, onClick: () => setShowLog(!showLog) }, showLog ? '收起' : '展开'),
                job && job.status === 'done' ? h('span', { 'data-vs-sub': '' }, '上次翻唱已完成 ✓') : null,
              ),
              showLog && job ? h('div', { 'data-vs-log': '' }, (job.log || []).slice(-120).join('\n') || '翻唱任务运行中…') : null,
            ),
          );
        }
        const filtered = songs.filter((s) => !filter.trim() || ((s.title || s.id) + ' ' + (s.author || '')).toLowerCase().includes(filter.trim().toLowerCase()));
        const canCount = songs.filter((s) => s.hasSource).length;
        return h('div', null,
          h('div', { 'data-vs-stat': '' },
            h('div', null, h('div', { 'data-vs-statn': '' }, String(songs.length)), h('div', { 'data-vs-statl': '' }, '歌房曲目')),
            h('div', null, h('div', { 'data-vs-statn': '' }, String(canCount)), h('div', { 'data-vs-statl': '' }, '可开唱（有干声）')),
            h('div', null, h('div', { 'data-vs-statn': '' }, String(songs.filter((s) => ((s.finals || s.audio || []).length)).length)), h('div', { 'data-vs-statl': '' }, '已有成品')),
          ),
          job && job.status === 'running' ? jobBox(null) : null,
          h('div', { 'data-vs-row': '' },
            h('input', { 'data-vs-inp': '', value: filter, placeholder: '在歌房里筛选歌名 / 歌手…', onChange: (e) => setFilter(e.target.value), style: { flex: '0 1 280px' } }),
            h('button', { 'data-vs-btn2': '', onClick: loadSongs }, songsLoading ? '刷新中…' : '↻ 刷新'),
            h('button', { 'data-vs-btn': '', onClick: () => { setTab('search'); setDetail(null); } }, '＋ 找首新歌'),
          ),
          songs.length === 0 && !songsLoading
            ? h('div', { 'data-vs-empty': '' }, h('b', null, '🎧'), '歌房还空着，去「找歌」搜一首下载进来')
            : h('div', { 'data-vs-grid': '' },
              filtered.map((s) =>
                h('div', { key: s.id, 'data-vs-card': '', onClick: () => openSong(s) },
                  h('div', { 'data-vs-covwrap': '' },
                    s.cover ? h('img', { 'data-vs-cov': '', src: s.cover, loading: 'lazy' }) : h('div', { 'data-vs-covph': '' }, '🎵'),
                    h('div', { 'data-vs-play': '' }, ((s.finals || s.audio || []).length) ? '▶' : '♫')),
                  h('div', { 'data-vs-meta': '' },
                    h('div', { 'data-vs-name': '' }, s.title || s.id),
                    h('div', { 'data-vs-sm': '' }, (s.author || '未署名') + (s.hasSource ? ' · 可开唱' : '') + (((s.finals || s.audio || []).length) ? ' · 成品 ' + (s.finals || s.audio || []).length : '')),
                  ),
                ),
              ),
            ),
        );
      };

      const searchBody = () => {
        if (detail && detail.kind === 'ne') {
          const s = detail;
          return h('div', { 'data-vs-detail': '' },
            s.cover ? h('img', { 'data-vs-bigcov': '', src: s.cover }) : null,
            h('div', { 'data-vs-dcol': '' },
              h('div', { 'data-vs-h2': '' }, s.name),
              h('div', { 'data-vs-sub': '' }, (s.artists || '') + ' · ' + fmtDur(s.duration) + (s.album ? ' · ' + s.album : '')),
              h('div', { 'data-vs-sub': '' }, '网易云音乐 · 下载会带上封面和带时间轴的歌词'),
              s.loading ? h('div', { 'data-vs-sub': '' }, h('span', { 'data-vs-spin': '' }), '正在获取歌词…') : null,
              s.error ? h('div', { 'data-vs-err': '' }, s.error) : null,
              h('div', { 'data-vs-row': '', style: { marginTop: 4 } },
                h('button', { 'data-vs-btn': '', disabled: busy === 'download', onClick: () => downloadNe(s) },
                  busy === 'download' ? h('span', null, h('span', { 'data-vs-spin': '' }), '下载中…') : '⬇ 下载到歌房'),
                h('button', { 'data-vs-btn2': '', onClick: () => setDetail(null) }, '← 回结果'),
              ),
              s.lyrics ? h('div', null,
                h('div', { 'data-vs-sec': '' }, '歌词'),
                h('div', { 'data-vs-lyr': '' }, s.lyrics))
                : (s.loading ? null : h('div', { 'data-vs-sub': '' }, '这首歌没拿到歌词，下载后可以在歌里手动补')),
            ),
          );
        }
        if (detail && detail.kind === 'video') {
          const v = detail;
          return h('div', { 'data-vs-detail': '' },
            v.pic ? h('img', { 'data-vs-bigcov': '', src: v.pic }) : null,
            h('div', { 'data-vs-dcol': '' },
              h('div', { 'data-vs-h2': '' }, v.title),
              h('div', { 'data-vs-sub': '' }, (v.owner || v.author || '') + ' · ' + fmtDur(v.duration) + ' · ' + v.bvid),
              v.loading ? h('div', { 'data-vs-sub': '' }, h('span', { 'data-vs-spin': '' }), '正在获取详情和歌词…') : null,
              v.error ? h('div', { 'data-vs-err': '' }, v.error) : null,
              h('div', { 'data-vs-row': '', style: { marginTop: 4 } },
                h('button', { 'data-vs-btn': '', disabled: busy === 'download', onClick: () => download(v) },
                  busy === 'download' ? h('span', null, h('span', { 'data-vs-spin': '' }), '下载中…') : '⬇ 下载到歌房'),
                h('button', { 'data-vs-btn2': '', onClick: () => setDetail(null) }, '← 回结果'),
              ),
              v.lyrics ? h('div', null,
                h('div', { 'data-vs-sec': '' }, '歌词'),
                h('div', { 'data-vs-lyr': '' }, v.lyrics))
                : (v.loading ? null : h('div', { 'data-vs-sub': '' }, '没拿到字幕歌词（下载后可在歌里手动补）')),
            ),
          );
        }
        return h('div', null,
          h('div', { 'data-vs-row': '' },
            h('div', { 'data-vs-chip': '', 'data-on': src === 'ne' ? '' : undefined, onClick: () => { setSrc('ne'); setResults([]); setDetail(null); } }, '🎵 网易云音乐'),
            h('div', { 'data-vs-chip': '', 'data-on': src === 'bili' ? '' : undefined, onClick: () => { setSrc('bili'); setResults([]); setDetail(null); } }, '📺 B站视频'),
          ),
          h('div', { 'data-vs-row': '' },
            h('input', { 'data-vs-inp': '', value: q, placeholder: src === 'ne' ? '搜歌名 / 歌手（网易云音乐）…' : '搜歌名 / 歌手 / 关键词（B站）…', onChange: (e) => setQ(e.target.value), onKeyDown: (e) => { if (e.key === 'Enter') doSearch(); }, style: { minWidth: 240 } }),
            h('button', { 'data-vs-btn': '', disabled: busy === 'search', onClick: doSearch },
              busy === 'search' ? h('span', null, h('span', { 'data-vs-spin': '' }), '搜索中…') : '🔍 搜歌'),
          ),
          results.length === 0 && !busy
            ? h('div', { 'data-vs-empty': '' }, h('b', null, '🔎'), src === 'ne' ? '输入歌名或歌手，回车搜网易云音乐' : '输入歌名或关键词，回车搜 B 站', h('div', null, src === 'ne' ? '音乐搜索结果更准，下载时自带封面和时间轴歌词' : '点结果看封面和歌词，再一键下载进歌房'))
            : h('div', { 'data-vs-list': '' },
              src === 'ne'
                ? results.map((s) =>
                    h('div', { key: s.id, 'data-vs-item': '', onClick: () => openNe(s) },
                      s.cover ? h('img', { src: s.cover, loading: 'lazy' }) : h('div', { style: { width: 104, height: 64, borderRadius: 9, background: '#1a3a66', flex: 'none' } }),
                      h('div', { 'data-vs-itemmain': '' },
                        h('div', { 'data-vs-name': '' }, s.name),
                        h('div', { 'data-vs-sm': '' }, (s.artists || '') + ' · ' + fmtDur(s.duration) + (s.album ? ' · ' + s.album : '')),
                      ),
                      h('span', { style: { color: '#7fa8d8', fontSize: 18 } }, '›'),
                    ),
                  )
                : results.map((v) =>
                    h('div', { key: v.bvid, 'data-vs-item': '', onClick: () => openVideo(v) },
                      v.pic ? h('img', { src: v.pic, loading: 'lazy' }) : h('div', { style: { width: 104, height: 64, borderRadius: 9, background: '#1a3a66', flex: 'none' } }),
                      h('div', { 'data-vs-itemmain': '' },
                        h('div', { 'data-vs-name': '' }, v.title),
                        h('div', { 'data-vs-sm': '' }, (v.author || '') + ' · ' + fmtDur(v.duration) + ' · ' + (v.play || 0) + ' 播放'),
                      ),
                      h('span', { style: { color: '#7fa8d8', fontSize: 18 } }, '›'),
                    ),
                  ),
            ),
        );
      };

      const sayBody = () => h('div', { 'data-vs-dcol': '' },
        h('textarea', { 'data-vs-textarea': '', rows: 4, value: text, placeholder: '想让我说什么…（短句更像人）',
          onChange: (e) => setText(e.target.value) }),
        h('div', { 'data-vs-quick': '' },
          QUICK.map((qt) => h('span', { key: qt, 'data-vs-chip': '', onClick: () => setText(qt) }, qt)),
        ),
        h('div', { 'data-vs-sec': '' }, '基础声线（edge-tts）'),
        h('div', { 'data-vs-row': '' },
          (voices.length ? voices : [{ id: 'zh-CN-XiaoyiNeural', name: '晓伊 · 大肥鱼默认', desc: '甜 · 语速 +18% 音调 +22Hz' }]).map((v) =>
            h('div', { key: v.id, 'data-vs-chip': '', 'data-on': voice === v.id ? '' : undefined, title: v.desc || '', onClick: () => setVoice(v.id) }, v.name)),
        ),
        h('div', { 'data-vs-sec': '' }, '换声（RVC 音色，可选）'),
        h('div', { 'data-vs-row': '' },
          h('div', { 'data-vs-chip': '', 'data-on': ttsModel === '' ? '' : undefined, onClick: () => setTtsModel('') }, '不换声 · 原声'),
          models.filter((m) => m.pth).map((m) =>
            h('div', { key: m.id, 'data-vs-chip': '', 'data-on': ttsModel === m.id ? '' : undefined, title: m.desc || '', onClick: () => setTtsModel(m.id) }, (m.name || m.id) + (m.series ? ' · ' + m.series : ''))),
        ),
        h('div', { 'data-vs-sub': '', style: { marginTop: 2 } }, '挑了 RVC 音色会先把基础语音过一遍换声再给你听，第一次要等几秒（GPU 换声，模型不在的话会报错）。'),
        sovitsList.length ? h('div', null,
          h('div', { 'data-vs-sec': '' }, '自训练音色（GPT-SoVITS）'),
          h('div', { 'data-vs-row': '' },
            h('div', { 'data-vs-chip': '', 'data-on': sovits === '' ? '' : undefined, onClick: () => setSovits('') }, '不用自训练音色'),
            sovitsList.map((v) =>
              h('div', { key: v.id, 'data-vs-chip': '', 'data-on': sovits === v.id ? '' : undefined, title: v.desc || '', onClick: () => setSovits(v.id) }, v.name + (v.series ? ' · ' + v.series : ''))),
          ),
          h('div', { 'data-vs-sub': '', style: { marginTop: 2 } }, '选了自训练音色：直接拿它说这句（不走情绪 / RVC 选择），第一次要等十几秒。'),
        ) : null,
        h('div', { 'data-vs-sec': '' }, '情绪'),
        h('div', { 'data-vs-row': '' },
          MOODS.map(([m, lab]) => h('div', { key: m, 'data-vs-chip': '', 'data-on': mood === m ? '' : undefined, onClick: () => setMood(m) }, lab)),
        ),
        h('div', { 'data-vs-row': '' },
          h('button', { 'data-vs-btn': '', disabled: busy === 'tts', onClick: doTts },
            busy === 'tts' ? h('span', null, h('span', { 'data-vs-spin': '' }), '合成中…') : '🗣 说一句'),
          h('span', { 'data-vs-sub': '' }, (text.length ? text.length + ' 字 · ' : '') + '用的是 edge-tts，短句更像人'),
        ),
        ttsAudio ? h('div', { 'data-vs-audiowrap': '' },
          h('div', { 'data-vs-audiolab': '' }, '试听'),
          h('audio', { 'data-vs-audio': '', controls: true, autoPlay: true, src: ttsAudio })) : null,
      );

      const voiceBody = () => h('div', null,
        h('div', { 'data-vs-sub': '', style: { marginBottom: 10 } }, 'RVC 音色模型（C:\\Users\\ruia3\\Desktop\\RVC\\models）：点一个选中，开唱 / 再唱一版就用它。'),
        h('div', { 'data-vs-list': '' },
          models.map((m) => h('div', {
            key: m.id, 'data-vs-model': '', 'data-on': model === m.id ? '' : undefined,
            onClick: () => { if (m.pth) setModel(m.id); },
            style: { cursor: m.pth ? 'pointer' : 'default', borderColor: model === m.id ? '#7fc4ff' : undefined, boxShadow: model === m.id ? '0 0 0 1px #7fc4ff inset' : undefined },
          },
            h('div', { 'data-vs-micon': '' }, '🎙'),
            h('div', { 'data-vs-itemmain': '' },
              h('div', { 'data-vs-name': '' }, (m.name || m.id), m.series ? h('span', { style: { color: '#7fa8d8', fontSize: 12, marginLeft: 6 } }, m.series) : null, ' ', m.pth ? tag('可用', true) : tag('缺 .pth'), model === m.id ? tag('当前', true) : null),
              m.desc ? h('div', { 'data-vs-sm': '' }, m.desc) : null,
              h('div', { 'data-vs-sm': '', style: { opacity: 0.75 } }, m.id + '  ·  ' + (m.files || []).join('  ')),
            ),
            m.pth ? h('button', { 'data-vs-btn2': '', style: { padding: '3px 9px', fontSize: 11, marginLeft: 'auto' }, onClick: (e) => { e.stopPropagation(); setModel(m.id); } }, model === m.id ? '已选' : '用这个') : null,
          )),
        ),
        models.length === 0 ? h('div', { 'data-vs-empty': '' }, h('b', null, '🎙'), 'models 目录里还没有模型') : null,
      );

      const body = () => {
        if (tab === 'room') return roomBody();
        if (tab === 'search') return searchBody();
        if (tab === 'say') return sayBody();
        if (tab === 'voice') return voiceBody();
        return null;
      };

      const modal = h('div', { 'data-vs-modal': '', style: embedded ? { width: '100%', height: '80vh', maxHeight: 'none' } : undefined },
        h('div', { 'data-vs-head': '' },
          h('div', { 'data-vs-logo': '' }, '🐋'),
          h('div', null,
            h('div', { 'data-vs-title': '' }, '大肥鱼歌房'),
            h('div', { 'data-vs-sub': '' }, '找歌 · 试听 · 开唱 · 说话'),
          ),
          h('div', { 'data-vs-tabs': '' },
            TABS.map(([k, lab]) =>
              h('div', { key: k, 'data-vs-tab': '', 'data-on': tab === k ? '' : undefined, onClick: () => { setTab(k); setDetail(null); } }, lab),
            ),
          ),
          embedded ? null : h('button', { 'data-vs-x': '', onClick: () => setOpen(false), title: '关闭 (Esc)' }, '✕'),
        ),
        h('div', { 'data-vs-body': '' },
          err ? h('div', { 'data-vs-err': '' }, '⚠ ' + err) : null,
          ok && !err ? h('div', { 'data-vs-ok': '' }, ok) : null,
          body(),
          job && !(detail && detail.kind !== 'video' && tab === 'room' && job.project === detail.id)
            ? h('div', { 'data-vs-log': '' }, (job.log || []).slice(-60).join('\n') || '翻唱任务运行中…') : null,
        ),
      );
      if (embedded) return modal;
      return h('div', { 'data-vs-mask': '', onClick: (e) => { if (e.target === e.currentTarget) setOpen(false); } }, modal);
    }

    return {
      inject: ['slots'],
      apply(ctx) {
        const style = document.createElement('style');
        style.textContent = CSS;
        document.head.appendChild(style);
        ctx.effect(() => () => style.remove(), 'voice-studio: style');
        const slots = (typeof ctx.get === 'function' ? ctx.get('slots') : undefined) || ctx.slots;
        if (!slots) return;
        slots.inject('settings.section', () =>
          slots.register({ name: 'settings.section', id: 'voice-studio', order: 36, label: '肥鱼·歌房' }, () => h(Studio, { embedded: true })),
        );
        try {
          slots.inject('shell.overlay', () =>
            slots.register({ name: 'shell.overlay', id: 'voice-studio', order: 80 }, () => h(Studio)),
          );
        } catch (e) { /* 某些版本没有 shell.overlay 槽位，设置页入口还在 */ }
      },
    };
  },
});
