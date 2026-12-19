import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { runInNewContext } from "node:vm";

const entry = await readFile(new URL("../dist/index.html", import.meta.url), "utf8");
const script = entry.match(/<script>\s*([\s\S]+?)<\/script>/u)[1];

function open(query = "", inline = script, url = "https://index.invalid/?" + new URLSearchParams({ q: query })) {
  const elements = new Map();
  const el = (id) => elements.get(id) ?? elements.set(id, {
    value: "", style: {}, focus() {}, addEventListener(name, listener) { this[name] = listener; },
  }).get(id);
  const context = {
    document: { getElementById: el }, URL, URLSearchParams, console,
    location: new URL(url), scrollTo() {},
  };
  const history = { pushState(_state, _title, href) {
    context.location = new URL(href);
    context.window.location = context.location;
  } };
  context.history = history;
  context.window = { location: context.location, history, scrollTo() {}, addEventListener() {} };
  runInNewContext(inline, context);
  return {
    html: () => el("results").innerHTML,
    count: () => el("meta").textContent,
    url: () => new URL(context.location.href),
    click(position, attr) {
      const key = attr === "data-pos" ? "pos" : "focusPosition";
      el("results").click({ target: {
        closest(selector) { return selector === "[" + attr + "]" ? { dataset: { [key]: String(position) } } : null; },
      } });
    },
  };
}

test("p1565 standardized names and source spelling aliases find one precise drug", async () => {
  const compile = (...args) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], {
    cwd: new URL("../", import.meta.url),
  });
  const read = async () => (await readFile(new URL("../dist/index.html", import.meta.url), "utf8"))
    .match(/<script>\s*([\s\S]+?)<\/script>/u)[1];
  let original;
  try {
    compile("--original");
    original = await read();
  } finally {
    compile();
  }
  for (const js of [original, script]) {
    for (const [queries, label, name, code] of [
      [["2甲4氯丙酸", "2-甲-4氯丙酸", "2-甲-4-氯丙酸"], "2甲4氯丙酸", "Mecoprop", "T60.3"],
      [["2-甲氧基乙醇", "2-甲氧乙醇"], "2-甲氧基乙醇", "2-Methoxyethanol", "T52.3"],
      [["丁基羟基茴香醚", "BHA"], "丁基羟基茴香醚", "BHA", "T50.9"],
    ]) {
      for (const query of queries) {
        const app = open(query + " " + code, js);
        assert.equal(app.count(), "找到 1 条", query);
        const html = app.html().replace(/<\/?mark>/gu, "");
        assert.ok(html.includes(label) && html.includes(name) && html.includes("code=" + code), query);
      }
    }
    assert.equal(open("2-甲-4氯丙酸 T52.3", js).count(), "找到 0 条");
    assert.equal(open("2-甲氧基乙醇 T50.9", js).count(), "找到 0 条");
  }
});

test("drug search width-folds, treats B12 as text and ranks assigned category codes over prefixes", () => {
  assert.equal(open("Ｘ４６").html(), open("X46").html());
  assert.match(open("X46").html().split("</article>", 1)[0], /refrigerant/u);
  assert.equal(open("钴胺素［钴维生素］").count(), open("钴胺素[钴维生素]").count());
  assert.match(open("B12").html(), /氰钴胺/u);
  assert.doesNotMatch(open("Formalin X47.- X67.8").html(), /<article/u);
  assert.match(open("Formalin X47.- X67.-").html(), /Formalin/u);
  assert.match(open("Formalin X47.8 X67.8").html(), /Formalin/u);
  assert.match(open("Formalin X47.-").html(), /historical-code-link" href="[^"]*code=X47"/u);
});

test("new drug focus survives moved duplicate-name rows; ambiguous old positions do not guess", () => {
  const records = [
    { index: 0, name_zh: "第一父项", name_en: "First branch", page: 1, level: 0, parent: null, children: [1] },
    { index: 1, name_zh: "同名", name_en: "Same", page: 1, level: 1, parent: 0, children: [], poisoning_chapter19: "T36.0" },
    { index: 2, name_zh: "第二父项", name_en: "Second branch", page: 2, level: 0, parent: null, children: [3] },
    { index: 3, name_zh: "同名", name_en: "Same", page: 2, level: 1, parent: 2, children: [], poisoning_chapter19: "T37.0" },
  ];
  const fixture = script.replace(/const DATA = \[.*\];/u, "const DATA = " + JSON.stringify(records) + ";");
  const exact = open("第一父项", fixture);
  exact.click(1, "data-focus-position");
  assert.match(exact.count(), /精准定位/u);
  assert.ok(exact.url().searchParams.get("entry"));
  const stale = exact.url();
  stale.searchParams.set("focus", "3");
  const restored = open("", fixture, stale);
  assert.match(restored.count(), /精准定位/u);
  assert.match(restored.html(), /code=T36\.0/u);
  assert.doesNotMatch(restored.html(), /code=T37\.0/u);
  stale.searchParams.delete("entry");
  assert.match(open("", fixture, stale).count(), /找到 2 条/u);
});

test("Chinese reference fallbacks reach the same target as the English source links", () => {
  for (const [query, chinese, english, target] of [
    ["石炭酸", "苯酚", "Phenol", "苯酚[酚]"],
    ["凝胶", "凡士林油", "Petrolatum", "凡士林油[矿脂]"],
    ["二甲亚砜", "二甲基, 亚砜", "Dimethyl, sulfoxide", "亚砜(非药用的)"],
    ["氯乙烷", "乙基, 氯", "Ethyl, chloride", "氯(乙烷)(麻醉用)"],
  ]) {
    const tab = open(query);
    const links = [...tab.html().matchAll(/class="crumb see-link" type="button" data-focus-position="(\d+)">([^<]+)<\/button>/gu)];
    const cn = links.find((match) => match[2] === chinese);
    const en = links.find((match) => match[2] === english);
    assert.ok(cn, chinese);
    assert.equal(cn[1], en?.[1]);
    tab.click(Number(cn[1]), "data-focus-position");
    assert.ok(tab.html().includes(target), target);
  }
});

test("drug path searches match one line of ancestry without merging sibling branches", () => {
  for (const phrase of ["吖啶 蒸气", "Acridine vapor", "Acridine T59.8"]) {
    const tab = open(phrase);
    assert.match(tab.count(), /找到 1 条/u, phrase);
    assert.match(tab.html(), /code=T59\.8/u);
  }
  assert.match(open("Alcohol methyl T51.1").html(), /甲\(醇\)/u);
  assert.match(open("Acridine Ofloxacin").count(), /找到 0 条/u);
  assert.match(open("Dimethyl sulfate sulfoxide").count(), /找到 0 条/u);
});


test("Chinese-only carbolic cross-reference and 2016 codes are explicitly distinguished", () => {
  const card = open("Carbolic acid").html();
  assert.match(card, /版次差异：中文版第 1671 页仅作转见，五栏空白/u);
  assert.match(card, /WHO 英文第 5 版（2016）/u);
  assert.match(card, /code=T54\.0/u);
  assert.doesNotMatch(card, /<time class="who-date"/u);
});

test("compact iodine isotope queries select the same record as spaced forms", () => {
  for (const n of [125, 131]) {
    for (const [prefix, separator] of [["碘", ""], ["碘", "-"], ["iodine", "-"]]) {
      const tab = open(prefix + separator + n);
      assert.match(tab.count(), /找到 1 条/u);
      assert.equal(tab.html(), open(prefix + " " + n).html());
      assert.match(tab.html(), /code=T50\.8/u);
    }
  }
  assert.doesNotMatch(open("iodine-132").html(), /code=T50\.8/u);
});

test("guarded Chinese and English references target the same exact records", () => {
  const rows = JSON.parse(script.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
  for (const [query, page, en, label] of [
    ["salt-see Fluoride(s)", 1610, "Fluoride (nonmedicinal) (pesticide)(sodium) NEC", "氟化物"],
    ["soda - see also Sodium, hypochlorite", 1655, "hypochlorite (bleach) NEC", "钠，次氯酸"],
  ]) {
    const tab = open(query);
    const target = rows.find(r => r.page === page && r.name_en === en);
    const links = [...tab.html().matchAll(/class="crumb see-link" type="button" data-focus-position="(\d+)">([\s\S]*?)<\/button>/gu)]
      .map(m => [Number(m[1]), m[2].replace(/<[^>]+>/gu, "")]);
    assert(links.some(([id, text]) => id === target.index && text === label), query);
    assert.equal(links.filter(([id]) => id === target.index).length, 2, query);
    tab.click(target.index, "data-focus-position");
    assert.match(tab.count(), /精准定位/u);
  }
});

test("both builds accept isotope dash spacing and minus signs without broadening the rule", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline) => {
    for (const [mass, raised, wide] of [["125", "¹²⁵", "１２５"], ["131", "¹³¹", "１３１"]]) {
      const plain = open("碘 " + mass, inline);
      assert.equal(plain.count(), "找到 1 条");
      assert.match(plain.html(), /code=Y57\.6/u);
      for (const phrase of [raised + "碘", mass + " 碘", "Ｔ５０．８　" + wide + "－碘",
        raised + "I Y57.6", "I-" + mass, mass + " − Iodine X44.- / X64.-"]) {
        const tab = open(phrase, inline);
        assert.equal(tab.count(), "找到 1 条", phrase);
        assert.match(tab.html(), /页1589/u, phrase);
        assert.match(tab.html(), /code=Y57\.6/u, phrase);
        assert.equal(tab.html().match(/data-feedback-position="\d+"/u)?.[0],
          plain.html().match(/data-feedback-position="\d+"/u)?.[0], phrase);
      }
      assert.equal(open(raised + "碘 Y57.5", inline).count(), "找到 0 条");
    }
    for (const phrase of ["乙碘油(¹³¹碘)(诊断用药) Y57.5", "Ethiodized oil (¹³¹I) Y57.5", "乙碘油 131碘"]) {
      const tab = open(phrase, inline);
      assert.equal(tab.count(), "找到 1 条", phrase);
      assert.match(tab.html(), /页1696/u, phrase);
      assert.match(tab.html(), /code=Y57\.5/u, phrase);
    }
    for (const n of [125, 131]) {
      for (const [prefix, separator] of [["碘", "−"], ["Iodine", " - "], ["碘", " -"], ["碘", "- "]]) {
        const phrase = prefix + separator + n;
        const actual = open(phrase, inline);
        assert.match(actual.count(), /找到 1 条/u, phrase);
        assert.equal(actual.html(), open(prefix + " " + n, inline).html(), phrase);
        assert.match(actual.html(), /code=T50\.8/u);
      }
    }
    for (const phrase of ["氙", "Xenon", "¹²⁷氙", "133Xe", "Xe-127", "氙１３３", "Xenon − 133 T50.8", "127-Xe"]) {
      const actual = open(phrase, inline);
      // Bare Xenon also matches Mexenone under the normal substring search.
      assert.equal(actual.count(), phrase === "Xenon" ? "找到 2 条" : "找到 1 条", phrase);
      assert.match(actual.html(), /code=T50\.8/u, phrase);
      assert.doesNotMatch(actual.html(), /显效药/u, phrase);
    }
    for (const phrase of ["碘 − 132", "iodine--125", "sodium − 125", "iodine − 1250",
      "Xe-131", "氙1270", "Xenon--133", "显效药 T50.8", "133Xe Y57.5"]) {
      assert.match(open(phrase, inline).count(), /找到 0 条/u, phrase);
    }
  };
  check(script);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1]);
  } finally { build(); }
});

test("both builds link anesthetic NEC to the distinct uncoded anesthesia root", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline) => {
    const rows = JSON.parse(inline.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
    const target = rows.find(r => r.page === 1649 && r.name_en === "Anesthesia" && r.name_zh === "麻醉");
    const source = rows.find(r => r.page === 1649 && r.name_en === "Anesthetic NEC (see also Anesthesia)");
    assert.equal(target.poisoning_chapter19, "");
    assert.equal(target.parent, null);
    assert.notEqual(source.index, target.index);
    assert.equal(source.name_zh, "麻醉药 NEC (另见 麻醉)");
    assert.deepEqual([source.poisoning_chapter19, source.accidental, source.intentional_self_harm,
      source.undetermined_intent, source.treatment_adverse_effect], ["T41.4", "X44.-", "X64.-", "Y14.-", "Y48.4"]);
    const tab = open("Anesthetic NEC", inline);
    const links = [...tab.html().matchAll(/class="crumb see-link" type="button" data-focus-position="(\d+)">([\s\S]*?)<\/button>/gu)]
      .map(m => [Number(m[1]), m[2].replace(/<[^>]+>/gu, "")]);
    assert.deepEqual(links.filter(([id]) => id === target.index).map(([, text]) => text), ["麻醉", "Anesthesia"]);
    tab.click(target.index, "data-focus-position");
    assert.match(tab.count(), /精准定位/u);
  };
  check(script);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1]);
  } finally { build(); }
});

test("both builds keep fumes cross-references as siblings and link only the concrete metal target", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline) => {
    const rows = JSON.parse(inline.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
    const fumes = rows.find(r => r.page === 1699 && r.name_en === "Fumes (from)");
    const target = rows.find(r => r.page === 1630 && r.name_en === "Metals (heavy)(nonmedicinal)");
    assert.equal(target.poisoning_chapter19, "T56.9");
    assert.deepEqual(fumes.children.map(i => rows[i].name_en), [
      "carbon monoxide", "corrosive NEC", "coke (in domestic stoves, fireplaces)",
      "metal - see Metals, or the specified metal", "charcoal (domestic use)", "lead - see Lead",
      "specified source NEC", "ether - see Ether",
    ]);
    for (const r of fumes.children.map(i => rows[i])) {
      assert.equal(r.parent, fumes.index);
      assert.equal(r.level, 1);
      assert.equal(r.children.length, 0);
    }
    const tab = open("Fumes (from)", inline);
    const markup = tab.html();
    for (const [label, trailing] of [["金属", "，或特指的金属"], ["Metals", ", or the specified metal"]]) {
      assert(markup.includes('data-focus-position="' + target.index + '">' + label + "</span>" + trailing), label);
    }
    tab.click(target.index, "data-focus-position");
    assert.match(tab.count(), /精准定位/u);
    assert.match(tab.html(), /code=T56\.9/u);
  };
  check(script);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1]);
  } finally { build(); }
});

test("restored p1658 source branches and WHO gas fields survive both builds", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline, amended) => {
    const rows = JSON.parse(inline.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
    const parent = rows.find(r => r.page === 1666 && r.name_en === "Prostaglandin (I2)");
    assert.deepEqual(parent.children.map(i => {
      const r = rows[i];
      assert.equal(r.parent, parent.index);
      return [r.name_zh, r.name_en, r.poisoning_chapter19, r.accidental, r.intentional_self_harm, r.undetermined_intent, r.treatment_adverse_effect];
    }), [["E1", "E1", "T46.7", "X44.-", "X64.-", "Y14.-", "Y52.7"],
      ["E2", "E2", "T48.0", "X44.-", "X64.-", "Y14.-", "Y55.0"],
      ["F2α", "F2alpha", "T48.0", "X44.-", "X64.-", "Y14.-", "Y55.0"]]);
    const gas = rows.find(r => r.page === 1666 && r.name_en === "from wood or coal-burning stove or fireplace");
    assert.equal(gas.name_zh, "用木柴或煤燃烧的火炉或壁炉产生的");
    assert.equal(gas.poisoning_chapter19, "T58");
    assert.equal(gas.accidental, amended ? "X47.2" : "X47.-");
    assert.equal(gas.who?.date, amended ? "2019-01" : undefined);
    const lead = rows.find(r => r.page === 1666 && r.name_en === "Lead (dust)(fumes)(vapor) NEC");
    const arsenic = lead.children.map(i => rows[i]).find(r => r.name_en === "arsenate, arsenite (dust) (herbicide)(insecticide)(vapor)");
    assert.equal(arsenic.name_zh, "砷酸(铅)，亚砷酸(铅)(粉尘)(除草剂)(杀虫药)(蒸气)");
    assert.equal(arsenic.poisoning_chapter19, "T57.0");
    assert.equal(rows.find(r => r.page === 1666 && r.name_en === "liquefied - see Butane").level, 2);
    assert.match(open("Prostaglandin F2alpha", inline).html(), /F2α/u);
  };
  check(script, true);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1], false);
  } finally { build(); }
});

test("both builds find restored p1691 continuations and preserve indexed ancestry", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline, amended) => {
    const rows = JSON.parse(inline.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
    const monoxide = rows.find(r => r.page === 1699 && r.name_en === "carbon monoxide");
    assert.equal(monoxide.name_zh, "一氧化碳");
    assert.equal(monoxide.poisoning_chapter19, "T58");
    assert.equal(monoxide.who?.date, amended ? "2019-01" : undefined);
    assert.equal(rows[monoxide.parent].name_en, "Fumes (from)");
    const acid = rows.find(r => r.page === 1699 && r.name_en === "Hydrochloric acid (liquid), Muriatic acid");
    const vapor = acid.children.map(i => rows[i]).find(r => r.name_en === "vapor");
    assert.equal(vapor.parent, acid.index);
    assert.equal(vapor.who?.date, amended ? "2019-01" : undefined);
    for (const [query, displayed, code] of [
      ["Fumes 一氧化碳", "一氧化碳", "T58"],
      ["Salt-retaining mineralocorticoid", "盐-保留的盐", "T50.0"],
      ["Muriatic acid", "盐酸", "T54.2"],
    ]) {
      const markup = open(query, inline).html();
      assert(markup.includes(displayed), query);
      assert(markup.includes("code=" + code), query);
    }
  };
  check(script, true);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1], false);
  } finally { build(); }
});

test("both builds find restored aliases on their exact printed head rows", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline) => {
    for (const [query, displayed, code] of [
      ["Proxymetacaine", "丙美卡因", "T41.3"],
      ["Suxamethonium", "琥珀胆碱[丁二酰胆碱]", "T48.1"],
      ["Cyclobarbitone", "环己巴比妥", "T42.3"],
      ["Thiopentone sodium", "硫喷妥钠", "T41.1"],
      ["丙己君 食欲抑制药", "丙己君", "T48.5"],
      ["Propionate calcium sodium", "丙酸盐", "T49.0"],
      ["琥珀酰磺胺噻唑 磺胺药", "琥磺噻唑", "T37.0"],
      ["Thiouracil benzyl methyl propyl", "硫脲嘧啶", "T38.2"],
      ["硫酸鱼精蛋白 抗凝药", "精蛋白硫酸盐", "T45.7"],
    ]) {
      const markup = open(query, inline).html();
      assert(markup.includes(displayed), query);
      assert(markup.includes("code=" + code), query);
    }
  };
  check(script);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1]);
  } finally { build(); }
});

test("both builds find restored p1621 English continuations and their original codes", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline) => {
    for (const [query, heading, poisoning, adverse] of [
      ["Tuberculin PPD", "结核菌素", "T50.8", "Y57.6"],
      ["Extended insulin zinc suspension", "结晶性胰岛素锌混悬液", "T38.3", "Y42.3"],
      ["Detoxifying agent NEC", "解毒剂NEC", "T50.6", "Y57.2"],
    ]) {
      const markup = open(query, inline).html();
      assert(markup.replace(/<[^>]+>/gu, "").includes(heading), query);
      for (const code of [poisoning, adverse]) assert(markup.includes("code=" + code), query + " " + code);
    }
  };
  check(script);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1]);
  } finally { build(); }
});

test("both builds find restored p1565 English continuations and their original codes", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline) => {
    for (const [query, heading, codes] of [
      ["Dichlorophenoxyacetic acid", "2,4-二氯苯氧乙酸", ["T60.3", "X48.-", "X68.-", "Y18.-"]],
      ["Alpha-adrenergic blocking drug", "α-肾上腺素能阻断药", ["T44.6", "Y51.6"]],
      ["Beta-adrenergic blocking agent heart", "β-肾上腺素能阻断剂，心脏", ["T44.7", "Y51.7"]],
      ["GABA", "γ-氨酪酸", ["T43.8", "Y49.8"]],
    ]) {
      const markup = open(query, inline).html();
      assert(markup.replace(/<[^>]+>/gu, "").includes(heading), query);
      for (const code of codes) assert(markup.includes("code=" + code.replace(/\.-$/u, "")), query + " " + code);
    }
  };
  check(script);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1]);
  } finally { build(); }
});

test("both builds allow optional spaces around separators between valid code tokens only", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline, amended) => {
    const expected = open("Formalin X47.- X67.-", inline).html();
    assert.match(expected, /Formalin/u);
    for (const sep of ["/", "+", ",", ";", "／", "＋", "，", "；"]) {
      for (const [left, right] of [["", ""], [" ", ""], ["", " "], [" ", " "]]) {
        const query = "Formalin X47.-" + left + sep + right + "X67.-";
        assert.equal(open(query, inline).html(), expected, query);
      }
    }
    const fullwidth = "Ｆｏｒｍａｌｉｎ Ｘ４７．－ ／ Ｘ６７．－ ＋ Ｙ１７．－";
    const triple = open("Formalin X47.- X67.- Y17.-", inline).html();
    assert.match(triple, /Formalin/u);
    assert.equal(open(fullwidth, inline).html(), triple);
    assert.equal(open("Formalin X47.- / X67.- ; Y17.-", inline).html(), triple);
    assert.doesNotMatch(open("Formalin X47.- / X67.8", inline).html(), /<article/u);
    if (amended) assert.match(open("Formalin X47.8 / X67.8 + Y17.8", inline).html(), /Formalin/u);
    assert.doesNotMatch(open("Formalin / X47.-", inline).html(), /<article/u);
    assert.doesNotMatch(open("Acridine / vapor", inline).html(), /<article/u);
    assert.match(open("Acridine vapor", inline).html(), /code=T59\.8/u);
  };
  check(script, true);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1], false);
  } finally { build(); }
});

test("compact numbered vitamins reach the printed p1682 subentries in both builds", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline) => {
    for (const [compact, spaced] of [
      ["维生素B₁₅", "维生素 B15"],
      ["VitaminB15", "Vitamin B15"],
      ["维生素B12 T45.2", "维生素 B12 T45.2"],
      ["Ｔ４５．２　维生素Ｂ１５", "T45.2 维生素 B15"],
      ["维生素D3 Y54.7", "维生素 D3 Y54.7"],
      ["维生素K1 Y44.3", "维生素 K1 Y44.3"],
      ["维生素K₃ Y44.3", "维生素 K3 Y44.3"],
    ]) {
      const result = open(compact, inline).html();
      assert.match(result, /页1682/u, compact);
      assert.equal(result, open(spaced, inline).html(), compact);
    }
    assert.match(open("维生素B12a", inline).html(), /Hydroxocobalamin/u);
    assert.match(open("维生素B1 Y44.1", inline).html(), /Cyanocobalamin/u);
    for (const query of ["维生素B12a T45.2", "维生素B15 Y44.1", "维生素B150"]) {
      assert.equal(open(query, inline).count(), "找到 0 条", query);
    }
  };
  check(script);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1]);
  } finally { build(); }
});

test("complete standalone labels survive the drug search display cap", () => {
  const records = JSON.parse(script.match(/const DATA = (\[.*\]);/u)[1]);
  for (const [query, witnesses] of [
    ["酸", [["Chromium, Chromic", "T56.2"], ["Mineral", "T54.2"]]],
    ["苯", [["Methyl", "T52.2"]]],
    ["氯", [["Amyl", "T53.6"]]],
    ["B", [["Polymyxin", "T36.8"]]],
    ["D", [["Vitamin", "T45.2"]]],
    ["D X44.-", [["Vitamin", "T45.2"]]],
  ]) {
    const tab = open(query);
    assert.match(tab.count(), /当前显示前 200 条/u, query);
    const order = [...tab.html().matchAll(/data-feedback-position="(\d+)"/gu)]
      .map((item) => Number(item[1]));
    const label = query.split(" ")[0];
    for (const [parent, code] of witnesses) {
      const position = records.findIndex((row) => [row.name_zh, row.name_en].includes(label) &&
        row.poisoning_chapter19 === code && records[row.parent]?.name_en.startsWith(parent));
      assert.ok(position >= 0, query + ": " + parent + " " + code);
      assert.ok(order.slice(0, 20).includes(position), query + ": " + parent + " " + code);
    }
  }
});

test("truncated searches put complete current labels before complete historical labels", () => {
  const rows = Array.from({ length: 201 }, (_, index) => ({
    index, name_zh: "测试", name_en: "falling", page: 1, level: 0, parent: null, children: [],
  }));
  rows.push(
    { ...rows[0], index: 201, name_en: "dropped", who: {
      action: "revise", date: "2019-01", previous: { name_en: "Fall" },
    } },
    { ...rows[0], index: 202, name_en: "Fall" },
  );
  const fixture = script.replace(/const DATA = \[.*\];/u, "const DATA = " + JSON.stringify(rows) + ";");
  const order = [...open("fall", fixture).html().matchAll(/data-feedback-position="(\d+)"/gu)];
  assert.deepEqual(order.slice(0, 4).map((item) => Number(item[1])), [202, 201, 0, 1]);
});

test("hyphen and nonbreaking hyphen find names while preserving printed highlights", () => {
  for (const [lead, end, code, count] of [
    ["Rt", "PA", "T45.6", 2],
    ["Ara", "C", "T45.1", 1],
    ["Alpha", "adrenergic", "T44.6", 1],
    ["β", "半乳糖苷酶", "T47.5", 1],
  ]) {
    const canonical = open(lead + "-" + end + " " + code);
    assert.equal(canonical.count(), "找到 " + count + " 条");
    assert.ok(canonical.html().includes("<mark>" + lead + "-" + end + "</mark>"));
    for (const hyphen of ["‐", "‑"]) {
      const alternate = open(lead + hyphen + end + " " + code);
      assert.equal(alternate.count(), canonical.count());
      assert.equal(alternate.html(), canonical.html());
    }
  }
  const alternateSource = script.replaceAll('"name_en":"Rt-PA"', '"name_en":"Rt‑PA"');
  assert.match(open("Rt-PA T45.6", alternateSource).html(), /<mark>Rt‑PA<\/mark>/u);
  assert.equal(open("Rt‑PA T45.1").count(), "找到 0 条");
  assert.equal(open("Rt—PA").count(), "找到 0 条");
  assert.equal(open("Rt–PA").count(), "找到 0 条");
  assert.equal(open("Rt−PA").count(), "找到 0 条");
  assert.equal(open("Formalin X47.‑ X67.‐").html(), open("Formalin X47.- X67.-").html());
  assert.match(open("Formalin X47.‑").html(), /historical-code-link" href="[^"]*code=X47"/u);
  assert.equal(open("Formalin X47.‑ X67.8").count(), "找到 0 条");
});

test("Ivermectin preserves blank Chinese source cells and labels the fifth-edition supplement only in the merged view", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  function check(inline, merged) {
    const records = JSON.parse(inline.match(/const DATA = (\[.*\]);/u)[1]);
    const rows = records.filter(row => row.name_en === "Ivermectin");
    assert.deepEqual(rows.map(row => row.page), [1681, 1701]);
    for (const row of rows) {
      assert.equal(row.poisoning_chapter19, "T37.4");
      assert.equal(row.treatment_adverse_effect, merged ? "Y41.4" : "");
      assert.equal(row.who, undefined);
    }
    for (const query of ["Ivermectin", "伊维菌素"]) {
      const html = open(query, inline).html();
      assert.equal((html.match(/code=Y41\.4/gu) || []).length, merged ? 2 : 0);
      assert.equal((html.match(/中文版治疗中使用的有害效应栏空白；Y41\.4 见于 WHO 英文第 5 版（2016）/gu) || []).length, merged ? 2 : 0);
      assert.doesNotMatch(html, /<time class="who-date"/u);
    }
    assert.equal((open("Ivermectin Y41.4", inline).html().match(/<article/gu) || []).length, merged ? 2 : 0);
  }
  check(script, true);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1], false);
  } finally { build(); }
});

test("both builds match Greek-symbol and spelled-out hyphen prefixes in source drug names", async () => {
  const root = new URL("../", import.meta.url);
  const build = (args = []) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  const check = (inline) => {
    for (const [query, printed, code, highlighted] of [
      ["α-adrenergic blocking drug", "Alpha-adrenergic blocking drug", "T44.6", /<mark>Alpha-adrenergic<\/mark>/u],
      ["β‑galactosidase", "Beta-Galactosidase", "T47.5", /<mark>Beta-Galactosidase<\/mark>/u],
      ["γ-aminobutyric acid", "Gamma-aminobutyric acid", "T43.8", /<mark>Gamma-aminobutyric<\/mark>/u],
      ["β‑lactam NEC", "beta-lactam NEC", "T36.1", /<mark>beta-lactam<\/mark>/u],
      ["beta‑半乳糖苷酶", "β-半乳糖苷酶", "T47.5", /<mark>β-半乳糖苷酶<\/mark>/u],
    ]) {
      const symbolic = open(query + " " + code, inline);
      assert.equal(symbolic.count(), "找到 1 条", query);
      assert.equal(symbolic.html(), open(printed + " " + code, inline).html(), query);
      assert.match(symbolic.html(), highlighted);
      assert.ok(symbolic.html().includes("code=" + code), query);
    }
    for (const query of ["α-galactosidase T47.5", "gamma-半乳糖苷酶 T47.5", "β-lactam NEC T36.0",
      "β-lactam NEC T36.1 T36.0", "Epoetin-α", "ω-galactosidase T47.5", "β−galactosidase T47.5"]) {
      assert.equal(open(query, inline).count(), "找到 0 条", query);
    }
    assert.match(open("Formalin X47.- X67.-", inline).html(), /Formalin/u);
    assert.equal(open("Formalin X47.- X67.8", inline).count(), "找到 0 条");
  };
  check(script);
  try {
    build(["--original"]);
    const original = await readFile(new URL("dist/index.html", root), "utf8");
    check(original.match(/<script>\s*([\s\S]+?)<\/script>/u)[1]);
  } finally { build(); }
});

test("compact Chinese polymyxin E sulfate only matches the ophthalmic sulfate", () => {
  const q = open("多粘菌素E硫酸盐");
  assert.equal(q.count(), "找到 1 条");
  assert.match(q.html(), /T49.5/u);
  assert.equal(open("多粘菌素E硫酸盐 T36.8").count(), "找到 0 条");
  assert.equal(open("多粘菌素C硫酸盐").count(), "找到 0 条");
});

test("printed Quarternary preserves just the actual Chinese renamed-term link", () => {
  const rows = JSON.parse(script.match(/const DATA = (\[.*\]);/u)[1]);
  const target = rows.find(r => r.page === 1675 && r.name_zh === "四价铵[季铵]");
  assert.equal(target.name_en, "Quaternary ammonium");
  const q = open("季铵 - 现译名 四价铵");
  const links = [...q.html().matchAll(/class="crumb see-link" type="button" data-focus-position="(\d+)">([\s\S]*?)<\/button>/gu)];
  assert.deepEqual(links.map(x => Number(x[1])), [target.index]);
  assert.match(q.html(), /Quaternary ammonium/u);
  assert.doesNotMatch(q.html(), /see Quaternary/u);
  for (const spelling of ["Quaternary", "Quarternary"]) {
    assert.match(open(spelling+" ammonium anti-infective").html(), /anti-infective/u);
    assert.ok([...open(spelling+" ammonium").html().matchAll(/data-feedback-position="(\d+)"/gu)].some(x => Number(x[1]) === target.index));
  }
});

test("compact vitamin and transliterated agonist aliases preserve the source wording", () => {
 for(const [q,code] of [["维生素A T45.2","T45.2"],["VitaminPP T45.2","T45.2"],["beta-adrenoreceptor T44.5","T44.5"],["alpha-adrenoreceptor T44.4","T44.4"]])
  assert.match(open(q).html(),new RegExp("code="+code.replace(".","\\."),"u"));
 assert.equal(open("β-adrenoreceptor T44.4").count(),"找到 0 条");
});
test("printed Benzin(e) has its own codes; WHO redirects only this headword to the coded Ligroin target", async () => {
  const root = new URL("../", import.meta.url);
  const readRows = inline => JSON.parse(inline.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
  const build = (...args) => execFileSync(process.execPath, ["scripts/build.mjs", ...args], { cwd: root });
  try {
    for (const original of [false, true]) {
      build(...(original ? ["--original"] : []));
      const html = await readFile(new URL("dist/index.html",root),"utf8");
      const inline = html.match(/<script>\s*([\s\S]+?)<\/script>/u)[1];
      const rows=readRows(inline), r=rows.find(x=>x.page===1679 && x.level===0 && x.name_zh==="石油精");
      const target=rows.find(x=>x.page===1679 && x.name_en==="Ligroin(e)(solvent)");
      const codes=x=>[x.poisoning_chapter19,x.accidental,x.intentional_self_harm,x.undetermined_intent,x.treatment_adverse_effect];
      const printed=["T52.0","X46.-","X66.-","Y16.-",""];
      assert.deepEqual(codes(target), printed);
      assert.deepEqual(codes(r),original ? printed : ["","","","",""]);
      assert.equal(r.name_en,original ? "Benzin(e)" : "Benzin(e) – see Ligroin");
      assert.equal(r.who,undefined);
      const tab=open("Benzin(e)",inline); const markup=tab.html();
      assert.ok(markup.includes("石油精"));
      if (!original) {
        assert.ok(markup.includes('data-focus-position="'+target.index+'"'),"WHO cross-reference must resolve to Ligroin");
        tab.click(target.index,"data-focus-position"); assert.match(tab.count(), /精准定位/u);
        assert.match(tab.html(),/code=T52\.0/u);
      } else {assert.match(markup,/code=T52\.0/u);}
    }
  } finally { build(); }
});

test("printed source anomalies never become code links or assigned historical search fields", async () => {
  const root=new URL("../",import.meta.url);
  const build=(...args)=>execFileSync(process.execPath,["scripts/build.mjs",...args],{cwd:root});
  try {
    for (const original of [true,false]) {
      build(...(original?["--original"]:[]));
      const page=await readFile(new URL("dist/index.html",root),"utf8");
      const inline=page.match(/<script>\s*([\s\S]+?)<\/script>/u)[1];
      for(const [name,code] of [["Etersalate","Y60"],["Amobarbital","Y111"]]){
        assert.equal(open(name+" "+code,inline).count(),"找到 0 条");
        assert.doesNotMatch(open(code,inline).html(),new RegExp(name));
      }
      assert.match(open("Amobarbital Y11",inline).html(),/code=Y11"/);
      const iy=open("Iminostilbene Y14",inline);
      if(original) assert.match(iy.html(), /code=Y14"/); else assert.equal(iy.count(),"找到 0 条");
      if(!original) assert.match(open("Iminostilbene Y11",inline).html(), /code=Y11"/);
      const et=open("Etersalate",inline).html();
      assert.match(et,/Y60\.-/);assert.doesNotMatch(et,/href="[^"]*code=Y60"/);
      {assert.match(et,/2006-01/);assert.match(open("Etersalate X60",inline).html(),/code=X60"/);}
      const first=open("苯丙哌酮-现译名依普拉酮 Y55",inline);
      assert.notEqual(first.count(),"找到 0 条");
      assert.match(open("Eprazinone Y55.4",inline).html(),/code=Y55\.4/);
      const vaccine=open("protozoal X64",inline).html();
      assert.match(vaccine,/code=X64"/); // legitimate self-harm in this same row
      assert.match(open("protozoal Y14",inline).html(),/code=Y14"/);
      if(!original)assert.match(open("Formalin X47.-",inline).html(),/historical-code-link" href="[^"]*code=X47"/);
    }
  } finally{build();}
});

test("Topical means local application, not skin alone; match the named anatomical child", () => {
  for (const [query, count] of [["局部用药 眼 T49.5", 1], ["局部用药 眼 T49.4", 0],
    ["局部用药 皮肤 T49.4", 1], ["局部皮肤作用药 眼 T49.5", 0]]) {
    const tab = open(query);
    assert.match(tab.count(), new RegExp("找到 " + count + " 条"), query);
    if (count) assert.match(tab.html(), /局部用药NEC/u);
  }
});

test("built renderer honors projected metadata on unrelated synthetic row names", () => {
  const rows = [
    {index:0, page:100, level:0, parent:null, children:[], name_zh:"称谓甲", name_en:"Alpha",
      directSearchAliases:["fixturetoken"], editionNote:"<i>仅为版次差异</i>",
      references:{zh:[{start:2,end:3,target:"甲",position:1}]}},
    {index:1, page:101, level:0, parent:null, children:[], name_zh:"目标乙", name_en:"Beta",
      poisoning_chapter19:"T39.0"},
  ];
  const fixture = script.replace(/const DATA = \[.*\];/u, () => "const DATA = " + JSON.stringify(rows) + ";");
  const tab = open("fixturetoken", fixture);
  assert.match(tab.count(), /找到 1 条/u);
  assert.match(tab.html(), /&lt;i&gt;仅为版次差异&lt;\/i&gt;/u);
  assert.match(tab.html(), /data-focus-position="1">甲<\/button>/u);
  tab.click(1, "data-focus-position");
  assert.match(tab.count(), /精准定位/u);
  assert.match(tab.html(), /目标乙/u);
});
