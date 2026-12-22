'use client'

// Last-resort boundary (root layout itself failed). Must render its own
// <html>/<body> and cannot rely on app CSS — inline styles only.
export default function GlobalError({ error, reset }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: 'system-ui, sans-serif', background: '#fff', color: '#111' }}>
        <main style={{ minHeight: '100dvh', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24, textAlign: 'center' }}>
          <h1 style={{ fontSize: 18, margin: 0 }}>Apex hit an error</h1>
          <p style={{ margin: 0, fontSize: 14, color: '#555', maxWidth: 340 }}>
            The app failed to load. Reloading usually fixes it — your saved progress is safe.
          </p>
          <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
            <button
              onClick={() => (reset ? reset() : window.location.reload())}
              style={{ borderRadius: 999, border: 'none', background: '#111', color: '#fff', padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
            >
              Try again
            </button>
            <button
              onClick={() => window.location.reload()}
              style={{ borderRadius: 999, border: '1px solid #ccc', background: '#fff', padding: '10px 20px', fontSize: 14, fontWeight: 700, cursor: 'pointer' }}
            >
              Reload app
            </button>
          </div>
        </main>
      </body>
    </html>
  )
}
