# Agentic Chat frontend

Next.js UI for the FastAPI backend in `../Backend`.

```bash
# terminal 1 (from Backend/)
uv run main.py          # http://127.0.0.1:8080

# terminal 2 (from Frontend/)
npm install
npm run dev             # http://localhost:3000
```

The backend URL is set by `NEXT_PUBLIC_API_URL` (see `.env.example`; copy it to `.env.local`).
The backend's CORS settings only allow port 3000.
