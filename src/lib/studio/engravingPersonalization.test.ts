import { test } from "node:test";
import assert from "node:assert/strict";
import { parseCustomerInputs } from "./engravingPersonalization.ts";
import { ENGRAVING_CATALOGUE_DRAFT } from "../houseProducts/engravingCatalogDraft.ts";

test("parseCustomerInputs: a plain 'name:20' token becomes a labeled, max-length text field", () => {
  const fields = parseCustomerInputs("name:20");
  assert.deepEqual(fields, [{ key: "name", label: "Name", kind: "text", maxLength: 20 }]);
});

test("parseCustomerInputs: a token with no ':number' (e.g. 'font') gets no maxLength at all", () => {
  const fields = parseCustomerInputs("font");
  assert.equal(fields[0].maxLength, undefined);
});

test("parseCustomerInputs: real special field names map to their real picker/upload kinds, not plain text", () => {
  assert.equal(parseCustomerInputs("font")[0].kind, "font-picker");
  assert.equal(parseCustomerInputs("shape")[0].kind, "shape-picker");
  assert.equal(parseCustomerInputs("colour")[0].kind, "colour-picker");
  assert.equal(parseCustomerInputs("logo_upload")[0].kind, "logo-upload");
  assert.equal(parseCustomerInputs("destination_url")[0].kind, "url");
  assert.equal(parseCustomerInputs("guest_csv")[0].kind, "textarea");
});

test("parseCustomerInputs: an ordinary multi-word key humanizes to 'Family name', not 'Family_name' or 'family name'", () => {
  assert.equal(parseCustomerInputs("family_name:20")[0].label, "Family name");
});

test("parseCustomerInputs: 'destination_url' humanizes its acronym correctly -- 'Destination URL'", () => {
  assert.equal(parseCustomerInputs("destination_url")[0].label, "Destination URL");
});

test("parseCustomerInputs: a real multi-field spec string parses in order, one field per token", () => {
  const fields = parseCustomerInputs("couple_names:30; date:10; guest_csv");
  assert.equal(fields.length, 3);
  assert.deepEqual(fields.map((f) => f.key), ["couple_names", "date", "guest_csv"]);
  assert.equal(fields[0].maxLength, 30);
  assert.equal(fields[1].maxLength, 10);
  assert.equal(fields[2].kind, "textarea");
});

test("REAL CATALOGUE AUDIT: every engravingTemplateMeta.customerInputs string in the actual catalogue parses to at least one field, with no silently-dropped tokens", () => {
  const withMeta = ENGRAVING_CATALOGUE_DRAFT.filter((p) => p.engravingTemplateMeta);
  assert.ok(withMeta.length > 0, "the real engraving catalogue must have at least one entry to audit");
  for (const product of withMeta) {
    const spec = product.engravingTemplateMeta!.customerInputs;
    const rawTokenCount = spec.split(";").map((t) => t.trim()).filter(Boolean).length;
    const fields = parseCustomerInputs(spec);
    assert.equal(
      fields.length,
      rawTokenCount,
      `${product.slug}: customerInputs "${spec}" produced ${fields.length} fields, expected ${rawTokenCount} (a token was silently dropped -- parser doesn't recognize its shape)`,
    );
    for (const field of fields) {
      assert.ok(field.label.length > 0, `${product.slug}: field "${field.key}" got an empty label`);
    }
  }
});
