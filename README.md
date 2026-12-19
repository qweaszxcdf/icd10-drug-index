# ICD-10 药物和化学制剂表检索 SPA

这是一个单文件、零运行时依赖的静态 SPA。

构建时读取：

```text
data/final_rechecked.csv
```

并将数据注入：

```text
template/index.template.html
```

最终生成：

```text
dist/index.html
```

## 功能

- 中文名称检索
- 英文名称检索
- T / X / Y 编码检索
- 多关键词 AND 检索
- 关键词高亮
- 命中子项时显示完整父级路径
- 命中父项时显示直接子项
- 点击父级或子项继续检索
- 移动端适配
- 深色模式
- `Ctrl+K` / `Command+K` 聚焦检索框

## 本地构建

```bash
npm install
npm run build
```

构建完成后直接打开：

```text
dist/index.html
```

也可以启动本地静态服务器：

```bash
npm run preview
```

## 修改数据

底表来源：

```text
data/final_rechecked.csv
```

默认构建会校验底表的 SHA-256、行数和修订锚点。修改底表时须重新核对 `data/who-2019-overlay.json` 中对应的校验值、记录和路径，再执行：

```bash
npm run build
```

不要直接修改 `dist/index.html`，因为每次构建都会覆盖它。

## Cloudflare Pages

### 构建命令

```text
npm run build
```

### 构建输出目录

```text
dist
```

### Node.js 版本

建议使用 Node.js 20 或更高版本。

### 反馈功能

反馈通过 Pages Function `/api/feedback` 写入 Cloudflare D1。首次部署前创建数据库并执行初始化：

```bash
npx wrangler d1 create feedback
npx wrangler d1 execute feedback --remote --file=schema.sql
```

将创建命令输出的 `database_id` 写入 `wrangler.toml`，再执行 `npm run deploy`。

## CSV 必需字段

```text
page
level
name_zh
name_en
poisoning_chapter19
accidental
intentional_self_harm
undetermined_intent
treatment_adverse_effect
```

底表 `page` 为中文第二版 PDF 页码，网页仅显示原书页码（PDF 页码减 8）。WHO 增补条目不推定原书页码。

## 数据占位符

模板中必须保留：

```javascript
const DATA = __ICD10_DATA__;
```

`build.mjs` 会把 `__ICD10_DATA__` 替换为根据 CSV 生成的 JSON。

## WHO ICD-10 2019 修订

默认构建在原入口 `/` 合并显示已核实的 WHO 第三卷修订。修订显示原值 → 新值与日期，旧码可检索，并作为历史编码链接跳转类目表；删除项标红，不作为检索命中。原始 CSV 不改写。此次覆盖：5,564 → 5,578 条有效索引；另保留 2 条已删除的原文，仅供查看。

- `npm run build -- --original` 生成未叠加修订的底本索引，仅供审计；发布前应重新执行普通构建。
- `npm test` 核对构建、底本保留、历史搜索和展示。
- 修订层只应用到完整匹配的源 CSV、原行和层级。变更来源见 [WHO 修订包](https://www.who.int/publications/m/item/official-who-icd-10-updates-2019-package)和[核对说明](https://github.com/qweaszxcdf/icd10-index/blob/ca32f1828429988adfdd09b3098dbf4e41be9c9a/docs/who-2019-alignment.md#外因与药物组合预览)。不替代国临或医保扩展码表。

### 底表复核（2026-12）

按中文版《ICD-10》第三卷原页补回跨行漏录的药物名称、别名、说明和续行。不用后版资料直接覆盖中文版底表的五个分类栏。两版对 Paint / Varnish 的分合与编码不同，尚未找到可给这次变化定年的正式 WHO 修订，本轮不把这一差异作为录入错误处理。

底表勘误与 WHO 修订分开：构建以校正后 CSV 的 SHA-256、定位路径和操作计数为准。修订的实施日期及来源不变。

## 数据与模板的分界

- 已证实的转录错误直接改 `data/final_rechecked.csv`。中文版与英文版的差异、正式 WHO 修订仍在各自的数据及构建投影中维护，不给版次差异虚构生效日期。
- 跨语言转见的例外放在 `data/reference-rules.json`，检索别名与特定查询形式放在 `data/search-rules.json`；不应作为历史赋码检索的误印字段沿用 `data/fifth-edition-cells.json` 的证据；版次说明文字在 `data/edition-notes.json` 或生成它的已有版次投影中。不要在 HTML 中按药名、页号或某个编码加条件。
- 构建原版或合并版时，在该版层级建好后定位条目、解析转见和检索元数据；模板只消费结果。条目不唯一或与预期不符时应修正规则，不能用近似匹配替代。用 `npm test` 验证独立 HTML 中的用户检索与导航；仅构建原版可用 `node scripts/build.mjs --original`。
