"use strict";
(() => {
  const data = window.LAST_WAR_DATA;
  const $ = id => document.getElementById(id);
  const OWN = data.highlightTag.toUpperCase();
  const TIERS = [3, 5, 10, 20];
  const TIER_LABELS = ["Rank 1–3", "Rank 4–5", "Rank 6–10", "Rank 11–20"];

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
  const day = iso => new Date(iso + "T00:00:00Z")
    .toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const ordinal = n => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  const label = s => "#" + s.id;
  const sum = list => list.reduce((t, a) => t + a.power, 0);

  // A total is null when fewer alliances than it covers are known, so a
  // half-captured list never looks like a weak server.
  const servers = data.servers.map(s => {
    const alliances = [...s.alliances].sort((a, b) => b.power - a.power);
    const top = {};
    for (const n of TIERS) top[n] = alliances.length >= n ? sum(alliances.slice(0, n)) : null;
    return { ...s, alliances, top };
  });
  const rankedBy = n => [...servers].sort((a, b) => (b.top[n] ?? -1) - (a.top[n] ?? -1));

  let metric = 10;
  const home = servers.find(s => s.alliances.some(a => a.tag === data.highlightTag));
  let selected = home || servers[0];

  /* Tooltip */
  const tip = $("tip");
  function place(x, y) {
    const r = tip.getBoundingClientRect();
    tip.style.left = Math.max(8, Math.min(x + 14, innerWidth - r.width - 8)) + "px";
    tip.style.top = (y + r.height + 22 > innerHeight ? y - r.height - 14 : y + 14) + "px";
  }
  function attachTip(node, title, rows) {
    const show = () => {
      tip.replaceChildren(el("p", "", title), ...rows.map(([label, value]) => {
        const d = el("div");
        d.append(el("span", "", label), el("b", "", value));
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

  /* Shared pieces */
  function segmented(box, options, isOn, onPick) {
    box.replaceChildren(...options.map(([value, label]) => {
      const b = el("button", "", label);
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
    const label = el("span", "label");
    label.append(el("span", "rank", rank), el("span", "tag", tag));
    if (name) label.append(el("span", "name", name));
    const track = el("span", "track");
    for (const s of segments) {
      const i = el("i", s.cls);
      i.style.width = s.pct + "%";
      track.append(i);
    }
    r.append(label, track, el("span", "value", value));
    return r;
  }
  function allianceRows(box, list, describe) {
    const max = Math.max(...list.map(a => a.power));
    box.replaceChildren(...list.map((a, i) => {
      const own = a.tag === data.highlightTag;
      const r = row("div", i + 1, `[${a.tag}]`, describe(a), short(a.power),
        [{ cls: own ? "own" : "", pct: a.power / max * 100 }]);
      r.tabIndex = 0;
      r.setAttribute("role", "img");
      r.setAttribute("aria-label", `${i + 1}. ${a.name}, ${describe(a)}, power ${full(a.power)}`);
      attachTip(r, `[${a.tag}] ${a.name}`, [["Power", full(a.power)], ...(a.server ? [["Server", a.server]] : [])]);
      return r;
    }));
  }

  /* Sections */
  function drawCompare() {
    const max = Math.max(...servers.map(s => sum(s.alliances.slice(0, TIERS.at(-1)))));
    $("compare-note").textContent =
      `Combined power of each server’s top ${metric} alliances, strongest server first. Select a server to see its alliances.`;
    $("compare").replaceChildren(...rankedBy(metric).map((s, i) => {
      const cuts = TIERS.map((to, i) => [TIERS[i - 1] ?? 0, to]);
      const segs = cuts.map(([from, to], t) => ({
        cls: `t${t + 1}${to > metric ? " off" : ""}`,
        pct: sum(s.alliances.slice(from, to)) / max * 100
      })).filter(x => x.pct > 0);
      const r = row("button", i + 1, label(s), s === home ? OWN : "", short(s.top[metric]), segs);
      r.type = "button";
      r.setAttribute("aria-label", `${label(s)}, top ${metric} power ${short(s.top[metric])}. Show alliances`);
      attachTip(r, label(s), TIERS.map(n => [`Top ${n}`, s.top[n] == null ? "n/a" : full(s.top[n])]));
      r.addEventListener("click", () => {
        select(s);
        tip.hidden = true;
        const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
        $("h-server").closest("section").scrollIntoView({ behavior: calm ? "auto" : "smooth" });
      });
      return r;
    }));
  }
  function drawKey() {
    $("key").replaceChildren(...rankedBy(10).map(s => {
      const tr = el("tr");
      const th = el("th", "", label(s));
      th.scope = "row";
      const lead = s.alliances[0];
      tr.append(th, ...TIERS.map(n => el("td", "", short(s.top[n]))),
        el("td", "", lead ? `[${lead.tag}] ${short(lead.power)}` : "n/a"),
        el("td", "", s.top[10] ? Math.round(s.top[3] / s.top[10] * 100) + "%" : "n/a"),
        el("td", "", day(s.captured)));
      return tr;
    }));
  }
  function drawServer() {
    const s = selected;
    $("h-server").textContent = label(s);
    $("tiles").replaceChildren(...TIERS.map(n => {
      const d = el("div");
      const known = servers.filter(x => x.top[n] != null).length;
      d.append(el("dt", "", `Top ${n} power`), el("dd", "big", short(s.top[n])),
        el("dd", "small", s.top[n] == null
          ? `Only ${s.alliances.length} alliances captured`
          : `${ordinal(rankedBy(n).indexOf(s) + 1)} of ${known} servers`));
      return d;
    }));
    allianceRows($("server"), s.alliances, a => a.name);
  }
  function drawPicker() {
    segmented($("picker"), servers.map(s => [s, label(s)]).sort((a, b) => a[0].id - b[0].id), s => s === selected, s => { selected = s; drawServer(); });
  }
  function select(s) { selected = s; drawPicker(); drawServer(); }

  const everyone = servers.flatMap(s => s.alliances.map(a => ({ ...a, server: label(s) })))
    .sort((a, b) => b.power - a.power);
  const dates = servers.map(s => s.captured).sort();
  const span = dates[0] === dates.at(-1) ? day(dates[0]) : `${day(dates[0])} to ${day(dates.at(-1))}`;
  $("coverage").textContent = `${servers.length} servers, ${everyone.length} alliances. Screenshots from ${span}.`;
  $("sample-banner").hidden = !data.isSample;
  $("legend").replaceChildren(...TIER_LABELS.map((t, i) => {
    const li = el("li");
    li.append(el("i", `t${i + 1}`), t);
    return li;
  }));

  segmented($("metric"), TIERS.map(n => [n, "Top " + n]), n => n === metric, n => { metric = n; drawCompare(); });
  drawCompare();
  drawKey();
  select(selected);
  $("all-note").textContent = `The ${Math.min(20, everyone.length)} most powerful alliances we have data for. ${OWN} is marked in orange wherever it appears.`;
  allianceRows($("all"), everyone.slice(0, 20), a => a.server);
})();
