import { useState, useEffect } from 'react'
import { searchMemory } from '../api'
import type { MemoryEntry } from '../types'

function useDebounce<T>(value: T, delay: number): T {
  const [debouncedValue, setDebouncedValue] = useState<T>(value)

  useEffect(() => {
    const handler = setTimeout(() => setDebouncedValue(value), delay)
    return () => clearTimeout(handler)
  }, [value, delay])

  return debouncedValue
}

const TYPE_COLORS: Record<string, string> = {
  fact: 'bg-blue-600/20 text-blue-400',
  preference: 'bg-purple-600/20 text-purple-400',
  context: 'bg-green-600/20 text-green-400',
  conversation: 'bg-yellow-600/20 text-yellow-400',
}

function typeBadgeClass(type: string): string {
  return TYPE_COLORS[type] ?? 'bg-gray-700 text-gray-400'
}

export function MemoryPanel() {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<MemoryEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const debouncedQuery = useDebounce(query, 300)

  useEffect(() => {
    if (!debouncedQuery.trim()) {
      setResults([])
      setError(null)
      return
    }

    setLoading(true)
    setError(null)

    searchMemory(debouncedQuery)
      .then((data) => {
        setResults(data)
      })
      .catch((err: unknown) => {
        const message = err instanceof Error ? err.message : 'Search failed'
        setError(message)
        setResults([])
      })
      .finally(() => setLoading(false))
  }, [debouncedQuery])

  return (
    <div className="flex flex-col h-full">
      <div className="px-6 py-4 border-b border-gray-800 shrink-0">
        <h2 className="text-lg font-semibold text-gray-100 mb-1">Memory</h2>
        <p className="text-xs text-gray-500 mb-4">Search agent memory and knowledge base</p>
        <div className="relative">
          <svg className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search memory..."
            className="w-full bg-gray-800 text-gray-100 placeholder-gray-500 rounded-xl pl-10 pr-4 py-2.5 text-sm outline-none focus:ring-1 focus:ring-blue-500 transition-all"
          />
          {loading && (
            <div className="absolute right-3 top-1/2 -translate-y-1/2">
              <div className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
            </div>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto px-6 py-4">
        {error && (
          <div className="bg-red-900/20 border border-red-800 rounded-xl p-4 text-red-400 text-sm">
            {error}
          </div>
        )}

        {!error && results.length === 0 && !loading && (
          <div className="flex flex-col items-center justify-center h-full text-center">
            {query.trim() ? (
              <>
                <div className="w-16 h-16 rounded-2xl bg-gray-800 flex items-center justify-center mb-4">
                  <svg className="w-8 h-8 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9.172 16.172a4 4 0 015.656 0M9 10h.01M15 10h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                </div>
                <p className="text-gray-400 font-medium">No results found</p>
                <p className="text-gray-600 text-sm mt-1">Try a different search term</p>
              </>
            ) : (
              <>
                <div className="w-16 h-16 rounded-2xl bg-gray-800 flex items-center justify-center mb-4">
                  <svg className="w-8 h-8 text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 3H5a2 2 0 00-2 2v4m6-6h10a2 2 0 012 2v4M9 3v18m0 0h10a2 2 0 002-2V9M9 21H5a2 2 0 01-2-2V9m0 0h18" />
                  </svg>
                </div>
                <p className="text-gray-400 font-medium">Search memory</p>
                <p className="text-gray-600 text-sm mt-1">Enter a query to search the agent's memory</p>
              </>
            )}
          </div>
        )}

        {results.length > 0 && (
          <div className="space-y-3">
            <p className="text-xs text-gray-500 mb-3">{results.length} result{results.length !== 1 ? 's' : ''} found</p>
            {results.map((entry) => (
              <div
                key={entry.id}
                className="bg-gray-800 rounded-xl p-4 hover:bg-gray-750 transition-colors"
              >
                <div className="flex items-center gap-2 mb-2">
                  <span className={`text-xs font-medium px-2 py-0.5 rounded-full ${typeBadgeClass(entry.type)}`}>
                    {entry.type}
                  </span>
                  <span className="text-xs text-gray-600 font-mono">{entry.id.slice(0, 8)}...</span>
                </div>
                <p className="text-sm text-gray-200 leading-relaxed line-clamp-3">
                  {entry.content}
                </p>
                {Object.keys(entry.metadata).length > 0 && (
                  <div className="mt-3 pt-3 border-t border-gray-700">
                    <p className="text-xs text-gray-500 mb-1">Metadata</p>
                    <div className="flex flex-wrap gap-1">
                      {Object.entries(entry.metadata).slice(0, 4).map(([k, v]) => (
                        <span key={k} className="text-xs bg-gray-700 text-gray-400 px-2 py-0.5 rounded">
                          {k}: {String(v).slice(0, 20)}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
