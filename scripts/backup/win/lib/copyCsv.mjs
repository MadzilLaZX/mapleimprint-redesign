// Parses the output of Postgres's own `COPY ... TO STDOUT WITH (FORMAT csv, HEADER false)` --
// NOT a generic line-split CSV parser, but one that follows Postgres's exact COPY CSV rules:
// fields are comma-separated, a field needing a literal comma/quote/newline is wrapped in double
// quotes with internal quotes doubled ("" -> "), rows end at a newline that is NOT inside an open
// quoted field (a quoted field may contain a real embedded newline as literal data -- e.g. a
// customer's multi-line contact message -- and that must NOT be mistaken for a row break), and --
// the rule that actually matters most here -- an UNQUOTED empty field means SQL NULL, while a
// QUOTED empty field ("") means a real empty string. Needed because this restore path uses
// parameterized INSERT instead of COPY FROM (see pgRestore.mjs's own header for why), so this file
// is standing in for what COPY's own parser would otherwise do internally. A naive `content.split
// ("\n")` would silently corrupt any row whose field contains a real embedded newline -- this
// scans the whole document character-by-character, tracking quote state, specifically to avoid
// that.

/** Parses full COPY-CSV document text into rows of { value, isNull } fields. */
export function parseCopyCsvContent(content) {
  const rows = [];
  let row = [];
  let field = "";
  let fieldIsQuoted = false;
  let inQuotes = false;
  let i = 0;
  const n = content.length;

  function endField() {
    row.push({ value: field, isNull: !fieldIsQuoted && field === "" });
    field = "";
    fieldIsQuoted = false;
  }
  function endRow() {
    endField();
    rows.push(row);
    row = [];
  }

  while (i < n) {
    const c = content[i];
    if (inQuotes) {
      if (c === '"') {
        if (content[i + 1] === '"') {
          field += '"';
          i += 2;
          continue;
        }
        inQuotes = false;
        i++;
        continue;
      }
      field += c;
      i++;
      continue;
    }
    if (c === '"' && field === "") {
      inQuotes = true;
      fieldIsQuoted = true;
      i++;
      continue;
    }
    if (c === ",") {
      endField();
      i++;
      continue;
    }
    if (c === "\n") {
      // A lone \n (COPY's own line terminator) or the \n half of \r\n -- either way, not inside
      // quotes, so this ends the row. A trailing \r (if present) was already consumed as regular
      // field content by the \r branch below, which strips it -- see that branch's comment.
      endRow();
      i++;
      continue;
    }
    if (c === "\r" && content[i + 1] === "\n") {
      // Treat \r\n as the row terminator together -- don't let a bare \r leak into the last field.
      i++;
      continue;
    }
    field += c;
    i++;
  }
  // A real COPY TO output always ends with a trailing newline after the last row; if the file
  // genuinely doesn't (e.g. hand-edited), still commit whatever's left rather than silently
  // dropping the final row.
  if (field !== "" || row.length > 0) endRow();

  return rows;
}
