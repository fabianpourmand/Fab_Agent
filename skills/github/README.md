# GitHub Skill

Provides GitHub repository, issue, and pull request management via the GitHub REST API.

## Configuration

Set the `GITHUB_TOKEN` environment variable to authenticate with the GitHub API.
Without a token, requests are made unauthenticated (subject to lower rate limits and no access to private repos).

```bash
export GITHUB_TOKEN=ghp_your_personal_access_token
```

The token requires these scopes depending on what you need:
- `repo` - Access private repositories
- `public_repo` - Access public repositories only
- `issues` - Read/write issues

## Actions

| Action | Description |
|---|---|
| `list_repos` | List repositories for a user or organization |
| `get_repo` | Get details of a specific repository |
| `list_issues` | List issues for a repository (excludes PRs) |
| `create_issue` | Create a new issue in a repository |
| `list_prs` | List pull requests for a repository |
| `get_file` | Get the decoded contents of a file from a repository |

## Parameters

### list_repos

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `owner` | string | yes | - | GitHub username or organization name |
| `type` | string | no | `all` | Repository type: `all`, `owner`, `member`, `public`, `private` |

### get_repo

| Parameter | Type | Required | Description |
|---|---|---|---|
| `owner` | string | yes | Repository owner |
| `repo` | string | yes | Repository name |

### list_issues

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `owner` | string | yes | - | Repository owner |
| `repo` | string | yes | - | Repository name |
| `state` | string | no | `open` | Issue state: `open`, `closed`, `all` |
| `limit` | number | no | `20` | Max number of issues to return |

### create_issue

| Parameter | Type | Required | Description |
|---|---|---|---|
| `owner` | string | yes | Repository owner |
| `repo` | string | yes | Repository name |
| `title` | string | yes | Issue title |
| `body` | string | no | Issue body (markdown supported) |
| `labels` | array | no | Array of label names to apply |

### list_prs

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `owner` | string | yes | - | Repository owner |
| `repo` | string | yes | - | Repository name |
| `state` | string | no | `open` | PR state: `open`, `closed`, `all` |

### get_file

| Parameter | Type | Required | Default | Description |
|---|---|---|---|---|
| `owner` | string | yes | - | Repository owner |
| `repo` | string | yes | - | Repository name |
| `path` | string | yes | - | File path within the repository |
| `ref` | string | no | `main` | Branch, tag, or commit SHA |

## Notes

- The entrypoint compiled output must be `github.skill.js` (compile from `github.skill.ts` with `tsc`).
- File contents returned by `get_file` are decoded from base64 and returned as a UTF-8 string.
- `list_issues` automatically filters out pull requests, which the GitHub API includes in the issues endpoint.
- Approval level is set to `2` (MEDIUM), requiring user confirmation before execution.
