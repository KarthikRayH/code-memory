# Code Memory

This branch contains the full-stack web app. The [Python CLI guide](CLI.md) covers the standalone command-line tool.

Ask questions about a GitHub repository, inspect the cited code, review recent commits and trace files that import a module. The React 19 client uses Astryx 0.7.28 with its neutral theme. The Node API and MCP server use MongoDB, Tree-sitter and Gemini. Redis and BullMQ handle background indexing.

## Try the interface

With a recent Node 22 installation, run these commands from the project root.

```sh
cd frontend/frontend
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). On a fresh tab, **Demo mode** uses four synthetic examples. Choose a suggested question, open **Impact** beside a source, then explore **Changes**. The sample answers, counts, paths, dependencies and commits are illustrative. The demo does not clone repositories or call Gemini.

## Connect to the backend

1. Copy `backend/.env.example` to `backend/.env` if the file does not already exist. Set `MONGO_URI` with a database name, `GEMINI_API_KEY` and a separate, private `API_KEY`. Use a MongoDB Atlas cluster with vector and text search for hybrid search. A regular MongoDB installation uses the in-process fallback when those indexes are unavailable.
2. Run `docker compose up --build` from the project root for the API, frontend, worker and Redis. Stop any local dev servers using ports 5173 or 8000 first. The database URI must be reachable from inside the containers.
3. Open the client and choose **Connect API**. Enter the Code Memory `API_KEY`. The Gemini credential stays on the server. A successful connection stores the service key in the current tab's session storage. **Disconnect** removes it. Recent questions in the sidebar live in memory. The backend separately stores query logs and feedback in MongoDB.
4. Choose **Add repository** and enter a public repository root such as `https://github.com/owner/repo`. Only index code you can share with the configured Gemini service. Indexing and answers can send code snippets, questions and commit details to that service. **Re-sync** processes changes to the selected repository.

### Run locally without Docker

Install Git and run MongoDB or configure a remote database. Start the client as above. In a second terminal, run the following from the project root.

```sh
cd backend
npm ci
npm run dev
```

The frontend proxies `/health` and `/api` to port 8000. For background jobs, start Redis and run `npm run worker` in another terminal inside `backend/`. Without Redis or a worker, choose **Run inline** in the indexing dialog. Keep the request open while it runs.

## Use the workspace

- **Ask** supports Enter to send, Shift + Enter for a new line and / to focus the composer. Choose a maximum source count when connected. Expand an indexed citation to inspect the excerpt, open its GitHub line range, or trace the file. An older citation can expire when the file is re-indexed.
- **Changes** lists recent commits. Expand one to see changed files and line totals. Enter a question to retrieve related commits and an explanation.
- **Impact** searches indexed paths and follows relative JavaScript and TypeScript imports. It shows direct importers and the next links in the chain. Path aliases, runtime references and deleted files can be absent. Select a dependent to trace it in turn.
- **Cmd/Ctrl + K** filters repositories. Escape closes the search or dialog. The theme button switches between light and dark.

## Checks and other commands

| Where | Command | Purpose |
| --- | --- | --- |
| frontend/frontend | `npm test` | Check sample navigation, key handling and API requests |
| frontend/frontend | `npm run lint` and `npm run build` | Check source and build the production client |
| backend | `npm test` | Check import traversal, authenticated file search and scoped source retrieval using test doubles |
| backend | `npm run mcp` | Start the stdio server for search_code, explain_file, find_usages and recent_changes |
| backend | `npm run eval -- <repoId>` | Evaluate retrieval on an indexed repository |

The authenticated client uses `GET /api/repos/:id/files?q=...` for up to 12 matching paths and `GET /api/repos/:id/chunks/:chunkId` for the indexed text and line range. Both use the same x-api-key header as the existing repository routes.
