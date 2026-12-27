// Cloudflare GraphQL のスキーマから、server/lib/cloudflareUsage.ts のクエリが使う型とフィールドだけを残した SDL を作る。
// 元のスキーマ（15MB ほどのイントロスペクション結果）は大きいのでリポジトリに置かず、クエリを変えたらこれで作り直す。
//
//   node scripts/prune-cloudflare-schema.mjs <イントロスペクション結果の JSON>
//
// JSON は {"query":"{ __schema { ... } }"} を https://api.cloudflare.com/client/v4/graphql に投げて取る
import { readFileSync, writeFileSync } from "node:fs";
import {
  buildClientSchema,
  buildSchema,
  getNamedType,
  isInputObjectType,
  isObjectType,
  isSpecifiedScalarType,
  parse,
  printType,
  TypeInfo,
  validate,
  visit,
  visitWithTypeInfo,
} from "graphql";

const SOURCE = "server/lib/cloudflareUsage.ts";
const OUT = "server/gql/cloudflare.graphql";

const [input] = process.argv.slice(2);
if (!input) {
  console.error(
    "usage: node scripts/prune-cloudflare-schema.mjs <schema.json>",
  );
  process.exit(1);
}

const introspection = JSON.parse(readFileSync(input, "utf8"));
const schema = buildClientSchema(introspection.data ?? introspection);

// graphql(`...`) に書いたクエリを読む
const documents = [
  ...readFileSync(SOURCE, "utf8").matchAll(/graphql\(`([^`]*)`\)/g),
].map((m) => parse(m[1]));
if (documents.length === 0) {
  console.error(`${SOURCE} に graphql(\`...\`) のクエリがありません`);
  process.exit(1);
}

/** 型名 → 使うフィールド名（出力型・入力型とも） */
const fieldsOf = new Map();
/** 使う型の名前（引数・変数・フィールドの型） */
const types = new Set(["Query"]);
const use = (type, field) => {
  types.add(type);
  if (!fieldsOf.has(type)) {
    fieldsOf.set(type, new Set());
  }
  if (field) {
    fieldsOf.get(type).add(field);
  }
};

for (const doc of documents) {
  const errors = validate(schema, doc);
  if (errors.length > 0) {
    console.error(errors.map((e) => e.message).join("\n"));
    process.exit(1);
  }
  const info = new TypeInfo(schema);
  visit(
    doc,
    visitWithTypeInfo(info, {
      Field() {
        const parent = info.getParentType();
        const def = info.getFieldDef();
        if (parent && def) {
          use(parent.name, def.name);
          types.add(getNamedType(def.type).name);
        }
      },
      Argument() {
        const arg = info.getArgument();
        if (arg) {
          types.add(getNamedType(arg.type).name);
        }
      },
      ObjectField(node) {
        const parent = getNamedType(info.getParentInputType());
        if (parent) {
          use(parent.name, node.name.value);
        }
        const type = info.getInputType();
        if (type) {
          types.add(getNamedType(type).name);
        }
      },
      NamedType(node) {
        types.add(node.name.value);
      },
    }),
  );
}

const printFields = (type) => {
  const all = type.getFields();
  const lines = [...(fieldsOf.get(type.name) ?? [])].map((name) => {
    const field = all[name];
    const args = (field.args ?? []).filter((a) =>
      types.has(getNamedType(a.type).name),
    );
    const params = args.length
      ? `(${args.map((a) => `${a.name}: ${String(a.type)}`).join(", ")})`
      : "";
    return `  ${name}${params}: ${String(field.type)}`;
  });
  const kind = isInputObjectType(type) ? "input" : "type";
  return `${kind} ${type.name} {\n${lines.join("\n")}\n}`;
};

const blocks = [...types].flatMap((name) => {
  const t = schema.getType(name);
  if (!t || isSpecifiedScalarType(t)) {
    return [];
  }
  return [
    isObjectType(t) || isInputObjectType(t) ? printFields(t) : printType(t),
  ];
});

const sdl = `# scripts/prune-cloudflare-schema.mjs で作った、使う部分だけのスキーマ（手で直さない）\n\n${blocks.join("\n\n")}\n`;

// 絞ったスキーマでもクエリが通るか確かめてから書き出す
const pruned = buildSchema(sdl);
for (const doc of documents) {
  const errors = validate(pruned, doc);
  if (errors.length > 0) {
    console.error(errors.map((e) => e.message).join("\n"));
    process.exit(1);
  }
}
writeFileSync(OUT, sdl);
console.log(`${OUT}: ${blocks.length} 型`);
