/** The Save button with its result beside it. Pass `saved` text to show it, or '' for nothing. */
export default function SaveRow({
  busy,
  saved,
  error,
}: {
  busy: boolean
  saved: string
  error: string
}) {
  return (
    <div className="save-row">
      <button type="submit" className="button primary" disabled={busy}>
        {busy ? 'Saving…' : 'Save changes'}
      </button>
      {saved && (
        <span className="saved" role="status">
          {saved}
        </span>
      )}
      {error && (
        <span className="error" role="alert">
          {error}
        </span>
      )}
    </div>
  )
}
