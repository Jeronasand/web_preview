import { mkdir, readdir, stat, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const packagesDir = path.join(rootDir, 'public', 'packages')
const manifestPath = path.join(rootDir, 'public', 'package-manifest.json')

async function pathExists(target) {
  try {
    await stat(target)
    return true
  } catch (error) {
    if (error?.code === 'ENOENT') return false
    throw error
  }
}

async function collectFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const files = []

  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name)

    if (entry.isDirectory()) {
      files.push(...(await collectFiles(absolutePath)))
      continue
    }

    if (entry.isFile()) {
      files.push(absolutePath)
    }
  }

  return files
}

async function discoverPackageDirectories(directory) {
  const entries = await readdir(directory, { withFileTypes: true })
  const packageDirectories = []
  const fileNames = new Set(entries.filter((entry) => entry.isFile()).map((entry) => entry.name))
  const htmlFiles = [...fileNames].filter((fileName) => fileName.toLowerCase().endsWith('.html')).sort()

  if (fileNames.has('index.html') || htmlFiles.length > 0) {
    packageDirectories.push(directory)
  }

  for (const entry of entries) {
    if (!entry.isDirectory()) continue
    packageDirectories.push(...(await discoverPackageDirectories(path.join(directory, entry.name))))
  }

  return packageDirectories
}

function toUrlPath(value) {
  return value.split(path.sep).map(encodeURIComponent).join('/')
}

async function buildPackageEntry(directory) {
  const files = await collectFiles(directory)
  const relativePath = path.relative(packagesDir, directory) || '.'
  const depth = relativePath === '.' ? 0 : relativePath.split(path.sep).length
  const entryFiles = files
    .map((filePath) => path.relative(directory, filePath))
    .filter((filePath) => filePath.toLowerCase().endsWith('.html'))
    .sort((left, right) => {
      if (left === 'index.html') return -1
      if (right === 'index.html') return 1
      return left.localeCompare(right)
    })

  const entryFile = entryFiles[0]
  let totalSize = 0
  let updatedAt = null

  for (const filePath of files) {
    const fileStat = await stat(filePath)
    totalSize += fileStat.size

    if (!updatedAt || fileStat.mtime > updatedAt) {
      updatedAt = fileStat.mtime
    }
  }

  const encodedPackagePath = relativePath === '.' ? '' : `${toUrlPath(relativePath)}/`

  return {
    id: relativePath,
    name: relativePath === '.' ? 'root' : path.basename(directory),
    relativePath,
    entryFile,
    entryUrl: `/packages/${encodedPackagePath}${toUrlPath(entryFile)}`,
    depth,
    fileCount: files.length,
    totalSize,
    updatedAt: updatedAt ? updatedAt.toISOString() : null,
  }
}

async function main() {
  await mkdir(packagesDir, { recursive: true })

  const packageDirectories = (await pathExists(packagesDir))
    ? await discoverPackageDirectories(packagesDir)
    : []

  const packages = await Promise.all(packageDirectories.map(buildPackageEntry))
  packages.sort((left, right) => left.relativePath.localeCompare(right.relativePath))

  const manifest = {
    generatedAt: new Date().toISOString(),
    root: 'public/packages',
    packages,
  }

  await writeFile(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`)
  console.log(`Generated ${path.relative(rootDir, manifestPath)} with ${packages.length} packages`)
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
