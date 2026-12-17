import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const html = readFileSync(new URL("../dist/index.html", import.meta.url), "utf8");
const rows = JSON.parse(html.match(/const DATA = (\[.*?\]);\s*\(\(\) =>/u)[1]);
const find = (page, title) => rows.find(r => r.page === page && r.name_en === title);

test("printed continuation fragments are restored without changing poisoning fields", () => {
  const a = find(1574, "Amiphenazole");
  assert.equal(a.name_zh, "阿米苯唑[氨苯唑](中枢兴奋药，解痉药)");
  assert.deepEqual([a.poisoning_chapter19, a.accidental, a.treatment_adverse_effect], ["T50.7", "X44.-", "Y50.0"]);
  const g = find(1605, "glycol (monoacetate) (monobutyl ether) (monoethyl ether)");
  assert.equal(g.poisoning_chapter19, "T52.3");
  assert.equal(find(1605, "dioxide").poisoning_chapter19, "T52.8");
  assert(rows[g.parent].name_en.startsWith("Diethylene"));
  assert(!find(1605, "(monobutyl ether)"));
});

test("cross-reference row does not inherit the adjacent entry's codes; later-edition code is labeled", () => {
  const fields = ["poisoning_chapter19", "accidental", "intentional_self_harm", "undetermined_intent", "treatment_adverse_effect"];
  const ref = find(1648, "Chloroethane, Chlorethyl - see Ethyl, chloride");
  const next = find(1648, "Chloroethylene");
  const carbolic = find(1679, "Carbolic acid (see Phenol)");
  assert.deepEqual(fields.map(f => ref[f]), ["", "", "", "", ""]);
  assert.deepEqual(fields.map(f => next[f]), ["T53.6", "X46.-", "X66.-", "Y16.-", ""]);
  assert.deepEqual(fields.map(f => carbolic[f]), ["T54.0", "X49.-", "X69.-", "Y19.-", ""]);
  assert.equal(carbolic.who, undefined);
});

test("Hydroxyquinoline continuation belongs to one coded entry and Oxitriptan preserves source wording", () => {
  const q = find(1667, "Hydroxyquinoline (derivatives) NEC, Oxyquinoline (derivatives)");
  assert.equal(q.name_zh, "羟喹啉(衍生物)NEC(抗寄生虫药)");
  assert.deepEqual([q.poisoning_chapter19, q.accidental, q.intentional_self_harm, q.undetermined_intent, q.treatment_adverse_effect],
    ["T37.8", "X44.-", "X64.-", "Y14.-", "Y41.8"]);
  assert(!rows.some(r => r.name_zh === "羟丙酮(抗寄生虫药)"));
  assert.equal(find(1667, "Oxitriptan").name_zh, "羟色氨酸(抗抑郁药，镇癫痫药)");
});

test("p1685 Xenon has its own isotopes and five codes, not the adjacent Agonist alias", () => {
  const fields = ["poisoning_chapter19", "accidental", "intentional_self_harm", "undetermined_intent", "treatment_adverse_effect"];
  const xenon = find(1693, "Xenon (¹²⁷Xe)(¹³³Xe)");
  const agonist = find(1693, "Agonist");
  assert.equal(xenon.name_zh, "氙(¹²⁷氙)(¹³³氙)");
  assert.deepEqual(fields.map(f => xenon[f]), ["T50.8", "X44.-", "X64.-", "Y14.-", "Y57.6"]);
  assert.equal(agonist.name_zh, "显效药(剂) - 现译名 激动药(剂)");
  assert.deepEqual(fields.map(f => agonist[f]), ["", "", "", "", ""]);
});

test("anticonvulsant qualifiers preserve the printed 痫 character", () => {
  assert.equal(find(1633, "Antiepileptic").name_zh, "抗癫痫药");
  assert.equal(find(1632, "Carbamazepine").name_zh, "卡马西平(镇癫痫，镇痛药)");
  assert.equal(find(1704, "Hydantoin derivative NEC").name_zh, "乙内酰脲衍生物(治癫痫)NEC");
  assert.equal(rows.filter(row => /癫[疯痈]/u.test(row.name_zh)).length, 0);
});

test("printed p1596 continuations remain on the right rows, including a revised child", () => {
  const dipro = find(1604, "Dihydroxypropyl theophylline, Diprophylline");
  assert.equal(dipro.poisoning_chapter19, "T50.2");
  assert.equal(dipro.treatment_adverse_effect, "Y54.5");
  assert.equal(find(1604, "Dianthone, Dihydroxyanthraquinone").poisoning_chapter19, "T47.2");
  assert.equal(find(1604, "Dihydroxyaluminum sodium carbonate").poisoning_chapter19, "T47.1");
  assert.equal(find(1604, "BAL, Dimercaprol (British anti-lewisite)").name_zh, "二巯丙醇(英国抗路易士药剂)(砷及金属解毒剂)");
  const benzene = find(1604, "Binitrobenzol, Dinitrobenzol, Dinitrobenzene");
  const vapor = rows[benzene.children[0]];
  assert.equal(vapor.name_en, "vapor");
  assert.equal(vapor.accidental, "X47.8");
  assert.equal(vapor.who.previous.accidental, "X47.-");
  assert.equal(find(1604, "Dinitro(-ortho-)cresol (pesticide)(spray), DNOC").poisoning_chapter19, "T65.3");
  assert.equal(find(1627, "Isoethadione, Paramethadione").name_zh, "甲乙双酮[帕腊美萨酮](镇癫痫药)");
});

test("phosphate, sulfur and Tiapride stay separate on printed p1633", () => {
  const phosphate = find(1641, "Phosphate");
  assert.equal(phosphate.name_zh, "磷酸盐");
  assert.deepEqual(phosphate.children.map(i => rows[i].name_en), ["tricresyl", "laxative"]);
  assert.equal(find(1641, "Pyridoxal phosphate").name_zh, "磷酸吡哆醛");
  const sulfur = find(1641, "Sulfur, sulfurated, sulfuric, sulfurous, sulfuryl (compounds NEC) (medicinal)");
  assert.equal(sulfur.name_zh, "硫，含硫的，亚硫的，磺酰基(化合物 NEC)(药用)");
  assert.equal(sulfur.accidental, "X47.8");
  assert.equal(sulfur.who.previous.accidental, "X47.-");
  assert.equal(rows[sulfur.children[0]].name_en, "dioxide (gas)");
  const t = find(1641, "Tiapride");
  assert.deepEqual([t.name_zh, t.poisoning_chapter19, t.accidental, t.intentional_self_harm, t.undetermined_intent, t.treatment_adverse_effect],
    ["硫必利(抗精神病药)", "T43.5", "X41.-", "X61.-", "Y11.-", "Y49.5"]);
});

test("printed p1640 has one hormone alias, Ispagula husk and distinct antibiotic and vasodilator entries", () => {
  const aliases = rows.filter(r => r.page === 1648 && r.name_en === "Follicle-stimulating hormone, human");
  assert.equal(aliases.length, 1);
  assert.equal(aliases[0].name_zh, "卵泡刺激素 - 现译名 促卵泡激素，人");
  assert.deepEqual(aliases[0].children, []);
  const husk = find(1648, "husk");
  assert.equal(rows[husk.parent].name_en, "Ispagula");
  assert.equal(husk.poisoning_chapter19, "T47.4");
  for (const [name, poisoning, adverse] of [["Rolitetracycline", "T36.4", "Y40.4"], ["Raubasine", "T46.7", "Y52.7"]]) {
    const r = find(1648, name);
    assert.deepEqual([r.poisoning_chapter19, r.treatment_adverse_effect], [poisoning, adverse]);
  }
});

test("printed bilingual alias continuations keep their own parent and medication", () => {
  assert.equal(find(1583, "Phenobarbital, Fenobarbital, Phenobarbitone, Phenemal").poisoning_chapter19, "T42.3");
  assert.equal(find(1696, "Carbolonium (bromide), Hexafluorenium bromide, Hexcarbacholine bromide").poisoning_chapter19, "T48.1");
  assert.equal(find(1696, "Bromochlorosalicylanilide, Bromosalicylchloranitide").poisoning_chapter19, "T49.0");
  assert.equal(find(1696, "Bromodiphenhydramine, Bromazine").poisoning_chapter19, "T45.0");
  assert.equal(find(1703, "Ethylidene").name_zh, "乙叉[乙撑][亚乙基]");
  assert.equal(find(1704, "Netilmicin").name_zh, "乙基紫苏霉素 - 现译名 萘替米星");
});

test("Vitamin NEC keeps its 18 direct subentries and the distinct B NEC child (printed p1682)", () => {
  const vitamins = find(1690, "Vitamin NEC").children.map(i => rows[i]);
  assert.deepEqual(vitamins.map(v => v.name_en), [
    "A", "B NEC", "B₁", "B₂", "B₆", "B₁₂", "B₁₅", "C", "D", "D₂", "D₃", "E",
    "E acetate", "K NEC", "K₁", "K₂", "ulceroprotectant", "PP",
  ]);
  assert.deepEqual(vitamins[1].children.map(i => rows[i].name_en), ["nicotinic acid"]);
  for (const v of vitamins) {
    const pair = v.name_en.startsWith("K") ? ["T45.7", "Y44.3"] :
      v.name_en.startsWith("D") ? ["T45.2", "Y54.7"] :
      v.name_en === "B₁₂" ? ["T45.2", "Y44.1"] :
      v.name_en === "ulceroprotectant" ? ["T47.1", "Y53.1"] : ["T45.2", "Y57.7"];
    assert.deepEqual([v.poisoning_chapter19, v.treatment_adverse_effect], pair);
    assert.deepEqual([v.accidental, v.intentional_self_harm, v.undetermined_intent], ["X44.-", "X64.-", "Y14.-"]);
  }
});

test("coded drug names and their aliases keep separate headwords in the source order", () => {
  assert.deepEqual(rows.filter(r => r.page === 1574 && r.name_en === "Alfacalcidol").map(r => r.name_zh),
    ["阿法骨化醇[阿法西多](维生素类)", "阿法西多-现译名阿法骨化醇"]);
  assert.equal(find(1653, "Miokamycin").name_zh, "米卡霉素[乙酰麦迪霉素][醋酸麦迪霉素]");
  assert.equal(find(1674, "Tricyclamol chloride, Tridihexethyl iodide").poisoning_chapter19, "T44.3");
  assert.equal(find(1695, "Sincalide").poisoning_chapter19, "T50.8");
  assert.equal(find(1695, "Cinchocaine, Dibucaine").poisoning_chapter19, "T41.3");
  assert.equal(find(1695, "Monooctanoin, Octanoin").poisoning_chapter19, "T50.9");
  assert.equal(find(1701, "Epirizole").accidental, "X40.-");
  assert.equal(find(1701, "Eprazinone").poisoning_chapter19, "T48.4");
});

test("continuation lines retain the printed drug qualifiers and DDT alias on pp1595 and 1685", () => {
  for (const [page, en, zh, code] of [
    [1603, "Dimethisoquin, Quinisocaine", "二甲异喹[奎尼卡因][喹坦](局部麻醉药)", "T49.1"],
    [1603, "TMTD, Tetramethylthiuram (disulfide) NEC", "二硫四甲秋兰姆[福双美]NEC", "T60.3"],
    [1603, "DDT (dust)", "二氯二苯三氯乙烷(粉尘) - 现译名 滴滴涕", "T60.1"],
    [1603, "Dichloroformoxine, not in war", "二氯甲醛肟，非战争中", "T65.8"],
    [1693, "Tin (chloride) (dust) (oxide) NEC", "锡(氯化锡)(粉尘)(氧化锡)NEC", "T56.6"],
    [1693, "Detergent (local) (medicinal) NEC", "洗涤剂(局部)(药用)NEC", "T49.2"],
    [1693, "Plasminogen (tissue) activator", "纤溶酶原(组织)活化因子", "T45.6"],
  ]) {
    const row = find(page, en);
    assert.equal(row?.name_zh, zh, en);
    assert.equal(row.poisoning_chapter19, code);
  }
});

test("bilingual continuation qualifiers and aliases survive the WHO projection", () => {
  assert.equal(find(1595, "Monoamine oxidase inhibitor NEC").name_zh, "单胺氧化酶抑制剂NEC");
  assert.equal(find(1622, "Muscle-tone depressant, central NEC").poisoning_chapter19, "T42.8");
  assert.equal(find(1685, "Cosyntropin, Tetracosactide, Tetracosactrin").poisoning_chapter19, "T38.8");
  assert.equal(find(1702, "Etidronic acid (disodium salt)").name_zh, "依替膦酸[羟乙磷酸](二钠盐)(络合剂)");
  assert.equal(find(1702, "suspension (amorphous) (crystalline)").name_zh, "混悬液(非晶形的)(晶状的)");
  assert.equal(find(1704, "Ethylenediamine theophylline").name_zh, "乙二胺茶碱");
  assert.equal(find(1705, "oxide (fumigant) (nonmedicinal)").who.previous.accidental, "X47.-");
  assert.equal(find(1713, "Levopropylhexedrine").name_zh, "左丙己君(食欲抑制药)");
});

test("printed roots remain distinct; Choke damp is a dated three-column revision, not an append", () => {
  const columns = ["poisoning_chapter19", "accidental", "intentional_self_harm", "undetermined_intent", "treatment_adverse_effect"];
  for (const [page, en, zh, ...codes] of [
    [1704, "Ethiodized oil (¹³¹I)", "乙碘油(¹³¹碘)(诊断用药)", "T50.8", "X44.-", "X64.-", "Y14.-", "Y57.5"],
    [1712, "Choke damp", "窒息毒气(矿内毒气)", "T59.7", "X47.8", "X67.8", "Y17.8", ""],
    [1712, "Seeds, poisonous", "种子，有毒的", "T62.2", "X49.-", "X69.-", "Y19.-", ""],
    [1712, "Secbutabarbital", "仲丁比妥(镇静催眠药)", "T42.3", "X41.-", "X61.-", "Y11.-", "Y47.0"],
  ]) {
    assert.equal(rows.filter(row => row.name_en === en).length, 1);
    const row = find(page, en);
    assert.equal(row.name_zh, zh);
    assert.equal(row.parent, null);
    assert.deepEqual(columns.map(key => row[key]), codes);
  }
  const gas = find(1712, "Choke damp");
  assert.equal(gas.who.action, "revise");
  assert.equal(gas.who.date, "2019-01");
  assert.deepEqual(gas.who.previous, { accidental: "X47.-", intentional_self_harm: "X67.-", undetermined_intent: "Y17.-" });
});

test("restored printed English continuations preserve their main code", () => {
  assert.equal(find(1576, "Adenine arabinoside, Ara-A, Vidarabine").poisoning_chapter19, "T37.5");
  assert.equal(find(1576, "Cancer chemotherapy drug regimen").poisoning_chapter19, "T45.1");
  const sulbactam = find(1679, "Sulbactam");
  assert.equal(sulbactam.name_zh, "舒巴坦[青霉素烷砜酸](β内酰胺酶抑制药)");
  assert.equal(sulbactam.poisoning_chapter19, "T36.0");
});

test("the printed intravenous heading owns its two child rows", () => {
  const root = find(1630, "Intravenous");
  assert.ok(root);
  assert.equal(root.poisoning_chapter19, "");
  assert.equal(root.children.length, 2);
  assert(root.children.every(i => rows[i].parent === root.index && rows[i].poisoning_chapter19 === "T50.9"));
  const ref = find(1630, "of salt - see Hydrochloric acid");
  assert.ok(ref && rows[ref.parent].name_en.startsWith("Spirit"));
  assert.equal(ref.poisoning_chapter19, "");
});

test("Chinese printed qualifier continuations preserve assigned codes", () => {
  for (const [page, title, qualifier, code] of [
    [1676, "Secnidazole", "抗滴虫药", "T37.3"],
    [1677, "Tioxolone", "抗皮脂溢药", "T49.4"],
    [1677, "Timolol", "β受体阻滞药", "T44.7"],
    [1677, "Xylometazoline", "血管收缩药", "T48.5"],
    [1677, "Salbutamol, Albuterol", "支气管扩张药", "T48.6"],
    [1678, "Arsenic, arsenicals NEC (compounds)(dust)(vapor)", "(蒸气)NEC", "T57.0"],
  ]) {
    const record = find(page, title);
    assert(record?.name_zh.includes(qualifier), title);
    assert.equal(record.poisoning_chapter19, code);
  }
});

test("printed Chinese qualifier restorations are searchable without replacing assigned codes", () => {
  for (const [page, title, suffix, code] of [
    [1575, "Amylocaine, regional", "(麻醉药)", "T41.3"],
    [1606, "Embramine", "(抗组胺药)", "T45.0"],
    [1626, "Methylatropine nitrate", "(抗胆碱药)", "T44.3"],
    [1706, "Ipratropium (bromide)", "(支气管扩张药)", "T48.6"],
  ]) {
    const r = find(page, title);
    assert(r?.name_zh.endsWith(suffix), title);
    assert.equal(r.poisoning_chapter19, code);
  }
});

test("p1677 antimony potassium sodium tartrate retains its five printed codes", () => {
  const salt = find(1685, "potassium (sodium) tartrate");
  assert.equal(rows[salt.parent].name_en, "Antimony(compounds) (vapor) NEC");
  assert.deepEqual([salt.poisoning_chapter19, salt.accidental, salt.intentional_self_harm,
    salt.undetermined_intent, salt.treatment_adverse_effect],
    ["T37.8", "X44.-", "X64.-", "Y14.-", "Y41.8"]);
});

test("restored printed drug entries keep independent names, levels and five code columns", () => {
  const expected = [
    [1583, 0, "倍他唑[氨乙吡啶](诊断用药)", "Betazole, Ametazole", "T50.8", "X44.-", "X64.-", "Y14.-", "Y57.6"],
    [1585, 0, "苯扎普利氢氯化物", "Benzapril hydrochloride", "T46.5", "X44.-", "X64.-", "Y14.-", "Y52.5"],
    [1586, 0, "吡咯他敏[吡咯布他明](抗组胺药)", "Pyrrobutamine", "T45.0", "X44.-", "X64.-", "Y14.-", "Y43.0"],
    [1589, 0, "丙溴比妥(镇静催眠药)", "Propallylonal", "T42.3", "X41.-", "X61.-", "Y11.-", "Y47.0"],
    [1626, 0, "甲泼尼龙[甲基强的松龙](抗炎药)", "Methylprednisolone", "T49.0", "X44.-", "X64.-", "Y14.-", "Y56.0"],
    [1631, 0, "酒石酸锑钾[吐酒石](抗血吸虫药)", "Tartar emetic", "T37.8", "X44.-", "X64.-", "Y14.-", "Y41.8"],
    [1633, 0, "卡前列素[甲基前列腺素E₂α]", "Carboprost", "T48.0", "X44.-", "X64.-", "Y14.-", "Y55.0"],
    [1644, 0, "氯丙那林(支气管扩张药)", "Clorprenaline", "T48.6", "X44.-", "X64.-", "Y14.-", "Y55.6"],
    [1644, 0, "氯丙酮", "Chloroacetone", "T59.3", "X47.-", "X67.-", "Y17.-", ""],
    [1644, 0, "氯波必利(镇吐药)", "Clebopride", "T47.8", "X44.-", "X64.-", "Y14.-", "Y53.8"],
    [1644, 0, "氯醋酸", "Chloroacetic acid", "T60.3", "X48.-", "X68.-", "Y18.-", ""],
    [1655, 1, "放射性碘(¹³¹I)马尿酸(钠)(诊断用药)", "iodohippurate (¹³¹I)", "T50.8", "X44.-", "X64.-", "Y14.-", "Y57.5"],
    [1656, 1, "硒酸(钠)", "selenate", "T60.2", "X48.-", "X68.-", "Y18.-", ""],
    [1676, 0, "四聚乙醛(捕杀蜗牛药)NEC", "Metaldehyde (snail killer) NEC", "T60.8", "X48.-", "X68.-", "Y18.-", ""],
    [1709, 0, "吲哚洛尔(β受体滞药)", "Pindolol", "T44.7", "X43.-", "X63.-", "Y13.-", "Y51.7"],
  ];
  for (const [page, level, zh, en, ...codes] of expected) {
    const matches = rows.filter(r => r.page === page && r.name_zh === zh && r.name_en === en);
    assert.equal(matches.length, 1, en);
    const [r] = matches;
    assert.equal(r.level, level, en);
    assert.deepEqual([r.poisoning_chapter19, r.accidental, r.intentional_self_harm, r.undetermined_intent, r.treatment_adverse_effect || ""], codes, en);
    if (level) assert.match(rows[r.parent].name_en, /^Sodium/u);
  }
  assert(rows.some(r => r.page === 1644 && r.name_zh === "氯苯沙明[氯苯氧胺][氯甲苯海拉明](抗震颤麻痹药)"));
  assert(rows.some(r => r.name_en === "intravenous" && rows[r.parent]?.name_zh === "甲泼尼龙[甲基强的松龙](抗炎药)"));
});

test("same-count and split-line source errors cannot hide separate drug entries", () => {
  const count = (page, pattern) => rows.filter(r => r.page === page && pattern.test(r.name_en)).length;
  assert.equal(count(1605, /^Diamorphine/), 1);
  assert.equal(find(1605, "Diamorphine, Diacetylmorphine").name_zh, "二乙酰吗啡 - 现译名 二醋吗啡");
  const drug = find(1605, "Ethopropazine");
  const code = r => [r.poisoning_chapter19, r.accidental, r.intentional_self_harm, r.undetermined_intent, r.treatment_adverse_effect];
  assert.deepEqual(code(drug), ["T44.3", "X43.-", "X63.-", "Y13.-", "Y51.3"]);
  const cyanide = find(1613, "cyanide");
  assert.equal(rows[cyanide.parent].name_en, "Calcium");
  assert.deepEqual(code(cyanide), ["T57.8", "X48.-", "X68.-", "Y18.-", ""]);
  assert.equal(find(1613, "oxide").poisoning_chapter19, "T54.3");
  assert.equal(find(1623, "hydrazine").name_zh, "肼[联氨]");
  assert.equal(count(1634, /^Anti-D immunoglobulin/), 1);
  assert.equal(find(1703, "hydroxyisobutyrate NEC (solvent)").name_zh, "羟基异丁酸(乙酯)NEC(溶剂)");
  assert.equal(count(1706, /Acetylsalicylic acid/), 1);
  assert.match(find(1706, "Aspirin (aluminum)(soluble), Acetylsalicylic acid (salts)").name_zh, /现译名 阿司匹林$/);
  assert.match(find(1707, "Corbadrine, Levonordefrin").name_zh, /血管收缩药/);
});

test("p1690 retains the Chinese continuation of Hartmann's solution", () => {
  const entry = find(1698, "Hartmann's solution");
  assert.equal(entry.name_zh, "牙本质脱敏剂-现译名哈特曼溶液");
  assert.deepEqual([entry.poisoning_chapter19, entry.accidental, entry.intentional_self_harm,
    entry.undetermined_intent, entry.treatment_adverse_effect], ["T50.3", "X44.-", "X64.-", "Y14.-", "Y54.6"]);
});

test("Chinese numeral 一 survives removal of hierarchy dashes at all three depths", () => {
  for (const [page, en, zh, parent] of [
    [1698, "Monochlorobenzene", "一氯苯"],
    [1698, "Monochloroacetic acid", "一氯乙酸[一氯醋酸]"],
    [1698, "Laughing gas", "一氧化二氮-现译名氧化亚氮"],
    [1698, "Monoxide, carbon", "一氧化碳"],
    [1665, "carbon monoxide", "一氧化碳", "Gas"],
    [1684, "monoxide (from combustion (incomplete))", "一氧化（碳）（因燃烧不完全）", "Carbon"],
    [1656, "monobasic", "一元", "phosphate"],
    [1656, "dibasic", "二元", "phosphate"],
    [1655, "monofluoroacetate (pesticide)", "氟乙酸(钠)(杀鼠药)", "Sodium"],
  ]) {
    const entry = find(page, en);
    assert.equal(entry.name_zh, zh);
    assert.equal(rows[entry.parent]?.name_en, parent);
  }
});
