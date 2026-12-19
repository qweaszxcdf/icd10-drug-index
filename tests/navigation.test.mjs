import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
const script = html.match(/<script>\s*([\s\S]+?)<\/script>/)[1];

function openPage(href, mocks = {}) {
  const stack = [new URL(href)];
  let index = 0;
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      style: {}, focus() {}, showModal() { this.open = true; }, close() { this.open = false; }, addEventListener(event, callback) { this[event] = callback; },
    });
    return elements.get(id);
  }
  const window = Object.assign(element("window"), {
    location: stack[0],
    setTimeout: mocks.setTimeout, clearTimeout: mocks.clearTimeout,
    scrollTo() {},
    history: {
      pushState(state, title, url) {
        stack.splice(++index, Infinity, new URL(url));
        window.location = stack[index];
      },
    },
  });
  runInNewContext(script, {
    document: { getElementById: element }, window, URL, URLSearchParams, fetch: mocks.fetch,
    console: { error(error) { throw error; } },
  });
  return {
    stack, element,
    get url() { return window.location; },
    get summary() { return element("meta").textContent; },
    get query() { return element("q").value; },
    move(delta) {
      const length = stack.length;
      window.location = stack[index += delta];
      window.popstate();
      assert.equal(stack.length, length);
    },
    follow(pattern) {
      const match = element("results").innerHTML.match(pattern);
      assert.ok(match, "expected a rendered record link");
      const focusPosition = match[1];
      element("results").click({ target: { closest(selector) {
        return selector === "[data-focus-position]" ? { dataset: { focusPosition } } : null;
      } } });
      assert.match(element("results").innerHTML, new RegExp('data-feedback-position="' + focusPosition + '"'));
    },
  };
}

test("drug searches, exact child, parent and clear can be traversed in both directions", () => {
  const page = openPage("https://index.invalid/?src=link#results");
  const input = page.element("q");
  input.value = "阿司匹林";
  input.keydown({ key: "Enter", isComposing: true });
  assert.equal(page.stack.length, 1);
  input.keydown({ key: "Enter", preventDefault() {} });
  page.element("search").click();
  assert.equal(page.stack.length, 2);
  assert.equal(page.url.searchParams.get("q"), "阿司匹林");
  assert.equal(page.url.searchParams.get("src"), "link");
  assert.equal(page.url.hash, "#results");
  const search = page.element("results").innerHTML;
  page.follow(/class="child-main"\s+type="button"\s+data-focus-position="(\d+)"/);
  const child = page.url.href;
  assert.equal(openPage(child).summary, "已精准定位到 1 条记录");
  page.follow(/class="crumb"\s+type="button"\s+data-focus-position="(\d+)"/);
  const parent = page.query;
  page.element("clear").click();
  assert.equal(page.url.search, "?src=link");
  assert.equal(page.element("results").innerHTML, "");
  page.move(-1);
  assert.equal(page.query, parent);
  page.move(-1);
  assert.equal(page.url.href, child);
  assert.equal(page.summary, "已精准定位到 1 条记录");
  page.move(-1);
  assert.equal(page.element("results").innerHTML, search);
  page.move(-1);
  assert.equal(page.query, "");
  page.move(1);
  assert.equal(page.query, "阿司匹林");
  page.move(1);
  assert.equal(page.url.href, child);
});

test("see links restore the original search; malformed or stale positions fall back to search", () => {
  for (const url of ["https://index.invalid/?q=Brunswick", "file:///tmp/index.html?q=Brunswick"]) {
    const page = openPage(url);
    page.follow(/class="crumb see-link".*?data-focus-position="(\d+)"/);
    assert.equal(page.summary, "已精准定位到 1 条记录");
    const target = page.query;
    assert.equal(openPage(page.url.href).query, target);
    page.move(-1);
    assert.equal(page.query, "Brunswick");
    page.move(1);
    assert.equal(page.query, target);
    page.move(-1);
    page.element("q").value = "Formalin X67.-";
    page.element("search").click();
    assert.equal(page.stack.length, 2);
    assert.match(page.element("results").innerHTML, /code=X67\.8/);
  }
  for (const focus of ["0", "-1", "bad", "9999999"]) {
    const page = openPage("https://index.invalid/?q=Brunswick&focus=" + focus);
    assert.match(page.summary, /找到 1 条/);
  }
});

test("source-verified English aliases and thorium spelling resolve in the built search", () => {
  const cases = [
    ["Oxycodone", "羟考酮", ["T40.2", "X42.-", "X62.-", "Y12.-", "Y45.0"]],
    ["Hydroxyurea", "羟基脲", ["T45.1", "X44.-", "X64.-", "Y14.-", "Y43.3"]],
    ["二氧化钍混悬液", "Thorium dioxide suspension", ["T50.8", "X44.-", "X64.-", "Y14.-", "Y57.5"]],
  ];
  for (const [query, heading, codes] of cases) {
    const page = openPage("https://index.invalid/?q=" + encodeURIComponent(query));
    assert.match(page.summary, /找到 1 条/);
    const markup = page.element("results").innerHTML;
    assert(markup.includes(heading));
    for (const code of codes) assert(markup.includes(code), code);
  }
});

test("restored print continuations and synonyms are searchable in the built index", () => {
  for (const [query, heading, code] of [
    ["Cerous oxalate", "草酸铈", "T45.0"],
    ["Intestinal motility control drug", "肠蠕动调节药", "T47.6"],
    ["Hydroxyamfetamine", "羟苯丙胺", "T49.5"],
    ["Dibromopropamidine isethionate", "羟乙磺酸双溴丙脒", "T49.0"],
    ["Nightshade deadly solanum", "茄属植物", "T62.2"],
    ["Cefalotin", "头孢噻吩", "T36.1"],
    ["Dialysis solution intraperitoneal", "透析溶液", "T50.3"],
    ["长春地辛 抗肿瘤药", "Vindesine", "T45.1"],
    ["长春西丁 脑血管扩张药", "Vinpocetine", "T46.7"],
    ["百灵佳 纤维蛋白酶原激活剂", "Rt-PA", "T45.6"],
    ["乌洛托品 孟德立胺", "Methenamine", "T37.8"],
    ["甲基聚硅氧烷 消泡药", "Methylpolysiloxane", "T47.1"],
    ["澳洲莨菪碱 抗震颤麻痹药", "Tigloidine", "T44.3"],
    ["头孢立新 抗生素", "Cefalexin", "T36.1"],
  ]) {
    const markup = openPage("https://index.invalid/?q=" + encodeURIComponent(query)).element("results").innerHTML;
    assert(markup.includes(heading), query);
    assert(markup.includes(code), query + " " + code);
  }
});

test("restored print continuations resolve to original codes in the built search", () => {
  for (const [query, heading, code] of [
    ["Desmethylimipramine", "地昔帕明", "T43.0"],
    ["Iodine 125", "125", "T50.8"],
    ["Iodine 131", "131", "Y57.6"],
    ["Dibromomannitol", "二溴甘露醇", "T45.1"],
    ["Folinic acid", "甲酰四氢叶酸", "T45.8"],
    ["Octatropine methylbromide", "甲溴辛托品", "T44.3"],
    ["Acetaminophen Paracetamol", "对乙酰氨基酚", "T39.1"],
    ["Parachlorophenol camphorated", "对氯酚", "T49.0"],
    ["Grain alcohol", "酒精", "T51.0"],
  ]) {
    const markup = openPage("https://index.invalid/?q=" + encodeURIComponent(query)).element("results").innerHTML;
    assert(markup.includes(heading), query);
    assert(markup.includes(code), query + " " + code);
  }
});

test("drug cards show only the printed page, not the source PDF page", () => {
  for (const [query, printed, pdf] of [["石炭酸", 1671, 1679], ["碘131", 1589, 1597]]) {
    const page = openPage("https://index.invalid/?q=" + encodeURIComponent(query));
    const html = page.element("results").innerHTML;
    assert.equal(html.match(/<div class="page">([^<]*)<\/div>/u)?.[1].trim(), `页${printed}`);
    assert.doesNotMatch(html, /PDF 第/u);
    assert.ok(!html.includes(`页${pdf}`));
  }
  const added = openPage("https://index.invalid/?q=Gammahydroxybutyric+acid");
  assert.doesNotMatch(added.element("results").innerHTML, /页\d+|第\s*\d+\s*页|原书|PDF 第/u);
});

test("filtering a specific iodine isotope by code cannot broaden its results", () => {
  const open = phrase => openPage("https://index.invalid/?q=" + encodeURIComponent(phrase));
  for (const isotope of ["125", "131"]) {
    for (const query of [`碘${isotope} T50.8`, `Ｔ５０．８　碘 － ${isotope}`, `Iodine − ${isotope} X44.- / X64.-`,
      `碘 -${isotope}　Ｙ５７．６`, `T50.8 碘 ${isotope}`]) {
      const page = open(query);
      assert.equal(page.summary, "找到 1 条", query);
      const result = page.element("results").innerHTML;
      assert.match(result, /Iodine|碘\(抗菌剂/u);
      assert.doesNotMatch(result, /Iodocholesterol|human serum albumin/u);
    }
    assert.equal(open(`碘${isotope} Y57.5`).summary, "找到 0 条");
  }
  assert.match(open("碘 胆甾醇 131 T50.8").element("results").innerHTML, /Iodocholesterol/u);
});

test("feedback preserves its source URL and draft across history traversal", async () => {
  const requests = [];
  const page = openPage("https://index.invalid/?q=Brunswick", {
    fetch: async (_, options) => {
      requests.push(JSON.parse(options.body));
      return { ok: false, json: async () => ({ error: "retry" }) };
    },
  });
  const { element } = page;
  function openFirstRecord() {
    const [, feedbackPosition] = element("results").innerHTML.match(/data-feedback-position="(\d+)"/);
    element("results").click({ target: {
      closest: selector => selector === "[data-feedback-position]" ? { dataset: { feedbackPosition } } : null,
    } });
  }
  const from = page.url.href;
  element("q").value = "阿司匹林";
  element("search").click();
  const to = page.url.href;
  openFirstRecord();
  element("feedback-message").value = "阿司匹林问题";
  page.move(-1);
  assert.equal(page.url.href, from);
  assert.equal(element("feedback-dialog").open, true);
  assert.equal(element("feedback-message").value, "阿司匹林问题");
  await element("feedback-form").submit({ preventDefault() {} });
  assert.match(requests[0].record.name_zh, /阿司匹林/);
  assert.equal(requests[0].url, to);
  element("feedback-cancel").click();
  openFirstRecord();
  element("feedback-message").value = "Brunswick 问题";
  page.move(1);
  assert.equal(page.url.href, to);
  await element("feedback-form").submit({ preventDefault() {} });
  assert.match(requests[1].record.name_en, /Brunswick/i);
  assert.equal(requests[1].url, from);
});

test("late feedback replies cannot affect a reopened dialog, even on the same row", async () => {
  const requests = [], timers = new Map();
  const { element } = openPage("https://index.invalid/?q=aspirin", {
    fetch: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    setTimeout(callback) { timers.set(callback, callback); return callback; },
    clearTimeout(callback) { timers.delete(callback); },
  });
  const open = position => element("results").click({ target: {
    closest: selector => selector === "[data-feedback-position]" ? { dataset: { feedbackPosition: position } } : null,
  } });
  const submit = () => element("feedback-form").submit({ preventDefault() {} });
  const dialog = element("feedback-dialog"), status = element("feedback-status"), button = element("feedback-submit");
  for (const [position, success] of [[1, true], [0, false]]) {
    open(0);
    const first = submit();
    if (success) element("feedback-cancel").click();
    else dialog.cancel({ preventDefault() {} });
    open(position);
    element("feedback-message").value = "new draft";
    const second = submit();
    const stale = requests.shift();
    if (success) stale.resolve({ ok: true, json: async () => ({ ok: true, id: 1 }) });
    else stale.reject(new Error("old failure"));
    await first;
    assert.equal(status.textContent, "正在提交……");
    assert.equal(button.disabled, true);
    assert.equal(timers.size, 0);
    assert.equal(dialog.open, true);
    assert.equal(element("feedback-message").value, "new draft");
    requests.shift().reject(new Error("current failure"));
    await second;
    assert.equal(status.textContent, "current failure");
    assert.equal(button.disabled, false);
    element("feedback-close").click();
  }
  open(0);
  const last = submit();
  requests.shift().resolve({ ok: true, json: async () => ({ ok: true, id: 7 }) });
  await last;
  assert.equal(status.textContent, "反馈已提交，编号 7");
  assert.equal(timers.size, 1);
  for (const callback of timers.values()) callback();
  assert.equal(dialog.open, false);
});

test("drug names, ancestry and code groups coexist in one WHO effective period", () => {
  const page = openPage("https://index.invalid/");
  const search = (query, count) => {
    page.element("q").value = query;
    page.element("search").click();
    assert.equal(page.summary, `找到 ${count} 条`, query);
    return page.element("results").innerHTML;
  };

  // The original medicinal entry became nonmedicinal in 2013. Its external
  // codes changed in 2013 and 2019; the medicinal child dates from 2013.
  search("氦(药用)", 1);
  search("氦(药用) T48.7 Y55.7", 1);
  search("氦(非药用) T59.8 X44.-", 0);
  search("氦(药用) T48.7 X44.- X64.- Y14.- Y55.7", 1);
  const history = search("氦(非药用) T59.8 X47.- X67.- Y17.-", 1);
  for (const value of ["X47", "X67", "Y17"]) {
    assert.ok(history.includes('historical-code-link" href="https://icd10.pages.dev/?code=' + value + '"'));
    assert.ok(history.includes('href="https://icd10.pages.dev/?code=' + value + '.8"'));
  }
  assert.equal((history.match(/datetime="2013-01"/gu) || []).length, 8);
  assert.equal((history.match(/datetime="2019-01"/gu) || []).length, 3);
  search("Helium (nonmedicinal) T59.8 X47.- X67.8", 0);
  search("氦(药用) X47.-", 0);
  search("氦(非药用) T59.8 X47.8 X67.8 Y17.8", 1);
  search("氦(非药用) T59.8 X47.8", 1);
  search("福尔马林(蒸气) X47.-", 1);
  search("氦(药用) T59.8", 0);
  search("Helium (medicinal) X47.8", 0);
  search("氦(药用) 非药用", 0);
  search("氦(非药用) T59.8 X44.- X67.8", 0);
  search("Pesticide (dust) T60.2", 0);
  const descendant = search("氦(非药用) T48.7", 1);
  assert.match(descendant, /class="breadcrumb"/u);
  assert.match(descendant, /code=T48\.7/u);
  assert.doesNotMatch(descendant, /code=T59\.8/u);
});

test("anti-D established search alias still finds its single printed row", () => {
  const search = query => openPage("https://index.invalid/?q=" + encodeURIComponent(query));
  for (const query of ["抗D免疫球蛋白", "抗Ｄ免疫球蛋白 T50.9 Y59.3", "抗(人)免疫球蛋白D"]) {
    const result = search(query);
    assert.equal(result.summary, "找到 1 条");
    assert.match(result.element("results").innerHTML, /抗\(人\)免疫球蛋白D/u);
  }
  assert.equal(search("抗Ｄ免疫球蛋白 T50.8").summary, "找到 0 条");
});

test("normalized vitamin and isotope digits highlight the printed glyphs in the built page", () => {
  for (const [query, glyph] of [
    ["VitaminB12", "B₁₂"], ["Vitamin B₁₂", "B₁₂"], ["Vitamin Ｂ１２", "B₁₂"],
    ["Xenon133", "¹³³"], ["氙-127", "¹²⁷"], ["H2受体阻滞药", "H₂受体阻滞药"],
  ]) {
    const page = openPage("https://index.invalid/?q=" + encodeURIComponent(query));
    const html = page.element("results").innerHTML;
    assert.ok(html.includes("<mark>" + glyph + "</mark>"), query);
    assert.doesNotMatch(html, /<mark>[^<]*<mark>/);
  }
});

test("typographical category dashes and a space after the dot preserve code searches", () => {
  const search = query => openPage("https://index.invalid/?q=" + encodeURIComponent(query));
  const baseline = search("Formalin X47.- / X67.-");
  assert.match(baseline.summary, /找到 1 条/);
  for (const suffix of ["X47.− / X67.–", "X47. — / X67.‐", "Ｘ４７． － / Ｘ６７．‑", "X47. - / X67. -", "X47.−+X67.–"]) {
    const page = search("Formalin " + suffix);
    assert.equal(page.summary, baseline.summary);
    assert.equal(page.element("results").innerHTML, baseline.element("results").innerHTML);
  }
  const category = search("X47.-");
  assert.match(category.summary, /找到 \d+ 条/);
  assert.equal(search("X47.−").summary, category.summary);
  for (const query of ["Formalin X44.− / X67.–", "Formalin X47.–1", "Formalin Q47.−", "氦(非药用) T59.8 X44.− X64.− Y14.−"]) {
    assert.match(search(query).summary, /找到 0 条/, query);
  }
});

test("smart apostrophes find and highlight printed English names without changing their code matches", () => {
  const search = query => openPage("https://index.invalid/?q=" + encodeURIComponent(query));
  for (const [stem, rest, code, count] of [
    ["Dakin", "solution", "T49.0", 1],
    ["Hartmann", "solution", "T50.3", 2],
    ["Scheele", "green", "T57.0", 3],
  ]) {
    const canonical = search(stem + "'s " + rest + " " + code);
    assert.equal(canonical.summary, "找到 " + count + " 条");
    assert.ok(canonical.element("results").innerHTML.includes("<mark>" + stem + "&#039;s</mark>"));
    for (const apostrophe of ["’", "‘", "＇"]) {
      const alternate = search(stem + apostrophe + "s " + rest + " " + code);
      assert.equal(alternate.summary, canonical.summary);
      assert.equal(alternate.element("results").innerHTML, canonical.element("results").innerHTML);
    }
  }
  assert.equal(search("Dakin’s solution T50.3").summary, "找到 0 条");
  assert.equal(search("Dakins solution").summary, "找到 0 条");
  assert.equal(search("氦(非药用) T59.8 X47.− X67.8").summary, "找到 0 条");
});

test("highlight pasted fullwidth qualifiers while keeping the printed glyphs", () => {
  const printed = "苯甲醇（局部抗菌药，防腐剂，局麻药）（非药用的）";
  for (const q of [printed, printed.normalize("NFKC")]) {
    const tab = openPage("https://index.invalid/?q=" + encodeURIComponent(q));
    assert.match(tab.summary, /找到 [1-9]/);
    assert.ok(tab.element("results").innerHTML.includes("<mark>" + printed + "</mark>"));
  }
});
