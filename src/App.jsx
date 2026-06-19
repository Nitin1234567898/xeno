import { useMemo, useState } from 'react'
import './App.css'

const DEFAULT_PHONE_RULES = [
  { code: 'IN', name: 'India', digits: 10 },
  { code: 'SG', name: 'Singapore', digits: 8 },
  { code: 'US', name: 'United States', digits: 10 },
  { code: 'GB', name: 'United Kingdom', digits: 10 },
  { code: 'AE', name: 'United Arab Emirates', digits: 9 },
]

const DEFAULT_DATE_FORMATS = ['YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY', 'YYYY/MM/DD']
const DEFAULT_TIME_FORMATS = ['HH:mm:ss', 'HH:mm']

const REQUIRED_FIELDS = [
  'order_id',
  'product_id',
  'product_name',
  'quantity',
  'amount',
  'payment_mode',
  'country_code',
  'phone',
]

const SAMPLE_CSV = `order_id,product_id,product_name,quantity,amount,currency,payment_mode,country_code,phone,order_date,order_time
ORD-1001,SKU-01,Keyboard,2,1499.50,INR,card,IN,9876543210,2026-06-18,14:30:00
ORD-1002,SKU-02,Mouse,1,39.90,SGD,wallet,SG,91234567,18/06/2026,09:10
ORD-1003,SKU-03,Monitor,0,-200,USD,cash,US,12345,06/18/2026,25:20`

function parseCsv(text) {
  const rows = []
  let row = []
  let field = ''
  let insideQuotes = false

  for (let index = 0; index < text.length; index += 1) {
    const char = text[index]
    const nextChar = text[index + 1]

    if (char === '"') {
      if (insideQuotes && nextChar === '"') {
        field += '"'
        index += 1
      } else {
        insideQuotes = !insideQuotes
      }
      continue
    }

    if (char === ',' && !insideQuotes) {
      row.push(field)
      field = ''
      continue
    }

    if ((char === '\n' || char === '\r') && !insideQuotes) {
      if (char === '\r' && nextChar === '\n') {
        index += 1
      }
      row.push(field)
      if (row.some((value) => value.trim() !== '')) {
        rows.push(row)
      }
      row = []
      field = ''
      continue
    }

    field += char
  }

  row.push(field)
  if (row.some((value) => value.trim() !== '')) {
    rows.push(row)
  }

  if (rows.length === 0) {
    return { headers: [], records: [] }
  }

  const headers = rows[0].map((header) => header.trim())
  const records = rows.slice(1).map((values, rowIndex) => {
    const record = {}
    headers.forEach((header, index) => {
      record[header] = values[index] ?? ''
    })
    return { record, rowNumber: rowIndex + 2 }
  })

  return { headers, records }
}

function escapeCsvValue(value) {
  const output = String(value ?? '')
  if (/[",\n\r]/.test(output)) {
    return `"${output.replaceAll('"', '""')}"`
  }
  return output
}

function toCsv(headers, records) {
  const csvRows = [headers.map(escapeCsvValue).join(',')]
  records.forEach((record) => {
    csvRows.push(headers.map((header) => escapeCsvValue(record[header])).join(','))
  })
  return csvRows.join('\n')
}

function downloadTextFile(filename, content) {
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

function normalizeHeader(header) {
  return header.trim().toLowerCase().replace(/[\s-]+/g, '_')
}

function findHeader(headers, candidates) {
  const normalized = headers.map((header) => [header, normalizeHeader(header)])
  return normalized.find(([, header]) => candidates.some((candidate) => header === candidate || header.includes(candidate)))?.[0]
}

function getField(record, headers, candidates) {
  const header = findHeader(headers, candidates)
  return header ? record[header] : ''
}

function isValidDatePart(year, month, day) {
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function validateDate(value, formats) {
  if (!value) return true
  const trimmed = value.trim()

  return formats.some((format) => {
    if (format === 'ISO_8601') {
      return !Number.isNaN(Date.parse(trimmed))
    }

    const formatParts = format.split(/[-/]/)
    const valueParts = trimmed.split(/[-/]/)
    if (formatParts.length !== 3 || valueParts.length !== 3) return false

    const mapped = {}
    formatParts.forEach((part, index) => {
      mapped[part] = Number(valueParts[index])
    })

    if (!mapped.YYYY || !mapped.MM || !mapped.DD) return false
    return isValidDatePart(mapped.YYYY, mapped.MM, mapped.DD)
  })
}

function validateTime(value, formats) {
  if (!value) return true
  const trimmed = value.trim()

  return formats.some((format) => {
    if (format === 'HH:mm:ss') return /^([01]\d|2[0-3]):[0-5]\d:[0-5]\d$/.test(trimmed)
    if (format === 'HH:mm') return /^([01]\d|2[0-3]):[0-5]\d$/.test(trimmed)
    if (format === 'hh:mm A') return /^(0?[1-9]|1[0-2]):[0-5]\d\s?(AM|PM)$/i.test(trimmed)
    return false
  })
}

function normalizePhone(value) {
  return String(value ?? '').replace(/\D/g, '')
}

function buildRuleMap(rules) {
  return rules.reduce((map, rule) => {
    const code = rule.code.trim().toUpperCase()
    if (code && Number(rule.digits) > 0) {
      map[code] = Number(rule.digits)
    }
    return map
  }, {})
}

function validateRecord({ record, rowNumber }, headers, config) {
  const cleaned = {}
  const errors = []
  const normalizedHeaders = headers.map(normalizeHeader)

  headers.forEach((header) => {
    cleaned[header] = String(record[header] ?? '').trim()
  })

  REQUIRED_FIELDS.forEach((requiredField) => {
    if (!normalizedHeaders.includes(requiredField)) {
      errors.push(`Missing required column: ${requiredField}`)
    }
  })

  headers.forEach((header) => {
    if (cleaned[header].length > config.maxFieldLength) {
      errors.push(`${header} exceeds ${config.maxFieldLength} characters`)
    }
  })

  const country = getField(cleaned, headers, ['country_code', 'country']).trim().toUpperCase()
  const phoneHeader = findHeader(headers, ['phone', 'mobile', 'contact_number'])
  if (phoneHeader) {
    const normalizedPhone = normalizePhone(cleaned[phoneHeader])
    cleaned[phoneHeader] = normalizedPhone
    const expectedDigits = config.phoneRules[country]

    if (!country) {
      errors.push('Country code is required for phone validation')
    } else if (!expectedDigits) {
      errors.push(`No phone rule configured for country code ${country}`)
    } else if (normalizedPhone.length !== expectedDigits) {
      errors.push(`Phone must be ${expectedDigits} digits for ${country}`)
    }
  }

  headers.forEach((header) => {
    const normalizedHeader = normalizeHeader(header)
    const value = cleaned[header]

    if (!value && config.requiredColumns.has(normalizedHeader)) {
      errors.push(`${header} is required`)
    }

    if (normalizedHeader.includes('date') && !validateDate(value, config.dateFormats)) {
      errors.push(`${header} does not match allowed date formats`)
    }

    if (normalizedHeader.includes('time') && !normalizedHeader.includes('timezone') && !validateTime(value, config.timeFormats)) {
      errors.push(`${header} does not match allowed time formats`)
    }

    if (['quantity', 'qty', 'item_quantity'].includes(normalizedHeader)) {
      const quantity = Number(value)
      if (!Number.isInteger(quantity) || quantity <= 0) {
        errors.push(`${header} must be a positive whole number`)
      }
    }

    if (['amount', 'price', 'unit_price', 'total_amount', 'payment_amount'].includes(normalizedHeader)) {
      const amount = Number(value)
      if (Number.isNaN(amount) || amount < 0) {
        errors.push(`${header} must be a valid non-negative number`)
      }
    }

    if (normalizedHeader === 'currency' && value && !/^[A-Z]{3}$/.test(value)) {
      errors.push('Currency must be a 3-letter ISO-style code')
    }

    if (normalizedHeader.includes('email') && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
      errors.push(`${header} must be a valid email`)
    }
  })

  return {
    rowNumber,
    cleaned,
    errors: [...new Set(errors)],
  }
}

function splitIntoChunks(records, size) {
  const chunks = []
  for (let index = 0; index < records.length; index += size) {
    chunks.push(records.slice(index, index + size))
  }
  return chunks
}

function App() {
  const [fileName, setFileName] = useState('')
  const [headers, setHeaders] = useState([])
  const [validRows, setValidRows] = useState([])
  const [invalidRows, setInvalidRows] = useState([])
  const [summary, setSummary] = useState(null)
  const [phoneRules, setPhoneRules] = useState(DEFAULT_PHONE_RULES)
  const [dateFormats, setDateFormats] = useState(DEFAULT_DATE_FORMATS.join(', '))
  const [timeFormats, setTimeFormats] = useState(DEFAULT_TIME_FORMATS.join(', '))
  const [chunkSize, setChunkSize] = useState(1000)
  const [maxFieldLength, setMaxFieldLength] = useState(500)
  const [status, setStatus] = useState('Upload a CSV file to start validation.')

  const chunks = useMemo(() => splitIntoChunks(validRows, Number(chunkSize) || 1000), [validRows, chunkSize])

  const processCsv = (csvText, incomingFileName = 'transactions.csv') => {
    const parsed = parseCsv(csvText)
    const resolvedDateFormats = dateFormats.split(',').map((format) => format.trim()).filter(Boolean)
    const resolvedTimeFormats = timeFormats.split(',').map((format) => format.trim()).filter(Boolean)
    const config = {
      phoneRules: buildRuleMap(phoneRules),
      dateFormats: resolvedDateFormats,
      timeFormats: resolvedTimeFormats,
      maxFieldLength: Number(maxFieldLength) || 500,
      requiredColumns: new Set(REQUIRED_FIELDS),
    }

    if (parsed.headers.length === 0) {
      setStatus('The file is empty or not a valid CSV.')
      setHeaders([])
      setValidRows([])
      setInvalidRows([])
      setSummary(null)
      return
    }

    const checkedRows = parsed.records.map((row) => validateRecord(row, parsed.headers, config))
    const nextValidRows = checkedRows.filter((row) => row.errors.length === 0).map((row) => row.cleaned)
    const nextInvalidRows = checkedRows.filter((row) => row.errors.length > 0)

    setFileName(incomingFileName)
    setHeaders(parsed.headers)
    setValidRows(nextValidRows)
    setInvalidRows(nextInvalidRows)
    setSummary({
      total: parsed.records.length,
      valid: nextValidRows.length,
      invalid: nextInvalidRows.length,
    })
    setStatus(`Processed ${parsed.records.length} rows from ${incomingFileName}.`)
  }

  const handleFileUpload = async (event) => {
    const file = event.target.files?.[0]
    if (!file) return

    if (!file.name.toLowerCase().endsWith('.csv')) {
      setStatus('Please upload a CSV file.')
      return
    }

    setStatus('Reading file...')
    processCsv(await file.text(), file.name)
  }

  const updatePhoneRule = (index, key, value) => {
    setPhoneRules((currentRules) => {
      const nextRules = [...currentRules]
      nextRules[index] = { ...nextRules[index], [key]: value }
      return nextRules
    })
  }

  const invalidReportHeaders = ['row_number', 'errors', ...headers]
  const invalidReportRows = invalidRows.map((row) => ({
    row_number: row.rowNumber,
    errors: row.errors.join('; '),
    ...row.cleaned,
  }))

  return (
    <main className="app-shell">
      <section className="header">
        <h1>Transaction Data Validator</h1>
        <p>Upload transaction CSV files, validate country-specific phone numbers, dates, times, and common order/product/payment fields, then download clean outputs.</p>
      </section>

      <section className="panel">
        <h2>1. Upload CSV</h2>
        <div className="upload-row">
          <input type="file" accept=".csv,text/csv" onChange={handleFileUpload} />
          <button type="button" onClick={() => processCsv(SAMPLE_CSV, 'sample-transactions.csv')}>
            Load sample data
          </button>
        </div>
        <p className="status">{status}</p>
      </section>

      <section className="panel">
        <h2>2. Validation settings</h2>
        <div className="settings-grid">
          <label>
            Date formats
            <input value={dateFormats} onChange={(event) => setDateFormats(event.target.value)} />
          </label>
          <label>
            Time formats
            <input value={timeFormats} onChange={(event) => setTimeFormats(event.target.value)} />
          </label>
          <label>
            Chunk size
            <input type="number" min="1" value={chunkSize} onChange={(event) => setChunkSize(event.target.value)} />
          </label>
          <label>
            Max field length
            <input type="number" min="1" value={maxFieldLength} onChange={(event) => setMaxFieldLength(event.target.value)} />
          </label>
        </div>

        <div className="rules-header">
          <h3>Country phone rules</h3>
          <button type="button" onClick={() => setPhoneRules([...phoneRules, { code: '', name: '', digits: 10 }])}>
            Add country
          </button>
        </div>
        <div className="rules-table">
          {phoneRules.map((rule, index) => (
            <div className="rule-row" key={`${rule.code}-${index}`}>
              <input aria-label="Country code" value={rule.code} onChange={(event) => updatePhoneRule(index, 'code', event.target.value)} placeholder="Code" />
              <input aria-label="Country name" value={rule.name} onChange={(event) => updatePhoneRule(index, 'name', event.target.value)} placeholder="Country" />
              <input aria-label="Phone digits" type="number" min="1" value={rule.digits} onChange={(event) => updatePhoneRule(index, 'digits', event.target.value)} placeholder="Digits" />
              <button type="button" onClick={() => setPhoneRules(phoneRules.filter((_, ruleIndex) => ruleIndex !== index))}>
                Remove
              </button>
            </div>
          ))}
        </div>
      </section>

      {summary && (
        <section className="panel">
          <h2>3. Results</h2>
          <div className="summary-grid">
            <div><strong>{summary.total}</strong><span>Total rows</span></div>
            <div><strong>{summary.valid}</strong><span>Valid rows</span></div>
            <div><strong>{summary.invalid}</strong><span>Invalid rows</span></div>
            <div><strong>{chunks.length}</strong><span>Output chunks</span></div>
          </div>

          <div className="actions">
            <button type="button" disabled={validRows.length === 0} onClick={() => downloadTextFile('cleaned-transactions.csv', toCsv(headers, validRows))}>
              Download cleaned CSV
            </button>
            <button type="button" disabled={invalidRows.length === 0} onClick={() => downloadTextFile('validation-errors.csv', toCsv(invalidReportHeaders, invalidReportRows))}>
              Download error report
            </button>
            <button
              type="button"
              disabled={validRows.length === 0}
              onClick={() => chunks.forEach((chunk, index) => downloadTextFile(`cleaned-${index + 1}-of-${chunks.length}.csv`, toCsv(headers, chunk)))}
            >
              Download all chunks
            </button>
          </div>

          <h3>Invalid row preview</h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Row</th>
                  <th>Errors</th>
                </tr>
              </thead>
              <tbody>
                {invalidRows.slice(0, 25).map((row) => (
                  <tr key={row.rowNumber}>
                    <td>{row.rowNumber}</td>
                    <td>{row.errors.join('; ')}</td>
                  </tr>
                ))}
                {invalidRows.length === 0 && (
                  <tr>
                    <td colSpan="2">No invalid rows found.</td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <p className="meta">File: {fileName}. Preview shows up to 25 invalid rows.</p>
        </section>
      )}
    </main>
  )
}

export default App
