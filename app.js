"use strict";
(() => {
  const data = window.LAST_WAR_DATA;
  const $ = id => document.getElementById(id);
  const OWN = data.highlightTag.toUpperCase();
  const TIERS = [3, 5, 10, 20];
  const TIER_LABELS = ["Rank 1–3", "Rank 4–5", "Rank 6–10", "Rank 11–20"];
  const STATUSES = ["Fully open", "Semi-open", "Limited open"];
  const SHORT_LIST = 15;
  const HEAT_STEPS = 7;
  const MAX_COMPARE = 4;
  const PAGE = 50;
  const VIEWS = ["overview", "oofu", "server", "compare", "table", "alliances"];

  /* Helpers */
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const full = n => n.toLocaleString("en-US");
  const short = n => n == null ? "n/a"
    : n >= 1e9 ? (n / 1e9).toFixed(1) + "B"
    : n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : full(n);
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  const label = s => "#" + s.id;
  const sum = list => list.reduce((t, a) => t + a.power, 0);

  /* Model. A total is null when fewer alliances than it covers are known, so a
     half-captured list never looks like a weak server. */
  const servers = data.servers.map(s => {
    const alliances = [...s.alliances].sort((a, b) => b.power - a.power);
    const top = {};
    for (const n of TIERS) top[n] = alliances.length >= n ? sum(alliances.slice(0, n)) : null;
    return { ...s, alliances, top, index: {}, rank: {} };
  }).sort((a, b) => a.id - b.id);
  const rankedBy = n => [...servers].sort((a, b) => (b.top[n] ?? -1) - (a.top[n] ?? -1));
  const known = {};
  for (const n of TIERS) {
    const have = rankedBy(n).filter(s => s.top[n] != null);
    const mean = have.reduce((t, s) => t + s.top[n], 0) / have.length;
    known[n] = have.length;
    have.forEach((s, i) => { s.rank[n] = i + 1; s.index[n] = Math.round(s.top[n] / mean * 100); });
  }
  const home = servers.find(s => s.alliances.some(a => a.tag === data.highlightTag));
  const everyone = servers.flatMap(s => s.alliances.map(a => ({ ...a, home: s })))
    .sort((a, b) => b.power - a.power);
  everyone.forEach((a, i) => { a.place = i + 1; });

  /* State */
  let view = "overview", metric = 10, status = null, showAll = false, selected = home || servers[0];
  let sortKey = "10", sortDir = -1, allShown = PAGE;
  let picks = home ? [home] : [];

  /* Search. Digits look up server numbers, several at once if separated by a
     comma or space; anything else looks in alliance tags and names. The game font
     draws O/0 and I/l/1 almost alike, so tags match either way. */
  const fold = t => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/ı/g, "i");
  const loose = t => fold(t).replace(/0/g, "o").replace(/[l1]/g, "i");
  for (const a of everyone) { a.foldName = fold(a.name); a.looseTag = loose(a.tag); }
  let found = null; // null without a search, else { servers: Set, alliances: Set or null }
  function search(text) {
    const q = text.trim();
    if (!q) { found = null; return; }
    if (/^[#\d,\s]+$/.test(q)) {
      const parts = q.split(/[#,\s]+/).filter(Boolean);
      const hits = servers.filter(s => parts.some(p => String(s.id).includes(p)));
      if (hits.length || q.includes("#")) { found = { servers: new Set(hits), alliances: null }; return; }
    }
    const bare = q.replace(/^\[|\]$/g, "");
    const name = fold(bare), tag = loose(bare);
    const hits = everyone.filter(a => a.looseTag.includes(tag) || a.foldName.includes(name));
    // An exact tag comes first, then by power.
    const exact = a => a.tag.toLowerCase() === bare.toLowerCase() ? 1 : 0;
    hits.sort((a, b) => exact(b) - exact(a) || b.power - a.power);
    found = { servers: new Set(hits.map(a => a.home)), alliances: new Set(hits) };
  }
  const visible = s => (!status || s.status === status) && (!found || found.servers.has(s));

  /* Tooltip */
  const tip = $("tip");
  function place(x, y) {
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(x + 14, innerWidth - r.width - 8)) + "px";
    tip.style.top = (y + r.height + 22 > innerHeight ? y - r.height - 14 : y + 14) + "px";
  }
  function attachTip(node, title, rows) {
    const show = () => {
      tip.replaceChildren(el("p", "", title), ...rows.map(([name, value]) => {
        const d = el("div");
        d.append(el("span", "", name), el("b", "", value));
        return d;
      }));
      tip.hidden = false;
    };
    node.addEventListener("pointermove", e => { show(); place(e.clientX, e.clientY); });
    node.addEventListener("pointerleave", () => { tip.hidden = true; });
    node.addEventListener("focus", () => {
      if (!node.matches(":focus-visible")) return;
      show();
      const r = node.getBoundingClientRect();
      place(r.left + r.width / 2, r.bottom - 8);
    });
    node.addEventListener("blur", () => { tip.hidden = true; });
  }
  addEventListener("scroll", () => { tip.hidden = true; }, { passive: true });
  const serverTip = (node, s) => attachTip(node, `${label(s)} · ${s.status}`, [
    ...TIERS.map(n => [`Top ${n}`, s.top[n] == null ? "n/a" : full(s.top[n])]),
    [`Index, top ${metric}`, s.index[metric] ?? "n/a"],
    [`Rank, top ${metric}`, s.rank[metric] ? `${s.rank[metric]} of ${known[metric]}` : "n/a"]
  ]);

  /* Shared pieces */
  function segmented(box, options, isOn, onPick) {
    box.replaceChildren(...options.map(([value, text]) => {
      const b = el("button", "", text);
      b.type = "button";
      b.setAttribute("aria-pressed", isOn(value));
      b.addEventListener("click", () => {
        onPick(value);
        [...box.children].forEach((c, i) => c.setAttribute("aria-pressed", isOn(options[i][0])));
      });
      return b;
    }));
  }
  function row(tagName, rank, tag, name, value, segments) {
    const r = el(tagName, "row");
    const text = el("span", "label");
    text.append(el("span", "rank", rank), el("span", "tag", tag));
    if (name) text.append(el("span", "name", name));
    const track = el("span", "track");
    for (const s of segments) {
      const i = el("i", s.cls);
      i.style.width = s.pct + "%";
      track.append(i);
    }
    r.append(text, track, el("span", "value", value));
    return r;
  }
  const badge = () => el("span", "badge", OWN);
  function allianceRow(a, rank, max, describe, onPick) {
    const own = a.tag === data.highlightTag;
    const r = row(onPick ? "button" : "div", rank, `[${a.tag}]`, describe(a), short(a.power),
      [{ cls: own ? "own" : "", pct: a.power / max * 100 }]);
    if (onPick) { r.type = "button"; r.addEventListener("click", onPick); }
    else { r.tabIndex = 0; r.setAttribute("role", "img"); }
    if (own) r.classList.add("mine");
    if (view === "server" && found?.alliances?.has(a)) r.classList.add("hit");
    r.setAttribute("aria-label", `${rank}. [${a.tag}] ${a.name}, ${label(a.home)}, power ${full(a.power)}`);
    attachTip(r, `[${a.tag}] ${a.name}`, [["Power", full(a.power)],
      ["Server", label(a.home)]]);
    return r;
  }

  /* Sections */
  function drawMap() {
    const values = servers.map(s => s.index[metric]).filter(v => v != null);
    const lo = Math.min(...values), hi = Math.max(...values);
    const step = v => Math.min(HEAT_STEPS, 1 + Math.floor((v - lo) / (hi - lo || 1) * HEAT_STEPS));
    $("index-note").textContent = `100 is the average server in this wave, counting each server’s top ${metric} alliances. ` +
      `A server at 120 is 20% stronger than average. Select a server to see its alliances.`;
    const ramp = el("span");
    for (let i = 1; i <= HEAT_STEPS; i++) ramp.append(el("i", "h" + i));
    const key = el("span", "key");
    key.append(el("i"), `${OWN}’s server`);
    $("scale").replaceChildren(String(lo), ramp, String(hi), ...(home ? [key] : []));
    $("map").replaceChildren(...servers.map(s => {
      const v = s.index[metric];
      const c = el("button", `cell ${visible(s) && v != null ? "h" + step(v) : "out"}${s === home ? " own" : ""}`);
      c.type = "button";
      c.append(el("span", "id", label(s)), el("span", "idx", v ?? "n/a"));
      c.setAttribute("aria-label", `${label(s)}, ${s.status}, index ${v ?? "not available"}. Show alliances`);
      serverTip(c, s);
      c.addEventListener("click", () => openServer(s));
      return c;
    }));
  }
  const button = (cls, text, onClick) => {
    const b = el("button", cls, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
  };
  function drawRanking() {
    const list = rankedBy(metric).filter(visible);
    const max = Math.max(...servers.map(s => sum(s.alliances.slice(0, TIERS.at(-1)))));
    $("rank-note").textContent = `Combined power of each server’s top ${metric} alliances. ` +
      (!list.length ? "No servers match. Change the search or the transfer status."
        : status || found ? `Showing ${list.length} of ${servers.length} servers; ranks count all of them.`
        : `Ranks count all ${servers.length} servers.`);
    const cuts = TIERS.map((to, i) => [TIERS[i - 1] ?? 0, to]);
    const make = s => {
      const segs = cuts.map(([from, to], t) => ({
        cls: `t${t + 1}${to > metric ? " off" : ""}`,
        pct: sum(s.alliances.slice(from, to)) / max * 100
      })).filter(x => x.pct > 0);
      const r = row("button", s.rank[metric] ?? "–", label(s), s.status, short(s.top[metric]), segs);
      if (s === home) { r.classList.add("mine"); r.querySelector(".tag").after(badge()); }
      r.type = "button";
      r.setAttribute("aria-label", `${label(s)}, ${s === home ? OWN + ", " : ""}${s.status}, top ${metric} power ${short(s.top[metric])}. Show alliances`);
      serverTip(r, s);
      r.addEventListener("click", () => openServer(s));
      return r;
    };
    const shown = showAll ? list : list.slice(0, SHORT_LIST);
    const rows = shown.map(make);
    if (home && list.includes(home) && !shown.includes(home)) rows.push(el("div", "gap"), make(home));
    $("ranking").replaceChildren(...rows);
    $("more").hidden = list.length <= SHORT_LIST;
    $("more").textContent = showAll ? `Show top ${SHORT_LIST} only` : `Show all ${list.length} servers`;
  }
  const COLUMNS = [
    ["id", "Server", s => s.id, 1, "l"],
    ["status", "Transfer status", s => STATUSES.indexOf(s.status), 1, "l"],
    ...TIERS.map(n => [String(n), `Top ${n}`, s => s.top[n] ?? -1, -1]),
    ["index", "Index", s => s.index[metric] ?? -1, -1],
    ["lead", "Strongest alliance", s => s.alliances[0]?.power ?? -1, -1, "l"],
    ["share", "Top 3 share", s => s.top[10] ? s.top[3] / s.top[10] : -1, -1]
  ];
  function drawKey() {
    $("key-head").replaceChildren(...COLUMNS.map(([key, text, , dir, cls]) => {
      const th = el("th", cls);
      th.scope = "col";
      const on = key === sortKey;
      if (on) th.setAttribute("aria-sort", sortDir > 0 ? "ascending" : "descending");
      const b = el("button", "", (key === "index" ? `Index, top ${metric}` : text) + (on ? (sortDir > 0 ? " ↑" : " ↓") : ""));
      b.type = "button";
      b.addEventListener("click", () => {
        sortDir = on ? -sortDir : dir;
        sortKey = key;
        drawKey();
        $("key-head").children[COLUMNS.findIndex(c => c[0] === key)].firstChild.focus();
      });
      th.append(b);
      return th;
    }));
    const value = COLUMNS.find(c => c[0] === sortKey)[2];
    $("key").replaceChildren(...servers.filter(visible)
      .sort((a, b) => (value(a) - value(b)) * sortDir || a.id - b.id).map(s => {
        const tr = el("tr", s === home ? "own" : "");
        const th = el("th");
        th.scope = "row";
        const open = el("button", "", label(s));
        open.type = "button";
        open.addEventListener("click", () => openServer(s));
        
        const lead = s.alliances[0];
        const tick = el("input");
        tick.type = "checkbox";
        tick.checked = picks.includes(s);
        tick.disabled = !tick.checked && picks.length >= MAX_COMPARE;
        tick.setAttribute("aria-label", `Compare ${label(s)}`);
        tick.addEventListener("change", () => {
          togglePick(s);
          for (const i of $("key").querySelectorAll("input")) i.disabled = !i.checked && picks.length >= MAX_COMPARE;
        });
        th.append(tick, open);
        tr.append(th, el("td", "l", s.status), ...TIERS.map(n => el("td", "", short(s.top[n]))),
          el("td", "", s.index[metric] ?? "n/a"),
          el("td", "l", lead ? `[${lead.tag}] ${short(lead.power)}` : "n/a"),
          el("td", "", s.top[10] ? Math.round(s.top[3] / s.top[10] * 100) + "%" : "n/a"));
        return tr;
      }));
    $("key-empty").hidden = $("key").childElementCount > 0;
  }
  function drawServer() {
    const s = selected;
    $("h-server").textContent = label(s);
    $("server-note").textContent = `${s.status}.`;
    if (s === home) $("h-server").append(badge());
    $("picker").value = s.id;
    $("tiles").replaceChildren(...TIERS.map(n => {
      const d = el("div");
      d.append(el("dt", "", `Top ${n} power`), el("dd", "big", short(s.top[n])),
        el("dd", "small", s.top[n] == null
          ? `Only ${s.alliances.length} alliances captured`
          : `${ordinal(s.rank[n])} of ${known[n]}, index ${s.index[n]}`));
      return d;
    }));
    const max = s.alliances[0]?.power;
    $("server").replaceChildren(...everyone.filter(a => a.home === s).map((a, i) => allianceRow(a, i + 1, max, x => x.name)));
    const on = picks.includes(s);
    $("server-compare").textContent = on ? "Remove from comparison" : "Add to comparison";
    $("server-compare").disabled = !on && picks.length >= MAX_COMPARE;
    $("server-compare").title = $("server-compare").disabled ? `The comparison is full (${MAX_COMPARE} servers)` : "";
  }
  function drawAll() {
    const list = (found?.alliances ? [...found.alliances] : everyone)
      .filter(a => visible(a.home)).sort((a, b) => b.power - a.power);
    const shown = list.slice(0, allShown);
    const max = everyone[0]?.power;
    const make = a => allianceRow(a, a.place, max, x => `${label(x.home)} · ${x.name}`, () => openServer(a.home));
    const rows = shown.map(make);
    const own = list.find(a => a.tag === data.highlightTag);
    if (own && !shown.includes(own)) rows.push(el("div", "gap"), make(own));
    $("all").replaceChildren(...rows);
    $("all-more").hidden = list.length <= shown.length;
    $("all-more").textContent = `Show ${Math.min(PAGE, list.length - shown.length)} more`;
    $("all-note").textContent = list.length
      ? `Showing ${full(shown.length)} of ${full(list.length)} alliances. Ranks count all ${full(everyone.length)} we have data for. Select one to see its server.`
      : "No alliances match. Change the search or the transfer status.";
  }

  /* Comparison. The first server is the baseline for the differences. */
  function drawCompare() {
    const base = picks[0], full4 = picks.length >= MAX_COMPARE;
    $("nav-compare").textContent = picks.length ? `Compare (${picks.length})` : "Compare";
    if (view !== "compare") return;
    $("compare-note").textContent = !base ? `Add two to ${MAX_COMPARE} servers to see them side by side.`
      : picks.length === 1 ? `Add another server to compare with ${label(base)}.`
      : `Differences are against ${label(base)}. The best value in each row is in bold.`;
    const first = el("option", "", full4 ? `Full (${MAX_COMPARE} servers)` : "Add server…");
    first.value = "";
    $("add").replaceChildren(first, ...servers.filter(s => !picks.includes(s)).map(s => {
      const o = el("option", "", label(s));
      o.value = s.id;
      return o;
    }));
    $("add").disabled = full4;
    $("clear").hidden = !base;

    const order = rankedBy(metric).filter(s => s.rank[metric]);
    const at = base ? order.indexOf(base) : -1;
    const ideas = [["Strongest", order[0]],
      ...(at > 0 ? [[`One place above, top ${metric}`, order[at - 1]]] : []),
      ...(at >= 0 ? [[`One place below, top ${metric}`, order[at + 1]]] : []),
      ...(home ? [[`${OWN}’s server`, home]] : [])];
    const seen = new Set(picks);
    $("suggest").replaceChildren(...(full4 ? [] : ideas).filter(([, s]) => s && !seen.has(s) && seen.add(s))
      .map(([why, s]) => serverChip(s, why)));

    $("cmp-scroll").hidden = !base;
    $("duel-section").hidden = picks.length < 2;
    if (!base) return;
    const head = () => {
      const tr = el("tr");
      const corner = el("th");
      corner.append(el("span", "", ""));
      tr.append(corner, ...picks.map(s => {
        const th = el("th");
        th.scope = "col";
        const box = el("div");
        box.append(button("", label(s), () => openServer(s)));
        th.append(box);
        return th;
      }));
      const t = el("thead");
      t.append(tr);
      return t;
    };
    const top = head();
    picks.forEach((s, i) => {
      const th = top.firstChild.children[i + 1];
      const x = button("x", "×", () => togglePick(s));
      x.setAttribute("aria-label", `Remove ${label(s)}`);
      th.firstChild.append(x);
      const info = el("small", "", s.status);
      if (s === home) info.prepend(badge(), " ");
      th.append(info);
    });
    const line = (name, cells) => {
      const tr = el("tr");
      const th = el("th", "", name);
      th.scope = "row";
      tr.append(th, ...cells);
      return tr;
    };
    const several = picks.length > 1;
    const bestOf = values => several ? Math.max(...values.map(v => v ?? -1)) : NaN;
    const signed = (n, text) => n > 0 ? "+" + text(n) : n < 0 ? "−" + text(-n) : "±" + text(0);
    const body = el("tbody");
    for (const n of TIERS) {
      const best = bestOf(picks.map(s => s.top[n]));
      const max = Math.max(...servers.map(s => s.top[n] ?? 0));
      body.append(line(`Top ${n} power`, picks.map(s => {
        const v = s.top[n], td = el("td");
        if (v == null) { td.textContent = "n/a"; return td; }
        const bar = el("i", `mini${s === home ? " own" : ""}`);
        bar.style.width = v / max * 100 + "%";
        td.append(el("span", v === best ? "best" : "", short(v)), bar, el("small", "", `${ordinal(s.rank[n])} of ${known[n]}, index ${s.index[n]}`));
        if (s !== base && base.top[n] != null) {
          const d = v - base.top[n];
          td.append(el("small", "", `${signed(d, short)} (${signed(Math.round(d / base.top[n] * 1000) / 10, x => x.toFixed(1) + "%")})`));
        }
        return td;
      })));
    }
    const plain = (name, value, show) => {
      const best = bestOf(picks.map(value));
      body.append(line(name, picks.map(s => el("td", value(s) === best ? "best" : "", show(s)))));
    };
    plain("Strongest alliance", s => s.alliances[0]?.power, s => s.alliances[0] ? `[${s.alliances[0].tag}] ${short(s.alliances[0].power)}` : "n/a");
    const big = s => s.alliances.filter(a => a.power >= 1e10).length;
    plain("Alliances of 10B or more", big, big);
    body.append(line("Top 3 share of top 10", picks.map(s => el("td", "", s.top[10] ? Math.round(s.top[3] / s.top[10] * 100) + "%" : "n/a"))));
    for (const id of ["cmp", "duel"]) $(id).style.setProperty("--n", picks.length);
    $("cmp").replaceChildren(top, body);

    const duel = el("tbody");
    const peak = Math.max(...picks.map(s => s.alliances[0]?.power ?? 0));
    for (let i = 0; i < Math.max(...picks.map(s => s.alliances.length)); i++) {
      const best = Math.max(...picks.map(s => s.alliances[i]?.power ?? 0));
      duel.append(line(i + 1, picks.map(s => {
        const a = s.alliances[i], td = el("td", a?.tag === data.highlightTag ? "mine" : "");
        if (!a) { td.textContent = "–"; return td; }
        const pair = el("span", `pair${a.power === best ? " best" : ""}`);
        pair.append(el("span", "", `[${a.tag}]`), el("span", "", short(a.power)));
        const bar = el("i", `mini${a.tag === data.highlightTag ? " own" : ""}`);
        bar.style.width = a.power / peak * 100 + "%";
        td.append(pair, bar);
        attachTip(td, `[${a.tag}] ${a.name}`, [["Power", full(a.power)], ["Server", label(s)]]);
        return td;
      })));
    }
    $("duel").replaceChildren(head(), duel);
  }
  function togglePick(s) {
    if (picks.includes(s)) picks = picks.filter(p => p !== s);
    else if (picks.length < MAX_COMPARE) picks = [...picks, s];
    tip.hidden = true;
    if (view === "compare") history.replaceState(null, "", hashFor("compare"));
    drawCompare();
    drawResults();
  }

  /* Analysis of the highlighted alliance. Every sentence is chosen and filled in
     from the data, so it stays true when new screenshots are added. */
  function drawOwn() {
    const own = everyone.find(a => a.tag === data.highlightTag && a.home === home);
    const mates = home.alliances, k = mates.findIndex(a => a.tag === own.tag) + 1;
    const others = servers.filter(s => s !== home);
    const pct = (x, d = 0) => (x * 100).toFixed(d) + "%";
    const plural = (n, w) => `${n} ${w}${n === 1 ? "" : "s"}`;
    const median = list => {
      const v = [...list].sort((a, b) => a - b), m = v.length >> 1;
      return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
    };
    const wouldBe = s => s.alliances.filter(a => a.power > own.power).length + 1;
    const within = (list, n) => list.filter(s => wouldBe(s) <= n).length;
    const lead = within(others, 1), top3 = within(others, 3), N = others.length;
    // Alliances holding the same place on the other servers.
    const peers = others.map(s => s.alliances[k - 1]?.power).filter(Boolean);
    const stronger = peers.filter(p => p > own.power).length;
    const mid = median(peers), overMid = own.power / mid - 1;
    const first = mates[0], above = mates[k - 2], below = mates[k];
    const share = own.place / everyone.length;

    $("own-lead").textContent =
      `${OWN} is the ${ordinal(own.place)} strongest of the ${full(everyone.length)} alliances we have data for in this wave, which puts it in the top ${Math.ceil(share * 100)}%. ` +
      `It is ${ordinal(k)} on ${label(home)}. With the same power it would be in the top three on ${top3} of the other ${N} servers.`;
    const tiles = [
      ["Power", short(own.power), `${pct(Math.abs(overMid))} ${overMid >= 0 ? "above" : "below"} the median ${ordinal(k)} place`],
      ["Place in the wave", ordinal(own.place), `of ${full(everyone.length)} alliances`],
      [`Place on ${label(home)}`, ordinal(k), above ? `${short(above.power - own.power)} behind ${ordinal(k - 1)}` : "strongest on the server"],
      [`Among ${ordinal(k)} places`, ordinal(stronger + 1), `of ${peers.length + 1} servers`]
    ];
    $("own-tiles").replaceChildren(...tiles.map(([t, big, small]) => {
      const d = el("div");
      d.append(el("dt", "", t), el("dd", "big", big), el("dd", "small", small));
      return d;
    }));
    const facts = [
      [`${ordinal(stronger + 1)} of ${peers.length + 1} among ${ordinal(k)} places`,
        `${stronger} of the other ${peers.length} servers have a stronger alliance in ${ordinal(k)} place. The median there is ${short(mid)}, and ${OWN} has ${short(own.power)}.`],
      [`Top three on ${plural(top3, "other server")}`,
        `With the same power, ${OWN} would be 1st on ${plural(lead, "other server")} and in the top three on ${top3}.`]
    ];
    if (below) facts.push([`${short(own.power - below.power)} ahead of ${ordinal(k + 1)} place on ${label(home)}`,
      `[${below.tag}] has ${short(below.power)} and would have to grow by ${pct(own.power / below.power - 1)} to reach ${OWN}.`]);
    if (k > 1) {
      const ratio = s => s.alliances[k - 1] ? s.alliances[k - 1].power / s.alliances[0].power : 0;
      const even = servers.filter(s => ratio(s) > ratio(home)).length + 1;
      facts.push([`${short(first.power - own.power)} from 1st place on ${label(home)}`,
        `[${first.tag}] has ${short(first.power)}. ${OWN} has ${pct(ratio(home))} of that. ` +
        `Measured that way, the gap between 1st and ${ordinal(k)} place is the ${even === 1 ? "" : ordinal(even) + " "}smallest of all ${servers.length} servers.`]);
    }
    $("own-facts").replaceChildren(...facts.map(([title, text]) => {
      const li = el("li");
      li.append(el("b", "", title), el("span", "", text));
      return li;
    }));

    $("would-note").textContent = `If ${OWN} had the same power on each of the other ${N} servers. Select a server to see its alliances.`;
    const groups = new Map();
    for (const s of others) groups.set(wouldBe(s), [...(groups.get(wouldBe(s)) || []), s]);
    const most = Math.max(...[...groups.values()].map(g => g.length));
    $("would").replaceChildren(...[...groups].sort((a, b) => a[0] - b[0]).map(([p, list]) => {
      const d = el("div", "place"), track = el("span"), bar = el("i", "bar-own"), links = el("p");
      bar.style.width = list.length / most * 100 + "%";
      track.append(bar);
      for (const s of list) {
        const a = el("a", "", label(s));
        a.href = "#server=" + s.id;
        links.append(a);
      }
      d.append(el("b", "", ordinal(p)), track, el("span", "n", plural(list.length, "server")), links);
      return d;
    }));
    const cells = (tr, list) => { tr.append(...list.map(([text, cls]) => el("td", cls || "", text))); return tr; };
    $("would-status").replaceChildren(...STATUSES.map(t => {
      const g = others.filter(s => s.status === t);
      return cells(el("tr"), [[t, "l"], [g.length], [within(g, 1)], [within(g, 3)]]);
    }));

    const diff = a => a === own ? "" : (a.power > own.power ? "+" : "−") + short(Math.abs(a.power - own.power));
    const near = (list, place, name) => list.map(a => cells(el("tr", a.tag === own.tag ? "own" : ""),
      [[ordinal(place(a))], [name(a), "l"], [short(a.power)], [diff(a)]]));
    const local = everyone.filter(a => a.home === home);
    $("h-near-home").textContent = `Closest on ${label(home)}`;
    $("near-home").replaceChildren(...near(local.slice(Math.max(0, k - 5), k + 2), a => local.indexOf(a) + 1, a => `[${a.tag}]`));
    $("near-wave").replaceChildren(...near(everyone.slice(Math.max(0, own.place - 5), own.place + 2), a => a.place, a => `[${a.tag}] ${label(a.home)}`));

    const bands = TIERS.map((to, i) => [TIERS[i - 1] ?? 0, to]).map(([from, to], i) => {
      const v = s => sum(s.alliances.slice(from, to));
      const mean = servers.reduce((t, s) => t + v(s), 0) / servers.length;
      return { name: TIER_LABELS[i], v: v(home), mean, place: servers.filter(s => v(s) > v(home)).length + 1 };
    });
    $("h-around").textContent = `The server around ${OWN}`;
    const leader = servers.filter(s => s.alliances[0].power > first.power).length + 1;
    $("around-note").textContent = `Combined power on ${label(home)} compared with the average of all ${servers.length} servers. ` +
      `Its 1st-placed alliance, [${first.tag}], is ${ordinal(leader)} among the ${servers.length} servers’ 1st-placed alliances.`;
    $("around").replaceChildren(...bands.map(b => cells(el("tr"), [[b.name, "l"], [short(b.v)], [short(b.mean)],
      [`${b.v >= b.mean ? "+" : "−"}${pct(Math.abs(b.v / b.mean - 1))}`], [ordinal(b.place)]])));
  }

  /* Search results: shortcuts that work in every view. */
  function serverChip(s, note) {
    const adding = view === "compare";
    const b = button("btn", null, () => adding ? togglePick(s) : openServer(s));
    b.append(el("b", "", label(s)), el("span", "", note));
    b.setAttribute("aria-label", `${adding ? "Add" : "Open"} ${label(s)}, ${note}`);
    if (adding) b.disabled = picks.includes(s) || picks.length >= MAX_COMPARE;
    return b;
  }
  function drawResults() {
    $("results").hidden = !found;
    if (!found) return;
    const n = found.servers.size, m = found.alliances?.size;
    // The view below already lists the same matches, so shortcuts would repeat it.
    const listed = view === "alliances" || (view === "table" && m == null);
    const count = (x, word) => `${full(x)} ${word}${x === 1 ? "" : "s"}`;
    $("results-text").textContent = !n
      ? "No matches. Try a server number such as 1711, or part of an alliance tag or name."
      : (m == null ? `${count(n, "server")} found.` : `${count(m, "alliance")} found on ${count(n, "server")}.`) +
        (listed ? "" : view === "compare" ? " Select one to add its server to the comparison." : m == null ? " Select one to open it." : " Select one to open its server.");
    if (listed) { $("results-chips").replaceChildren(); return; }
    const limit = 6;
    $("results-chips").replaceChildren(...(m == null
      ? [...found.servers].slice(0, limit).map(s => serverChip(s, `index ${s.index[metric] ?? "n/a"}`))
      : [...found.alliances].slice(0, limit).map(a => serverChip(a.home, `[${a.tag}] ${a.name}, ${short(a.power)}`))));
    if ((m ?? n) > limit) $("results-chips").append(
      button("btn", `Show all ${full(m ?? n)}`, () => { location.hash = m == null ? "table" : "alliances"; }));
  }

  /* Views. The address holds the view, so Back works and a comparison can be shared. */
  const hashFor = v => "#" + v + (v === "server" ? "=" + selected.id
    : v === "compare" && picks.length ? "=" + picks.map(s => s.id).join(",") : "");
  const DRAW = {
    overview: () => { drawMap(); drawRanking(); }, oofu: drawOwn,
    server: drawServer, compare: drawCompare, table: drawKey, alliances: drawAll
  };
  function draw() { drawResults(); drawCompare(); if (view !== "compare") DRAW[view](); }
  function route() {
    const [name, arg] = location.hash.slice(1).split("=");
    view = VIEWS.includes(name) && (name !== "oofu" || home) ? name : "overview";
    const ids = decodeURIComponent(arg || "").split(",").map(Number);
    const wanted = [...new Set(ids)].map(id => servers.find(s => s.id === id)).filter(Boolean);
    if (view === "server" && wanted[0]) selected = wanted[0];
    if (view === "compare" && wanted.length) picks = wanted.slice(0, MAX_COMPARE);
    if (location.hash && location.hash !== hashFor(view)) history.replaceState(null, "", hashFor(view));
    for (const n of document.querySelectorAll("[data-view]")) n.hidden = n.dataset.view !== view;
    for (const n of document.querySelectorAll("[data-for]")) n.hidden = !n.dataset.for.split(" ").includes(view);
    $("filters").hidden = view === "oofu" || view === "server" || view === "compare";
    for (const a of $("nav").children) {
      if (a.hash === "#" + view) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
    }
    tip.hidden = true;
    draw();
    const top = document.querySelector("header").getBoundingClientRect().bottom + scrollY;
    if (scrollY > top) scrollTo(0, top + 20);
  }
  function openServer(s) {
    selected = s;
    if (location.hash === hashFor("server")) route(); else location.hash = hashFor("server");
  }

  /* Start */
  $("coverage").textContent = `${servers.length} servers, ${label(servers[0])} to ${label(servers.at(-1))}, and ${full(everyone.length)} alliances.`;
  $("sample-banner").hidden = !data.isSample;
  $("legend").replaceChildren(...TIER_LABELS.map((t, i) => {
    const li = el("li");
    li.append(el("i", `t${i + 1}`), t);
    return li;
  }));
  segmented($("metric"), TIERS.map(n => [n, "Top " + n]), n => n === metric, n => {
    if (sortKey === String(metric)) { sortKey = String(n); sortDir = -1; }
    metric = n;
    draw();
  });
  segmented($("status"), [[null, `All ${servers.length}`],
    ...STATUSES.map(t => [t, `${t} (${servers.filter(s => s.status === t).length})`])],
    t => t === status, t => { status = t; allShown = PAGE; draw(); });
  $("more").addEventListener("click", () => { showAll = !showAll; drawRanking(); });
  $("all-more").addEventListener("click", () => { allShown += PAGE; drawAll(); });
  $("picker").append(...servers.map(s => {
    const o = el("option", "", label(s));
    o.value = s.id;
    return o;
  }));
  const show = s => { selected = s; history.replaceState(null, "", hashFor("server")); drawServer(); };
  $("picker").addEventListener("change", e => show(servers.find(s => s.id === +e.target.value)));
  const move = d => show(servers[(servers.indexOf(selected) + d + servers.length) % servers.length]);
  $("prev").addEventListener("click", () => move(-1));
  $("next").addEventListener("click", () => move(1));
  $("server-compare").addEventListener("click", () => { togglePick(selected); drawServer(); });
  $("add").addEventListener("change", e => {
    const s = servers.find(x => x.id === +e.target.value);
    if (s) togglePick(s);
  });
  $("clear").addEventListener("click", () => {
    picks = [];
    history.replaceState(null, "", hashFor("compare"));
    draw();
    $("add").focus();
  });
  $("q").addEventListener("input", () => { search($("q").value); allShown = PAGE; draw(); });
  $("q").addEventListener("keydown", e => {
    if (e.key !== "Enter" || !found?.servers.size) return;
    const s = found.alliances ? [...found.alliances][0].home : [...found.servers][0];
    if (view === "compare") { if (!picks.includes(s)) togglePick(s); } else openServer(s);
  });
  $("nav-own").hidden = !home;
  addEventListener("hashchange", route);
  route();
})();
