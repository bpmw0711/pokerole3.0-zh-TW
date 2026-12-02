// 讀舊試算表角色卡（3.7 版、3.0 版，兩版格子位置相同）的 .xlsx，轉成 pkr-card/1。
// 不用外部程式庫：自己解 zip（瀏覽器內建 DecompressionStream）與 sheet XML（只取存好的值）。
// 用法：PKXLSX.convert(arrayBuffer, GEN) → { card, warnings }；GEN 是 generator-data.js 的資料。
(function (root) {
  'use strict';
  const C = root.PKCARD || (typeof require === 'function' ? require('./card-format.js') : null);
  const X = {};

  // ───────── zip ─────────
  async function inflate(u8) {
    const s = new Blob([u8]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(s).arrayBuffer());
  }
  async function unzip(buf, want) {
    const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
    let eocd = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error('不是 .xlsx 檔（找不到 zip 目錄）');
    const n = dv.getUint16(eocd + 10, true);
    let p = dv.getUint32(eocd + 16, true);
    const out = {}, dec = new TextDecoder();
    for (let k = 0; k < n; k++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error('zip 目錄損壞');
      const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true);
      const nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
      p += 46 + nl + el + cl;
      if (!want(name)) continue;
      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      const data = u8.subarray(start, start + csize);
      out[name] = dec.decode(method === 0 ? data : await inflate(data));
    }
    return out;
  }

  // ───────── xlsx XML（只用正規表示式，瀏覽器與 Node 都能跑）─────────
  const unesc = (s) => s.replace(/&(lt|gt|amp|quot|apos|#\d+|#x[0-9a-fA-F]+);/g, (m, e) =>
    e === 'lt' ? '<' : e === 'gt' ? '>' : e === 'amp' ? '&' : e === 'quot' ? '"' : e === 'apos' ? "'" :
      String.fromCodePoint(e[1] === 'x' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)));
  const texts = (xml) => { let s = ''; xml.replace(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g, (m, t) => { s += t; }); return unesc(s); };
  const attr = (tag, a) => { const m = tag.match(new RegExp('\\s' + a + '="([^"]*)"')); return m ? unesc(m[1]) : null; };

  function sheetCells(xml, shared) {
    const cells = {};
    const re = /<c\s([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let m;
    while ((m = re.exec(xml))) {
      const a = ' ' + m[1], body = m[2] || '';
      const ref = attr(a, 'r'), t = attr(a, 't');
      if (!ref) continue;
      let v;
      if (t === 'inlineStr') v = texts(body);
      else {
        const vm = body.match(/<v>([\s\S]*?)<\/v>/);
        if (!vm) continue;
        const raw = unesc(vm[1]);
        if (t === 's') v = shared[+raw];
        else if (t === 'b') v = raw === '1';
        else if (t === 'str' || t === 'e') v = raw;
        else v = Number(raw);
      }
      cells[ref] = v;
    }
    return cells;
  }

  async function readWorkbook(buf) {
    const files = await unzip(buf, (n) => /^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(n));
    const wb = files['xl/workbook.xml'], rels = files['xl/_rels/workbook.xml.rels'];
    if (!wb || !rels) throw new Error('不是 .xlsx 檔（缺 workbook）');
    const shared = [];
    (files['xl/sharedStrings.xml'] || '').replace(/<si>([\s\S]*?)<\/si>/g, (m, si) => { shared.push(texts(si)); });
    const target = {};
    rels.replace(/<Relationship\s[^>]*>/g, (tag) => { target[attr(tag, 'Id')] = attr(tag, 'Target'); });
    const sheets = {};
    wb.replace(/<sheet\s[^>]*\/?>/g, (tag) => {
      const name = attr(tag, 'name'), rid = attr(tag, 'r:id');
      let t = (target[rid] || '').replace(/^\/?xl\//, '');
      sheets[name] = 'xl/' + t;
    });
    const out = {};
    for (const [name, path] of Object.entries(sheets)) if (files[path]) out[name] = sheetCells(files[path], shared);
    return out;
  }
  X.readWorkbook = readWorkbook;

  // ───────── 轉換 ─────────
  const EMPTY = new Set(['', '－－', '--', '－', '-', '—']);
  const clean = (v) => { if (v == null || typeof v === 'boolean') return ''; const s = String(v).trim(); return EMPTY.has(s) ? '' : s; };
  const n0 = (v) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
  const col = (c) => { let n = 0; for (const ch of c) n = n * 26 + ch.charCodeAt(0) - 64; return n; };
  const letter = (n) => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = (n - 1 - r) / 26; } return s; };
  // 比對用：全形轉半形、去空白標點、統一異體字（舊表與站上用字不同）
  const VARIANT = { 迴: '回', 鎚: '錘', 漂: '飄', 沖: '衝', 爆衝: '暴衝', 型態: '形態', 模式: '形態' };
  const norm = (s) => {
    let x = String(s || '').normalize('NFKC').replace(/[\s・·‧.,，、\-()（）]/g, '').toLowerCase();
    for (const [a, b] of Object.entries(VARIANT)) x = x.split(a).join(b);
    return x;
  };
  const MOVE_ALIAS = { 雜耍: 'Acrobatics' }; // 舊表的譯名
  // 型態比對：英文拆成單字，地區代碼展開
  const REGION = { a: 'alola', g: 'galar', h: 'hisui', p: 'paldea', m: 'mega' };
  const words = (s) => String(s || '').toLowerCase().replace(/alolan/g, 'alola').replace(/galarian/g, 'galar').replace(/hisuian/g, 'hisui')
    .replace(/paldean/g, 'paldea').replace(/♀/g, ' female').replace(/♂/g, ' male').split(/[^a-z0-9]+/).filter((w) => w.length >= 2);
  // 中文型態字：去掉物種名與「的樣子／形態」這類套語，剩下的字拿來比（雌↔女、雄↔男 視為相同）
  const formChars = (z, baseZh) => {
    let s = norm(z).replace(/的樣子|形態|樣子/g, '').replace(/女/g, '雌').replace(/男/g, '雄');
    for (const ch of norm(baseZh)) s = s.replace(ch, '');
    return new Set([...s].filter((c) => /[一-鿿]/.test(c)));
  };
  const baseName = (zh) => String(zh || '').split(/[\n(（ ]/)[0].trim();

  const RANK_ZH = { 啟程: 1, 新手: 2, 標準: 3, 進階: 4, 專家: 5, 王牌: 6, 大師: 7, 冠軍: 8 };
  const rankOf = (s) => { s = clean(s); for (const [k, v] of Object.entries(RANK_ZH)) if (s.includes(k)) return v; return 0; };
  const ageGroupOf = (s) => {
    s = clean(s).toLowerCase();
    if (/kid|兒童|孩童/.test(s)) return 'kid';
    if (/teen|青少年/.test(s)) return 'teen';
    if (/senior|年長|老/.test(s)) return 'senior';
    if (/adult|成年|成人/.test(s)) return 'adult';
    return '';
  };

  function makeLookup(G, ref) {
    const dexByNum = {}, dexByEn = {}, dexByZh = {};
    G.dex.forEach((d) => { (dexByNum[d.num] = dexByNum[d.num] || []).push(d); dexByEn[d.n] = d; if (!dexByZh[d.z]) dexByZh[d.z] = d; });
    const mvByZh = {}, mvByNorm = {};
    for (const [en, m] of Object.entries(G.moves)) { mvByZh[m.z] = en; mvByNorm[norm(m.z)] = en; mvByNorm[norm(en)] = en; }
    const abByZh = {}, abByNorm = {};
    for (const [en, a] of Object.entries(G.abilities)) { abByZh[a.z] = en; abByNorm[norm(a.z)] = en; abByNorm[norm(en)] = en; }
    const natures = new Set(G.natures.map((x) => x.n));
    return {
      // 編號可能是 19、'019-A'、'479-Heat'；同編號有多種型態時，用名稱與英文單字挑
      species(numV, zh) {
        const ns = String(numV == null ? '' : numV).trim();
        const base = parseInt(ns, 10);
        const bz = baseName(zh);
        let cands = dexByNum[base] || [];
        // 舊表偶爾編號寫錯（例如天空形態的謝米寫成 493）：編號對到的物種名稱完全不像，就改用名稱找
        if (bz && cands.length && !cands.some((d) => norm(d.z).includes(norm(bz)))) {
          const byName = G.dex.filter((d) => norm(d.z).includes(norm(bz)));
          if (byName.length) cands = dexByNum[byName[0].num];
        }
        if (cands.length === 1) return cands[0];
        const zn = norm(zh);
        if (cands.length) {
          const hit = cands.find((d) => d.z === zh) || cands.find((d) => norm(d.z) === zn);
          if (hit) return hit;
          const want = new Set(words(ref.species[zh]));
          ns.split('-').slice(1).forEach((code) => { words(code).forEach((c) => want.add(REGION[c] || c)); const c = code.toLowerCase(); want.add(REGION[c] || c); });
          const wantZh = formChars(zh + ns.replace(/^[^-]*/, ''), bz); // 編號尾碼也可能是中文（876-男）
          let best = null, bestScore = -1e9;
          cands.forEach((d, i) => {
            const have = words(d.n);
            let hitN = 0, extra = 0;
            const same = (t, w) => (/^\d+$/.test(t) || /^\d+$/.test(w) ? t === w : t.length >= 3 && (t.includes(w) || w.includes(t)));
            for (const w of have) { if ([...want].some((t) => same(t, w))) hitN++; else extra++; }
            let zhHit = 0; for (const c of formChars(d.z, bz)) if (wantZh.has(c)) zhHit++;
            const score = hitN * 10 + zhHit * 4 - extra - i * 0.01; // 同分時取圖鑑裡排前面的（通常是一般型態）
            if (score > bestScore) { bestScore = score; best = d; }
          });
          return best;
        }
        const en = ref.species[zh];
        if (en && dexByEn[en]) return dexByEn[en];
        return dexByZh[zh] || G.dex.find((d) => norm(d.z) === zn) || null;
      },
      move(zh) {
        if (MOVE_ALIAS[zh]) return MOVE_ALIAS[zh];
        const en = ref.moves[zh];
        if (en && G.moves[en]) return en;
        return mvByZh[zh] || mvByNorm[norm(zh)] || (en && mvByNorm[norm(en)]) || null;
      },
      ability(zh) { return abByZh[zh] || abByNorm[norm(zh)] || null; },
      nature(zh) { return natures.has(zh) ? zh : null; },
    };
  }

  // 參考分頁：物種 W(中文)→X(英文)、招式 AX(中文)→AY(英文)
  function readRef(ref) {
    const out = { species: {}, moves: {} };
    if (!ref) return out;
    for (const [addr, v] of Object.entries(ref)) {
      const m = addr.match(/^([A-Z]+)(\d+)$/);
      if (m[1] === 'W' && typeof v === 'string') { const en = ref['X' + m[2]]; if (typeof en === 'string' && en.trim()) out.species[v.trim()] = en.trim(); }
      if (m[1] === 'AX' && typeof v === 'string') { const en = ref['AY' + m[2]]; if (typeof en === 'string' && en.trim()) out.moves[v.trim()] = en.trim(); }
    }
    return out;
  }

  // 一張寶可夢卡（箱子與攜帶寶可夢分頁共用格子位置），r＝卡片第一列
  function readMon(s, r, L, warn, place) {
    const g = (c, dr) => s[c + (r + dr)];
    const numV = g('F', 2), zh = clean(g('G', 2)), nick = clean(g('F', 4));
    if (!clean(numV) && !zh && !nick) return null;
    const p = C.blankPokemon(place);
    const label = nick || zh || `#${numV}`;
    const d = L.species(numV, zh);
    if (d) { p.species = d.n; p.num = d.num; } else { p.species = zh; p.num = n0(numV) || null; warn(`${label}：認不出物種「${zh || numV}」`); }
    p.name = nick || (d ? d.z : zh);
    p.rank = rankOf(g('G', 0)) || 1;
    ['str', 'dex', 'vit', 'spe', 'ins'].forEach((k, i) => { p.attr[k] = n0(g('L', 1 + i)) || 1; });
    // 試算表社交順序：強壯 帥氣 美麗 可愛 聰明
    ['tough', 'cool', 'beauty', 'cute', 'clever'].forEach((k, i) => { p.social[k] = n0(g('P', 1 + i)) || 1; });
    const SK = { brawl: 8, channel: 9, clash: 10, evasion: 11, alert: 14, athletic: 15, nature: 16, stealth: 17, allure: 20, etiquette: 21, intimidate: 22, perform: 23 };
    for (const [k, dr] of Object.entries(SK)) p.skills[k] = n0(g('L', dr));
    const na = clean(g('F', 6));
    if (na) { p.nature = L.nature(na) || na; if (!L.nature(na)) warn(`${label}：認不出性格「${na}」`); }
    p.item = clean(g('G', 6));
    const ab = clean(g('G', 9));
    if (ab) { const en = L.ability(ab); p.ability = en || '?' + ab; if (!en) warn(`${label}：認不出特性「${ab}」`); }
    const hap = clean(g('P', 21)), loy = clean(g('P', 22)), tp = clean(g('P', 23));
    if (hap) p.happiness = n0(hap);
    if (loy) p.loyalty = n0(loy);
    if (tp) p.tp = n0(tp);
    const moves = [];
    for (const c of ['S', 'AA']) for (let k = 0; k < 5; k++) {
      const m = clean(g(c, 1 + 5 * k));
      if (!m) continue;
      const en = L.move(m);
      if (!en) warn(`${label}：認不出招式「${m}」`);
      moves.push(en || '?' + m);
    }
    p.moves = moves;
    const gender = clean(g('D', 22));
    if (gender) p.custom.push({ name: '性別', value: gender });
    const status = clean(g('G', 4));
    if (status && status !== '健康') p.note = `（舊卡狀態：${status}）`;
    return p;
  }

  function readTrainer(s, warn) {
    const t = C.blankTrainer();
    if (!s) { warn('找不到「訓練家卡片」分頁'); return t; }
    t.player = clean(s.H13); t.name = clean(s.K13);
    t.rank = rankOf(s.H16) || 1;
    t.nature = clean(s.H19); t.age = clean(s.K19);
    t.ageGroup = ageGroupOf(s.Q5) || 'teen';
    t.money = n0(s.H22);
    t.concept = clean(s.I24);
    t.background = clean(s.W3);
    ['tough', 'cool', 'beauty', 'cute', 'clever'].forEach((k, i) => { t.social[k] = n0(s['P' + (4 + i)]) || 1; });
    ['str', 'dex', 'vit', 'ins'].forEach((k, i) => { t.attr[k] = n0(s['P' + (11 + i)]) || 1; });
    const SK = { brawl: 17, throw: 18, evasion: 19, weapons: 20, alert: 23, athletic: 24, nature: 25, stealth: 26,
      empathy: 29, etiquette: 30, intimidate: 31, perform: 32, crafts: 35, lore: 36, medicine: 37, science: 38 };
    for (const [k, r] of Object.entries(SK)) t.skills[k] = n0(s['P' + r]);
    // 三個袋子：名稱在 R／T，數量在 S／U
    const bag = (r0, r1, keepEmptyQty) => {
      const out = [];
      for (let r = r0; r <= r1; r++) for (const [cn, cq] of [['R', 'S'], ['T', 'U']]) {
        const name = clean(s[cn + r]), q = clean(s[cq + r]);
        if (!name || (!keepEmptyQty && (!q || n0(q) === 0))) continue;
        out.push({ name, qty: q === '' ? 1 : n0(q) || q });
      }
      return out;
    };
    t.bag.potions = bag(5, 9, false); // 傷藥、好傷藥、厲害傷藥是預先印好的名稱，數量是空的就不搬
    t.bag.pocket = bag(12, 21, true);
    t.bag.main = bag(24, 40, true);
    for (const a of ['C22', 'D22', 'E22', 'F22', 'C24', 'D24', 'E24', 'F24']) { const b = clean(s[a]); if (b) t.badges.push(b); }
    const cust = [['登記地區', s.K16], ['修整日', s.K22], ['捕捉的寶可夢數量', s.H28], ['見過的寶可夢數量', s.K28]];
    for (const [name, v] of cust) { const x = clean(v); if (x !== '') t.custom.push({ name, value: x }); }
    if (!t.name) warn('訓練家沒有名字（圖鑑登記姓名 K13）');
    return t;
  }

  function readAchievements(s) {
    const out = [];
    if (!s) return out;
    let maxRow = 0;
    for (const a of Object.keys(s)) maxRow = Math.max(maxRow, +a.replace(/^[A-Z]+/, ''));
    for (const [hc, tc, dc] of [['D', 'C', 'E'], ['H', 'G', 'I']]) {
      let rank = 0;
      for (let r = 1; r <= maxRow; r++) {
        const h = rankOf(s[hc + r]);
        if (h && /階級/.test(String(s[hc + r]))) { rank = h; continue; }
        const text = clean(s[tc + r]);
        if (rank && text && typeof s[dc + r] === 'boolean') out.push({ rank, text, done: s[dc + r] });
      }
    }
    return out.sort((a, b) => a.rank - b.rank);
  }

  function readLog(s) {
    const out = [];
    if (!s) return out;
    const cols = { title: 'A', restDays: 'B', money: 'C', pokemon: 'D', items: 'E', gm: 'F', restUsed: 'H', restNote: 'I', moneyUsed: 'J', moneyNote: 'K' };
    let maxRow = 0;
    for (const a of Object.keys(s)) maxRow = Math.max(maxRow, +a.replace(/^[A-Z]+/, ''));
    for (let r = 2; r <= maxRow; r++) {
      const row = {};
      for (const [k, c] of Object.entries(cols)) row[k] = clean(s[c + r]);
      if (Object.values(row).some(Boolean)) out.push(row);
    }
    return out;
  }

  X.convert = async function (buf, G) {
    const book = await readWorkbook(buf);
    const names = Object.keys(book);
    const find = (re) => names.find((n) => re.test(n));
    const warnings = [];
    const warn = (m) => warnings.push(m);
    if (!find(/訓練家卡片/) && !find(/^箱子/)) throw new Error('這不是 Pokerole 角色卡試算表（找不到「訓練家卡片」與「箱子」分頁）');
    const L = makeLookup(G, readRef(book[find(/^參考$/)]));
    const card = C.blankCard();
    card.trainer = readTrainer(book[find(/訓練家卡片/)], warn);

    // 箱子：所有寶可夢的來源
    const box = book[find(/^箱子/)] || {};
    const mons = [];
    for (let i = 0; i < 25; i++) { const p = readMon(box, 3 + 28 * i, L, warn, 'box'); if (p) mons.push(p); }
    // 攜帶寶可夢：暱稱決定誰在隨身隊伍；箱子裡找不到就讀這張卡本身
    const ps = book[find(/^攜帶寶可夢/)] || {};
    const party = [];
    for (let i = 0; i < 6; i++) {
      const r = 3 + 28 * i, nick = clean(ps['F' + (r + 4)]);
      if (!nick) continue;
      let p = mons.find((m) => m.place === 'box' && m.name === nick);
      if (!p) { p = readMon(ps, r, L, warn, 'party'); if (p) mons.push(p); }
      if (p) { p.place = 'party'; party.push(p); }
    }
    card.pokemon = party.concat(mons.filter((m) => !party.includes(m)));
    card.log = readLog(book[find(/團務/)]);
    card.achievements = readAchievements(book[find(/成就表/)]);
    card.updated = new Date().toISOString();
    return { card: C.normCard(card), warnings, sheets: names };
  };

  X._lookup = makeLookup; X._readRef = readRef;
  X._internal = { unzip, sheetCells, col, letter, readMon, readTrainer };
  if (typeof module !== 'undefined' && module.exports) module.exports = X;
  root.PKXLSX = X;
})(typeof window !== 'undefined' ? window : globalThis);
