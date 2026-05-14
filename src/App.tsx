import { useEffect, useMemo, useRef, useState } from 'react'
import './App.css'

type PreviewMode = 'isolated' | 'compatible' | 'dapp'

type PackageEntry = {
  id: string
  name: string
  relativePath: string
  entryFile: string
  entryUrl: string
  depth: number
  fileCount: number
  totalSize: number
  updatedAt: string | null
}

type PackageManifest = {
  generatedAt: string
  root: string
  packages: PackageEntry[]
}

type TreeNode = {
  name: string
  path: string
  children: TreeNode[]
  entry?: PackageEntry
}

const emptyManifest: PackageManifest = {
  generatedAt: '',
  root: 'public/packages',
  packages: [],
}

function formatBytes(bytes: number) {
  if (bytes === 0) return '0 B'

  const units = ['B', 'KB', 'MB', 'GB']
  const exponent = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  const value = bytes / 1024 ** exponent

  return `${value.toFixed(value >= 10 || exponent === 0 ? 0 : 1)} ${units[exponent]}`
}

function formatDate(value: string | null) {
  if (!value) return 'No files'
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value))
}

function buildTree(packages: PackageEntry[]) {
  const root: TreeNode = {
    name: 'packages',
    path: '',
    children: [],
  }

  for (const packageEntry of packages) {
    const parts = packageEntry.relativePath.split('/').filter(Boolean)
    let cursor = root

    for (const part of parts) {
      let child = cursor.children.find((item) => item.name === part)

      if (!child) {
        const path = [cursor.path, part].filter(Boolean).join('/')
        child = {
          name: part,
          path,
          children: [],
        }
        cursor.children.push(child)
      }

      cursor = child
    }

    cursor.entry = packageEntry
  }

  const sortNode = (node: TreeNode) => {
    node.children.sort((left, right) => left.name.localeCompare(right.name))
    node.children.forEach(sortNode)
  }

  sortNode(root)
  return root
}

function getModeLabel(mode: PreviewMode) {
  if (mode === 'compatible') return 'Compatible'
  if (mode === 'dapp') return 'DApp'
  return 'Isolated'
}

function getSandbox(mode: PreviewMode) {
  const permissions = ['allow-forms', 'allow-popups', 'allow-popups-to-escape-sandbox', 'allow-scripts']

  if (mode === 'compatible' || mode === 'dapp') {
    permissions.push('allow-same-origin', 'allow-downloads', 'allow-modals')
  }

  return permissions.join(' ')
}

function getDappUrl(entry: PackageEntry) {
  const params = new URLSearchParams({
    mode: 'dapp',
    target: entry.entryUrl,
  })

  return `${window.location.pathname}?${params.toString()}`
}

function TreeView({
  node,
  selectedId,
  onSelect,
}: {
  node: TreeNode
  selectedId: string | null
  onSelect: (entry: PackageEntry) => void
}) {
  return (
    <ul className="tree">
      {node.children.map((child) => (
        <li key={child.path || child.name}>
          {child.entry ? (
            <button
              type="button"
              className={child.entry.id === selectedId ? 'tree-entry active' : 'tree-entry'}
              onClick={() => onSelect(child.entry as PackageEntry)}
            >
              <span>{child.name}</span>
              <small>{child.entry.entryFile}</small>
            </button>
          ) : (
            <details open>
              <summary>{child.name}</summary>
              <TreeView node={child} selectedId={selectedId} onSelect={onSelect} />
            </details>
          )}
        </li>
      ))}
    </ul>
  )
}

function useManifest() {
  const [manifest, setManifest] = useState<PackageManifest>(emptyManifest)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let isMounted = true

    fetch('/package-manifest.json', { cache: 'no-store' })
      .then((response) => {
        if (!response.ok) {
          throw new Error(`Manifest request failed with ${response.status}`)
        }
        return response.json() as Promise<PackageManifest>
      })
      .then((data) => {
        if (!isMounted) return
        setManifest(data)
        setError(null)
      })
      .catch((caughtError: unknown) => {
        if (!isMounted) return
        setError(caughtError instanceof Error ? caughtError.message : 'Unable to load manifest')
      })
      .finally(() => {
        if (isMounted) setIsLoading(false)
      })

    return () => {
      isMounted = false
    }
  }, [])

  return { manifest, isLoading, error }
}

function DappBridgePreview({
  target,
  selected,
}: {
  target: string | null
  selected: PackageEntry | null
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null)
  const [bridgeStatus, setBridgeStatus] = useState('Waiting for package frame')
  const providerAvailable = typeof window !== 'undefined' && Boolean(window.ethereum)

  useEffect(() => {
    const iframe = iframeRef.current
    if (!iframe || !target) return

    const handleLoad = () => {
      try {
        const targetWindow = iframe.contentWindow

        if (!targetWindow) {
          setBridgeStatus('Frame window is unavailable')
          return
        }

        if (!window.ethereum) {
          setBridgeStatus('No parent window.ethereum provider detected')
          return
        }

        Object.defineProperty(targetWindow, 'ethereum', {
          configurable: true,
          value: window.ethereum,
        })
        setBridgeStatus('window.ethereum bridged from parent page')
      } catch (error) {
        setBridgeStatus(error instanceof Error ? error.message : 'Provider bridge failed')
      }
    }

    iframe.addEventListener('load', handleLoad)
    return () => iframe.removeEventListener('load', handleLoad)
  }, [target])

  if (!target) {
    return (
      <main className="dapp-screen">
        <section className="empty-state">
          <h1>DApp preview</h1>
          <p>Missing target package URL.</p>
        </section>
      </main>
    )
  }

  return (
    <main className="dapp-screen">
      <header className="dapp-toolbar">
        <div>
          <p className="eyebrow">DApp mode</p>
          <h1>{selected?.name ?? 'External package'}</h1>
          <p>{target}</p>
        </div>
        <div className={providerAvailable ? 'status ok' : 'status'}>
          {providerAvailable ? 'Provider detected' : 'No provider'}
        </div>
      </header>
      <div className="bridge-status">{bridgeStatus}</div>
      <iframe
        ref={iframeRef}
        title="DApp package preview"
        src={target}
        sandbox={getSandbox('dapp')}
        allow="clipboard-read; clipboard-write; encrypted-media; fullscreen; payment; web-share"
      />
    </main>
  )
}

declare global {
  interface Window {
    ethereum?: unknown
  }
}

function App() {
  const { manifest, isLoading, error } = useManifest()
  const [query, setQuery] = useState('')
  const [mode, setMode] = useState<PreviewMode>('isolated')
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const urlParams = new URLSearchParams(window.location.search)
  const dappTarget = urlParams.get('mode') === 'dapp' ? urlParams.get('target') : null
  const dappSelected = dappTarget
    ? manifest.packages.find((packageEntry) => packageEntry.entryUrl === dappTarget) ?? null
    : null

  const filteredPackages = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase()

    if (!normalizedQuery) return manifest.packages

    return manifest.packages.filter((packageEntry) => {
      return [packageEntry.name, packageEntry.relativePath, packageEntry.entryFile]
        .join(' ')
        .toLowerCase()
        .includes(normalizedQuery)
    })
  }, [manifest.packages, query])

  const selected = useMemo(() => {
    if (selectedId) {
      const match = manifest.packages.find((packageEntry) => packageEntry.id === selectedId)
      if (match) return match
    }

    return filteredPackages[0] ?? null
  }, [filteredPackages, manifest.packages, selectedId])

  const tree = useMemo(() => buildTree(filteredPackages), [filteredPackages])
  const handleSelectPackage = (packageEntry: PackageEntry) => {
    setSelectedId(packageEntry.id)
  }

  if (dappTarget) {
    return <DappBridgePreview target={dappTarget} selected={dappSelected} />
  }

  return (
    <main className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <p className="eyebrow">Web Preview</p>
          <h1>Package browser</h1>
        </div>
        <label className="search">
          <span>Search packages</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="name, folder, entry"
          />
        </label>
        <section className="package-list" aria-label="Package tree">
          {isLoading ? <p className="muted">Loading manifest...</p> : null}
          {error ? <p className="error">{error}</p> : null}
          {!isLoading && !error && filteredPackages.length === 0 ? (
            <p className="muted">No packages found under public/packages.</p>
          ) : null}
          <TreeView node={tree} selectedId={selected?.id ?? null} onSelect={handleSelectPackage} />
        </section>
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">Selected package</p>
            <h2>{selected?.name ?? 'No package selected'}</h2>
          </div>
          {selected ? (
            <div className="actions" aria-label="Preview actions">
              <div className="segmented">
                {(['isolated', 'compatible', 'dapp'] as PreviewMode[]).map((previewMode) => (
                  <button
                    key={previewMode}
                    type="button"
                    className={mode === previewMode ? 'active' : ''}
                    onClick={() => setMode(previewMode)}
                  >
                    {getModeLabel(previewMode)}
                  </button>
                ))}
              </div>
              <a className="icon-button" href={selected.entryUrl} target="_blank" rel="noreferrer">
                New tab
              </a>
            </div>
          ) : null}
        </header>

        {selected ? (
          <>
            <dl className="metadata">
              <div>
                <dt>Path</dt>
                <dd>{selected.relativePath}</dd>
              </div>
              <div>
                <dt>Entry</dt>
                <dd>{selected.entryFile}</dd>
              </div>
              <div>
                <dt>Files</dt>
                <dd>{selected.fileCount}</dd>
              </div>
              <div>
                <dt>Size</dt>
                <dd>{formatBytes(selected.totalSize)}</dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd>{formatDate(selected.updatedAt)}</dd>
              </div>
            </dl>

            {mode === 'dapp' ? (
              <div className="dapp-launch">
                <p>DApp mode opens a dedicated static route and attempts to bridge a parent provider.</p>
                <a href={getDappUrl(selected)}>Open DApp mode</a>
              </div>
            ) : (
              <div className="preview-frame">
                <div className="frame-status">
                  <span>{getModeLabel(mode)} iframe</span>
                  <code>{selected.entryUrl}</code>
                </div>
                <iframe
                  title={`${selected.name} preview`}
                  src={selected.entryUrl}
                  sandbox={getSandbox(mode)}
                  allow="clipboard-read; clipboard-write; encrypted-media; fullscreen; payment; web-share"
                />
              </div>
            )}
          </>
        ) : (
          <section className="empty-state">
            <h2>No preview packages yet</h2>
            <p>Place built web packages under public/packages and run npm run manifest.</p>
          </section>
        )}
      </section>
    </main>
  )
}

export default App
