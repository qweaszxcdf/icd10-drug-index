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
