const BASE_URL = 'https://api.github.com'

// ============================================================================
// Types
// ============================================================================

interface Repo {
  id: number
  name: string
  full_name: string
  description: string | null
  private: boolean
  html_url: string
  clone_url: string
  language: string | null
  stargazers_count: number
  forks_count: number
  open_issues_count: number
  default_branch: string
  created_at: string
  updated_at: string
  pushed_at: string
}

interface Issue {
  id: number
  number: number
  title: string
  state: string
  body: string | null
  html_url: string
  user: { login: string } | null
  labels: Array<{ name: string; color: string }>
  assignees: Array<{ login: string }>
  created_at: string
  updated_at: string
  closed_at: string | null
  pull_request?: unknown
}

interface PullRequest {
  id: number
  number: number
  title: string
  state: string
  body: string | null
  html_url: string
  user: { login: string } | null
  head: { ref: string; sha: string }
  base: { ref: string; sha: string }
  draft: boolean
  merged: boolean
  created_at: string
  updated_at: string
  closed_at: string | null
  merged_at: string | null
}

interface FileContent {
  name: string
  path: string
  sha: string
  size: number
  url: string
  html_url: string
  type: string
  encoding: string
  content: string
}

// ============================================================================
// HTTP helpers
// ============================================================================

function getHeaders(): Record<string, string> {
  const token = process.env.GITHUB_TOKEN
  const headers: Record<string, string> = {
    'Accept': 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'fab-agent/1.0.0',
  }
  if (token) {
    headers['Authorization'] = `Bearer ${token}`
  }
  return headers
}

async function githubFetch<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`${BASE_URL}${path}`, {
    ...options,
    headers: {
      ...getHeaders(),
      ...((options?.headers as Record<string, string>) ?? {}),
    },
  })

  if (!response.ok) {
    const error = await response.text()
    throw new Error(`GitHub API error ${response.status}: ${error}`)
  }

  return response.json() as Promise<T>
}

// ============================================================================
// Exported action handlers
// ============================================================================

export async function list_repos(params: {
  owner: string
  type?: string
}): Promise<{ repos: Repo[] }> {
  const type = params.type ?? 'all'
  const data = await githubFetch<Repo[]>(
    `/users/${encodeURIComponent(params.owner)}/repos?type=${encodeURIComponent(type)}&per_page=100&sort=updated`
  )

  return {
    repos: data.map((r) => ({
      id: r.id,
      name: r.name,
      full_name: r.full_name,
      description: r.description,
      private: r.private,
      html_url: r.html_url,
      clone_url: r.clone_url,
      language: r.language,
      stargazers_count: r.stargazers_count,
      forks_count: r.forks_count,
      open_issues_count: r.open_issues_count,
      default_branch: r.default_branch,
      created_at: r.created_at,
      updated_at: r.updated_at,
      pushed_at: r.pushed_at,
    })),
  }
}

export async function get_repo(params: {
  owner: string
  repo: string
}): Promise<{ repo: Repo }> {
  const data = await githubFetch<Repo>(
    `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}`
  )

  return {
    repo: {
      id: data.id,
      name: data.name,
      full_name: data.full_name,
      description: data.description,
      private: data.private,
      html_url: data.html_url,
      clone_url: data.clone_url,
      language: data.language,
      stargazers_count: data.stargazers_count,
      forks_count: data.forks_count,
      open_issues_count: data.open_issues_count,
      default_branch: data.default_branch,
      created_at: data.created_at,
      updated_at: data.updated_at,
      pushed_at: data.pushed_at,
    },
  }
}

export async function list_issues(params: {
  owner: string
  repo: string
  state?: string
  limit?: number
}): Promise<{ issues: Omit<Issue, 'pull_request'>[]; total: number }> {
  const state = params.state ?? 'open'
  const limit = params.limit ?? 20
  const perPage = Math.min(limit, 100)

  const data = await githubFetch<Issue[]>(
    `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/issues?state=${encodeURIComponent(state)}&per_page=${perPage}&sort=updated`
  )

  // Filter out pull requests (GitHub issues endpoint returns PRs too)
  const issues = data
    .filter((i) => !i.pull_request)
    .slice(0, limit)
    .map((i) => ({
      id: i.id,
      number: i.number,
      title: i.title,
      state: i.state,
      body: i.body,
      html_url: i.html_url,
      user: i.user ? { login: i.user.login } : null,
      labels: i.labels.map((l) => ({ name: l.name, color: l.color })),
      assignees: i.assignees.map((a) => ({ login: a.login })),
      created_at: i.created_at,
      updated_at: i.updated_at,
      closed_at: i.closed_at,
    }))

  return { issues, total: issues.length }
}

export async function create_issue(params: {
  owner: string
  repo: string
  title: string
  body?: string
  labels?: string[]
}): Promise<{ issue: Omit<Issue, 'pull_request'> }> {
  const payload: Record<string, unknown> = {
    title: params.title,
  }
  if (params.body !== undefined) payload['body'] = params.body
  if (params.labels !== undefined) payload['labels'] = params.labels

  const data = await githubFetch<Issue>(
    `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/issues`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    }
  )

  return {
    issue: {
      id: data.id,
      number: data.number,
      title: data.title,
      state: data.state,
      body: data.body,
      html_url: data.html_url,
      user: data.user ? { login: data.user.login } : null,
      labels: data.labels.map((l) => ({ name: l.name, color: l.color })),
      assignees: data.assignees.map((a) => ({ login: a.login })),
      created_at: data.created_at,
      updated_at: data.updated_at,
      closed_at: data.closed_at,
    },
  }
}

export async function list_prs(params: {
  owner: string
  repo: string
  state?: string
}): Promise<{ prs: PullRequest[]; total: number }> {
  const state = params.state ?? 'open'

  const data = await githubFetch<PullRequest[]>(
    `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/pulls?state=${encodeURIComponent(state)}&per_page=50&sort=updated`
  )

  const prs = data.map((pr) => ({
    id: pr.id,
    number: pr.number,
    title: pr.title,
    state: pr.state,
    body: pr.body,
    html_url: pr.html_url,
    user: pr.user ? { login: pr.user.login } : null,
    head: { ref: pr.head.ref, sha: pr.head.sha },
    base: { ref: pr.base.ref, sha: pr.base.sha },
    draft: pr.draft,
    merged: pr.merged,
    created_at: pr.created_at,
    updated_at: pr.updated_at,
    closed_at: pr.closed_at,
    merged_at: pr.merged_at,
  }))

  return { prs, total: prs.length }
}

export async function get_file(params: {
  owner: string
  repo: string
  path: string
  ref?: string
}): Promise<{ name: string; path: string; sha: string; size: number; content: string; encoding: string; html_url: string }> {
  const ref = params.ref ?? 'main'

  const data = await githubFetch<FileContent>(
    `/repos/${encodeURIComponent(params.owner)}/${encodeURIComponent(params.repo)}/contents/${params.path}?ref=${encodeURIComponent(ref)}`
  )

  const decodedContent =
    data.encoding === 'base64'
      ? Buffer.from(data.content.replace(/\n/g, ''), 'base64').toString('utf-8')
      : data.content

  return {
    name: data.name,
    path: data.path,
    sha: data.sha,
    size: data.size,
    content: decodedContent,
    encoding: 'utf-8',
    html_url: data.html_url,
  }
}
