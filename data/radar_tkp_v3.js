/* radar_tkp_v3.js — v3.1 (disesuaikan tepat ke skema radar_tkp_v3_web.json)
 * Skema JSON:
 *   { "TKP-ANTIRADIKALISME": { n_soal, cv_top1_s5_web250, cv_top1_45_web250, terms: { "kata": { w, idf } } }, ... }
 * Ekspos global: window.RadarTKP
 */
(function (root) {
  "use strict";

  const CANON_SUBS = [
    "TKP-ANTIRADIKALISME",
    "TKP-JEJARING",
    "TKP-PELAYANAN",
    "TKP-PROFESIONALISME",
    "TKP-SOSBUD",
    "TKP-TIK",
  ];

  const META_KEY_RE = /^(n_soal|n_features|intercept|bias|metrics|cv_.*|top\d+.*)$/i;

  function tokenizeNgrams(text) {
    const tokens = String(text || "").toLowerCase().match(/[a-z]{2,}/g) || [];
    const tf = new Map();
    for (let i = 0; i < tokens.length; i++) {
      const uni = tokens[i];
      tf.set(uni, (tf.get(uni) || 0) + 1);
      if (i + 1 < tokens.length) {
        const bi = uni + " " + tokens[i + 1];
        tf.set(bi, (tf.get(bi) || 0) + 1);
      }
    }
    return tf;
  }

  function median(nums) {
    if (!nums.length) return 1.0;
    const s = nums.slice().sort((a, b) => a - b);
    const m = Math.floor(s.length / 2);
    return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
  }

  function toNum(v, fallback = null) {
    return typeof v === "number" && Number.isFinite(v) ? v : fallback;
  }

  function parseSubModel(entry) {
    if (!entry || typeof entry !== "object") return null;

    const termSource =
      entry.terms && typeof entry.terms === "object" && !Array.isArray(entry.terms)
        ? entry.terms
        : entry.features && typeof entry.features === "object" && !Array.isArray(entry.features)
          ? entry.features
          : null;

    const features = new Map();
    if (termSource) {
      for (const [rawTerm, val] of Object.entries(termSource)) {
        const term = rawTerm.trim().toLowerCase();
        if (!term) continue;
        if (val && typeof val === "object" && !Array.isArray(val)) {
          const w = toNum(val.w ?? val.weight ?? val.coef, null);
          const idf = toNum(val.idf, null);
          if (w !== null) features.set(term, { w, idf });
        } else if (typeof val === "number" && Number.isFinite(val)) {
          features.set(term, { w: val, idf: null });
        }
      }
    } else if (Array.isArray(entry.terms)) {
      for (const item of entry.terms) {
        if (item && typeof item === "object" && !Array.isArray(item)) {
          const term = String(item.term || item.token || "").trim().toLowerCase();
          const w = toNum(item.w ?? item.weight ?? item.coef, null);
          const idf = toNum(item.idf, null);
          if (term && w !== null) features.set(term, { w, idf });
        }
      }
    } else {
      for (const [rawTerm, val] of Object.entries(entry)) {
        if (META_KEY_RE.test(rawTerm)) continue;
        if (val && typeof val === "object" && !Array.isArray(val)) {
          const w = toNum(val.w ?? val.weight ?? val.coef, null);
          const idf = toNum(val.idf, null);
          if (w !== null) features.set(rawTerm.trim().toLowerCase(), { w, idf });
        }
      }
    }

    if (!features.size) return null;

    const idfs = [];
    for (const f of features.values()) {
      if (f.idf !== null && f.idf > 0) idfs.push(f.idf);
    }

    return {
      intercept: toNum(entry.intercept ?? entry.bias, 0),
      features,
      hasIdf: idfs.length > 0,
      medianIdf: median(idfs),
      featureCount: features.size,
      nSoal: toNum(entry.n_soal, null),
      cvTop1S5: toNum(entry.cv_top1_s5_web250, null),
      cvTop1_45: toNum(entry.cv_top1_45_web250, null),
    };
  }

  function normalizeModel(raw) {
    if (!raw || typeof raw !== "object") {
      throw new Error("Isi JSON radar tidak valid (bukan objek).");
    }

    const models = {};
    for (const [key, val] of Object.entries(raw)) {
      if (!val || typeof val !== "object" || Array.isArray(val)) continue;
      const parsed = parseSubModel(val);
      if (parsed) {
        if (parsed.featureCount < 20) {
          throw new Error(
            `Sub-model "${key}" hanya memuat ${parsed.featureCount} fitur — periksa skema JSON.`
          );
        }
        models[key.toUpperCase()] = parsed;
      }
    }

    const subList = Object.keys(models).sort();
    if (!subList.length) {
      throw new Error(
        "Skema JSON tidak dikenali. Key teratas: " + Object.keys(raw).slice(0, 10).join(", ")
      );
    }

    return { models, subList };
  }

  function resolveSubKey(normalized, subTkp) {
    const target = String(subTkp || "").trim().toUpperCase();
    if (normalized.models[target]) return target;
    const alt = target.startsWith("TKP-") ? target.replace("TKP-", "") : "TKP-" + target;
    if (normalized.models[alt]) return alt;
    const partial = normalized.subList.find((k) => k.includes(target) || target.includes(k));
    return partial || normalized.subList[0];
  }

  function scoreOption(normalized, subTkp, text, opts = {}) {
    const mode = opts.mode || "approx_uni";
    const subKey = resolveSubKey(normalized, subTkp);
    const sub = normalized.models[subKey];
    const tfMap = tokenizeNgrams(text);

    const matched = [];
    let matchedNormSq = 0;
    let unmatchedUniNormSq = 0;
    let unmatchedAllNormSq = 0;

    for (const [term, tf] of tfMap.entries()) {
      const tfSub = 1 + Math.log(tf);
      const feat = sub.features.get(term);
      if (feat) {
        const idfUse = feat.idf !== null ? feat.idf : (sub.hasIdf ? sub.medianIdf : 1.0);
        const v = tfSub * idfUse;
        matchedNormSq += v * v;
        matched.push({ term, v, w: feat.w });
      } else {
        const estV = tfSub * sub.medianIdf;
        unmatchedAllNormSq += estV * estV;
        if (!term.includes(" ")) unmatchedUniNormSq += estV * estV;
      }
    }

    let denom = 1.0;
    if (mode === "matched_only") {
      denom = Math.sqrt(matchedNormSq) || 1.0;
    } else if (mode === "approx_uni") {
      denom = Math.sqrt(matchedNormSq + unmatchedUniNormSq) || 1.0;
    } else if (mode === "approx_full") {
      denom = Math.sqrt(matchedNormSq + unmatchedAllNormSq) || 1.0;
    }

    let score = sub.intercept || 0;
    const contribs = [];
    for (const m of matched) {
      const contrib = (m.v / denom) * m.w;
      score += contrib;
      contribs.push({ term: m.term, contrib, w: m.w });
    }

    const pos = contribs
      .filter((c) => c.contrib > 0)
      .sort((a, b) => b.contrib - a.contrib)
      .slice(0, 6);
    const neg = contribs
      .filter((c) => c.contrib < 0)
      .sort((a, b) => a.contrib - b.contrib)
      .slice(0, 6);

    return {
      subKey,
      score,
      matchedCount: matched.length,
      pos,
      neg,
    };
  }

  function rankOptions(normalized, subTkp, options, opts = {}) {
    const scored = options.map((o, idx) => {
      const label = o.label || String.fromCharCode(65 + idx);
      const res = scoreOption(normalized, subTkp, o.text, opts);
      return {
        index: idx,
        label,
        text: o.text,
        score: res.score,
        matchedCount: res.matchedCount,
        pos: res.pos,
        neg: res.neg,
      };
    });

    const sorted = scored.slice().sort((a, b) => b.score - a.score);
    const maxS = sorted[0]?.score ?? 0;
    const minS = sorted[sorted.length - 1]?.score ?? 0;
    const span = maxS - minS;

    sorted.forEach((item, r) => {
      item.rank = r + 1;
      item.pctBar = span > 1e-9 ? Math.round(((item.score - minS) / span) * 100) : 50;
    });

    const subKey = resolveSubKey(normalized, subTkp);
    const meta = normalized.models[subKey];

    return {
      subKey,
      meta: { nSoal: meta.nSoal, cvTop1S5: meta.cvTop1S5, cvTop1_45: meta.cvTop1_45 },
      ranked: sorted,
      byOriginalOrder: scored,
      confidenceGap: sorted.length >= 2 ? sorted[0].score - sorted[1].score : 0,
    };
  }

  async function loadFromUrl(url) {
    const resp = await fetch(url);
    if (!resp.ok) throw new Error(`Gagal memuat ${url} (HTTP ${resp.status})`);
    return normalizeModel(await resp.json());
  }

  root.RadarTKP = {
    CANON_SUBS,
    tokenizeNgrams,
    normalizeModel,
    loadFromUrl,
    scoreOption,
    rankOptions,
  };
})(typeof window !== "undefined" ? window : globalThis);
