// Wave 3: CSV import. This parser is the exact inverse of the Insights export
// (toCsv in lib/insights.ts): the same header, the same quoting rules
// (RFC 4180 - quote cells containing commas, quotes or newlines, double the
// quotes inside), so an export can be re-imported byte-for-byte. A 4-column
// minimal header (date,subject,minutes,confidence) is accepted too for
// hand-written files.
//
// Every parsed row runs through the SAME validateSessionForm rule table the
// add-session form uses - an import can never smuggle in a record the form
// would have rejected, and the messages are the form's own. id / createdAt /
// updatedAt are ignored on purpose: the provider mints fresh ones so imported
// rows behave exactly like newly logged sessions.

import { MESSAGES, validateSessionForm } from './validation.ts'
import type { SessionFormErrors, SessionFormValues } from './types.ts'

/** Hard cap on parsed rows - a giant paste must never freeze the tab. */
export const CSV_MAX_ROWS = 2000

/** The exact header of the app's own export (CSV_COLUMNS in insights.ts). */
const FULL_HEADER = ['id', 'date', 'subject', 'minutes', 'confidence', 'createdat', 'updatedat']

/** The minimal hand-written variant: just the four spec fields. */
const MINIMAL_HEADER = ['date', 'subject', 'minutes', 'confidence']

/** One parsed data line: the raw form values plus the form's own verdict. */
export interface CsvRow {
  /** 1-based physical line the record starts on (used in skip reasons). */
  line: number
  values: SessionFormValues
  errors: SessionFormErrors
}

/** Header mismatch (with the exact message) or the rows in file order. */
export type CsvParseResult = { ok: false; error: string } | { ok: true; rows: CsvRow[] }

/** One physical record as split by the tokenizer, before any interpretation. */
interface RawRecord {
  line: number
  cells: string[]
}

/**
 * RFC 4180-ish tokenizer over the whole input: CRLF / CR / LF endings,
 * quoted cells, "" escapes and commas inside quotes - including newlines
 * INSIDE quoted cells, which the export produces for subjects that contain
 * them. An unterminated quote is treated defensively, like Python's csv
 * module: the cell simply runs on (the row then fails validation with an
 * honest message instead of crashing the import).
 */
function tokenize(raw: string): RawRecord[] {
  const records: RawRecord[] = []
  let cells: string[] = []
  let cell = ''
  let inQuotes = false
  let line = 1
  let startLine = 1
  let i = 0

  // Close the current record at a line ending (CRLF counts as ONE ending).
  const endRecord = (consume: number) => {
    cells.push(cell)
    records.push({ line: startLine, cells })
    cells = []
    cell = ''
    line += 1
    startLine = line
    i += consume
  }

  while (i < raw.length) {
    const ch = raw[i]
    if (inQuotes) {
      if (ch === '"') {
        if (raw[i + 1] === '"') {
          cell += '"' // "" inside a quoted cell is a literal quote
          i += 2
        } else {
          inQuotes = false
          i += 1
        }
      } else if (ch === '\r') {
        // A newline inside quotes is cell content - the export relies on it
        // for multi-line subjects.
        if (raw[i + 1] === '\n') {
          cell += '\r\n'
          i += 2
        } else {
          cell += '\r'
          i += 1
        }
        line += 1
      } else if (ch === '\n') {
        cell += '\n'
        line += 1
        i += 1
      } else {
        cell += ch
        i += 1
      }
    } else if (ch === '"' && cell === '') {
      // A quote opens a quoted cell only at the very start of the cell.
      inQuotes = true
      i += 1
    } else if (ch === ',') {
      cells.push(cell)
      cell = ''
      i += 1
    } else if (ch === '\r') {
      endRecord(raw[i + 1] === '\n' ? 2 : 1)
    } else if (ch === '\n') {
      endRecord(1)
    } else {
      cell += ch
      i += 1
    }
  }
  // The final record when the input does not end with a newline.
  if (cell !== '' || cells.length > 0) {
    cells.push(cell)
    records.push({ line: startLine, cells })
  }
  return records
}

/** A record with no content at all (an empty or whitespace-only line). */
function isBlankRecord(record: RawRecord): boolean {
  return record.cells.every((c) => c.trim() === '')
}

/**
 * Parse CSV text into validated rows. The first non-empty line must be the
 * export header (id,date,subject,minutes,confidence,createdAt,updatedAt) or
 * the minimal 4-column variant - anything else is a header mismatch. Data
 * rows keep their raw cell strings and receive the form's exact verdicts;
 * invalid rows are returned (with messages), never hidden. At most
 * CSV_MAX_ROWS rows come back; the caller shows the truncation note.
 */
export function parseCsvSessions(raw: string, today: string): CsvParseResult {
  const records = tokenize(raw)

  // The first non-empty line is the header.
  const headerIndex = records.findIndex((r) => !isBlankRecord(r))
  if (headerIndex === -1) {
    return { ok: false, error: MESSAGES.CSV_HEADER }
  }
  const header = records[headerIndex].cells.map((c) => c.trim().toLowerCase())
  const matches = (expected: string[]) =>
    header.length === expected.length && expected.every((name, i) => name === header[i])
  const isFull = matches(FULL_HEADER)
  const isMinimal = !isFull && matches(MINIMAL_HEADER)
  if (!isFull && !isMinimal) {
    return { ok: false, error: MESSAGES.CSV_HEADER }
  }

  // Column positions: the export layout, or the 4-column minimal variant.
  const dateIdx = isFull ? 1 : 0
  const subjectIdx = isFull ? 2 : 1
  const minutesIdx = isFull ? 3 : 2
  const confidenceIdx = isFull ? 4 : 3
  // Short rows read as '' in the missing columns - validation catches them.
  const at = (cells: string[], index: number) => (index < cells.length ? cells[index] : '')

  const rows: CsvRow[] = []
  for (let r = headerIndex + 1; r < records.length; r++) {
    const record = records[r]
    if (isBlankRecord(record)) continue // completely blank lines are skipped
    const values: SessionFormValues = {
      date: at(record.cells, dateIdx),
      subject: at(record.cells, subjectIdx),
      minutes: at(record.cells, minutesIdx),
      confidence: at(record.cells, confidenceIdx),
    }
    // The SAME rule table the form uses - messages included, verbatim.
    rows.push({ line: record.line, values, errors: validateSessionForm(values, today) })
    if (rows.length >= CSV_MAX_ROWS) break // the caller notes the truncation
  }
  return { ok: true, rows }
}
