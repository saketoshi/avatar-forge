import { readFileSync } from "node:fs";
import Ajv2020 from "ajv/dist/2020.js";

export const PACKAGE_SCHEMAS = ["manifest", "persona", "appearance", "voice", "agent", "dialogue"];
const NAMES = [...PACKAGE_SCHEMAS, "design", "seed", "upstream-personality-insight"];

const ajv = new Ajv2020({ allErrors: true, strict: true, strictRequired: false });
for (const name of NAMES) {
  ajv.addSchema(JSON.parse(readFileSync(new URL(`../schemas/${name}.schema.json`, import.meta.url), "utf8")), name);
}

/** Readable schema errors, empty when `data` fits the schema `name`. */
export function schemaErrors(name, data) {
  const validate = ajv.getSchema(name);
  if (validate(data)) return [];
  return validate.errors.map((e) => {
    const extra = e.params.additionalProperty ?? e.params.allowedValues?.join(" | ") ?? e.params.allowedValue ?? "";
    return `${name}${e.instancePath || "/"}: ${e.message}${extra !== "" ? ` (${extra})` : ""}`;
  });
}
