import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const html = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
const script = html.match(/<script>\s*([\s\S]+?)<\/script>/)[1];

function openPage(href) {
  const stack = [new URL(href)];
  let index = 0;
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) elements.set(id, {
      style: {}, focus() {}, addEventListener(event, callback) { this[event] = callback; },
    });
    return elements.get(id);
  }
  const window = Object.assign(element("window"), {
    location: stack[0],
    scrollTo() {},
    history: {
      pushState(state, title, url) {
        stack.splice(++index, Infinity, new URL(url));
        window.location = stack[index];
      },
    },
  });
  runInNewContext(script, {
    document: { getElementById: element }, window, URL, URLSearchParams,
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
    ["百复佳", "Rt-PA", "T45.6"],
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
