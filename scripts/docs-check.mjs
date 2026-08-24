import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, posix, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const repositoryRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ignoredDirectories = new Set(['.git', 'coverage', 'dist', 'node_modules'])
const errors = []
const documents = findMarkdownFiles(repositoryRoot).map(readDocument)

validateDocuments(documents)
failIfErrors()

const changedPaths = getChangedPaths()
validateChangedDocumentDates(documents, changedPaths)
failIfErrors()
const triggeredDocuments = findTriggeredDocuments(documents, changedPaths)

console.log(`✅ Documentation validation passed (${documents.length} Markdown files).`)

if (changedPaths.length === 0) {
  console.log('ℹ️ No Git working-tree changes; no documentation review is required.')
  process.exit(0)
}

console.log(
  `🔍 Checked ${changedPaths.length} changed path${changedPaths.length === 1 ? '' : 's'} against doc_sync triggers.`
)

if (triggeredDocuments.length === 0) {
  console.log('ℹ️ No documentation triggers matched the current changes.')
  process.exit(0)
}

const documentsForReview = triggeredDocuments.filter(({ document }) => !changedPaths.includes(document.path))

if (documentsForReview.length === 0) {
  console.log('✅ All triggered documentation is already updated in the working tree.')
  process.exit(0)
}

console.error(
  `❌ Documentation check failed: ${documentsForReview.length} unchanged document${documentsForReview.length === 1 ? ' requires' : 's require'} review.`
)

for (const { document, matches } of documentsForReview) {
  console.error(`\n${document.path}`)
  console.error('  Triggered by:')

  for (const { changedPath, trigger } of matches) {
    console.error(`    - ${changedPath} (matches ${trigger})`)
  }

  console.error('  Review:')

  for (const instruction of document.instructions) {
    console.error(`    - ${instruction}`)
  }
}

console.error(`\nUpdate each affected document and set last_updated to ${formatLocalDate(new Date())}.`)
process.exit(1)

function failIfErrors() {
  if (errors.length === 0) {
    return
  }

  console.error(`❌ Documentation check failed with ${errors.length} error${errors.length === 1 ? '' : 's'}:`)

  for (const error of errors) {
    console.error(`- ${error}`)
  }

  process.exit(1)
}

function findMarkdownFiles(directory) {
  const files = []

  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (entry.isDirectory() && ignoredDirectories.has(entry.name)) {
      continue
    }

    const absolutePath = resolve(directory, entry.name)

    if (entry.isDirectory()) {
      files.push(...findMarkdownFiles(absolutePath))
    } else if (entry.isFile() && entry.name.endsWith('.md')) {
      files.push(absolutePath)
    }
  }

  return files.sort()
}

function readDocument(absolutePath) {
  const path = toRepositoryPath(absolutePath)
  const content = readFileSync(absolutePath, 'utf8')
  const metadata = parseFrontMatter(path, content)

  return { absolutePath, path, content, ...metadata }
}

function parseFrontMatter(path, content) {
  const lines = content.split(/\r?\n/)

  if (lines[0] !== '---') {
    errors.push(`${path}: missing opening YAML front matter delimiter`)
    return { title: undefined, lastUpdated: undefined, triggers: [], instructions: [] }
  }

  const closingIndex = lines.indexOf('---', 1)

  if (closingIndex === -1) {
    errors.push(`${path}: missing closing YAML front matter delimiter`)
    return { title: undefined, lastUpdated: undefined, triggers: [], instructions: [] }
  }

  const frontMatter = lines.slice(1, closingIndex)
  const title = readScalar(frontMatter, 'title')
  const lastUpdated = readScalar(frontMatter, 'last_updated')
  const docSyncIndex = frontMatter.findIndex((line) => line === 'doc_sync:')

  if (!title) {
    errors.push(`${path}: front matter requires a non-empty title`)
  }

  if (!lastUpdated) {
    errors.push(`${path}: front matter requires last_updated`)
  }

  if (docSyncIndex === -1) {
    errors.push(`${path}: front matter requires doc_sync`)
  }

  return {
    title,
    lastUpdated,
    triggers: readIndentedList(frontMatter, docSyncIndex, 'triggers'),
    instructions: readIndentedList(frontMatter, docSyncIndex, 'instructions')
  }
}

function readScalar(lines, key) {
  const prefix = `${key}:`
  const line = lines.find((candidate) => candidate.startsWith(prefix))
  return line ? unquote(line.slice(prefix.length).trim()) : undefined
}

function readIndentedList(lines, parentIndex, key) {
  if (parentIndex === -1) {
    return []
  }

  const heading = `  ${key}:`
  const startIndex = lines.findIndex((line, index) => index > parentIndex && line === heading)

  if (startIndex === -1) {
    return []
  }

  const values = []

  for (let index = startIndex + 1; index < lines.length; index += 1) {
    const line = lines[index]

    if (!line.startsWith('    - ')) {
      break
    }

    values.push(unquote(line.slice(6).trim()))
  }

  return values
}

function unquote(value) {
  if (
    value.length >= 2 &&
    ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'")))
  ) {
    return value.slice(1, -1)
  }

  return value
}

function validateDocuments(items) {
  const today = formatLocalDate(new Date())

  for (const document of items) {
    if (document.lastUpdated && !isValidDate(document.lastUpdated)) {
      errors.push(`${document.path}: last_updated must be a valid YYYY-MM-DD date`)
    } else if (document.lastUpdated > today) {
      errors.push(`${document.path}: last_updated cannot be in the future (${document.lastUpdated})`)
    }

    if (document.triggers.length === 0) {
      errors.push(`${document.path}: doc_sync.triggers requires at least one path pattern`)
    }

    if (document.instructions.length === 0) {
      errors.push(`${document.path}: doc_sync.instructions requires at least one instruction`)
    }

    for (const trigger of document.triggers) {
      validateTrigger(document.path, trigger)
    }

    validateLinks(document)
  }
}

function validateTrigger(documentPath, trigger) {
  if (!trigger || trigger.startsWith('/') || trigger.includes('\\') || trigger.split('/').includes('..')) {
    errors.push(`${documentPath}: invalid repository-relative trigger "${trigger}"`)
    return
  }

  if (/[*]/.test(trigger) && /(^|[^*])\*{3,}|\*{3,}([^*]|$)/.test(trigger)) {
    errors.push(`${documentPath}: trigger supports only * and ** wildcards: "${trigger}"`)
    return
  }

  const wildcardIndex = trigger.indexOf('*')
  const stablePart = wildcardIndex === -1 ? trigger : trigger.slice(0, wildcardIndex)
  const stablePath =
    wildcardIndex === -1 ? stablePart : stablePart.endsWith('/') ? stablePart.slice(0, -1) : posix.dirname(stablePart)
  const target = resolve(repositoryRoot, stablePath === '.' ? '' : stablePath)

  if (!existsSync(target)) {
    errors.push(`${documentPath}: trigger has no existing stable path: "${trigger}"`)
  }
}

function validateLinks(document) {
  const linkPattern = /!?\[[^\]]*\]\(([^)]+)\)/g

  for (const match of document.content.matchAll(linkPattern)) {
    const rawTarget = match[1].trim()

    if (/^(?:https?:|mailto:|#)/.test(rawTarget)) {
      continue
    }

    const targetWithoutTitle = rawTarget.startsWith('<')
      ? rawTarget.slice(1, rawTarget.indexOf('>'))
      : rawTarget.split(/\s+["']/)[0]
    const fileTarget = targetWithoutTitle.split('#')[0]

    if (!fileTarget) {
      continue
    }

    let decodedTarget

    try {
      decodedTarget = decodeURIComponent(fileTarget)
    } catch {
      errors.push(`${document.path}: link contains invalid URL encoding: "${rawTarget}"`)
      continue
    }

    if (!existsSync(resolve(dirname(document.absolutePath), decodedTarget))) {
      errors.push(`${document.path}: relative link does not resolve: "${rawTarget}"`)
    }
  }
}

function getChangedPaths() {
  let output

  try {
    output = execFileSync('git', ['status', '--porcelain=v1', '-z', '--untracked-files=all'], {
      cwd: repositoryRoot,
      encoding: 'utf8'
    })
  } catch (error) {
    errors.push(`unable to inspect Git changes: ${error instanceof Error ? error.message : String(error)}`)
    return []
  }

  const entries = output.split('\0')
  const paths = new Set()

  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index]

    if (!entry) {
      continue
    }

    const status = entry.slice(0, 2)
    paths.add(normalizePath(entry.slice(3)))

    if (/[RC]/.test(status)) {
      index += 1

      if (entries[index]) {
        paths.add(normalizePath(entries[index]))
      }
    }
  }

  return [...paths].sort()
}

function validateChangedDocumentDates(items, changedPaths) {
  const today = formatLocalDate(new Date())

  for (const document of items) {
    if (changedPaths.includes(document.path) && document.lastUpdated !== today) {
      errors.push(`${document.path}: changed Markdown must set last_updated to ${today}`)
    }
  }
}

function findTriggeredDocuments(items, changedPaths) {
  return items
    .map((document) => ({
      document,
      matches: document.triggers.flatMap((trigger) => {
        const matches = changedPaths
          .filter((changedPath) => globMatches(trigger, changedPath))
          .map((changedPath) => ({ changedPath, trigger }))
        return matches
      })
    }))
    .filter(({ matches }) => matches.length > 0)
    .sort((left, right) => left.document.path.localeCompare(right.document.path))
}

function globMatches(pattern, path) {
  let expression = '^'

  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index]

    if (character === '*' && pattern[index + 1] === '*') {
      if (pattern[index + 2] === '/') {
        expression += '(?:.*/)?'
        index += 2
      } else {
        expression += '.*'
        index += 1
      }
    } else if (character === '*') {
      expression += '[^/]*'
    } else {
      expression += escapeRegExp(character)
    }
  }

  return new RegExp(`${expression}$`).test(path)
}

function escapeRegExp(value) {
  return value.replace(/[|\\{}()[\]^$+?.]/g, '\\$&')
}

function isValidDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false
  }

  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))

  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
}

function formatLocalDate(date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function toRepositoryPath(absolutePath) {
  return normalizePath(relative(repositoryRoot, absolutePath))
}

function normalizePath(path) {
  return sep === '/' ? path : path.split(sep).join('/')
}
