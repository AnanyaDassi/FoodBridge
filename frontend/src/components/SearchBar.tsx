/** Search box for the top bar. Not connected to anything yet. */
export default function SearchBar() {
  return (
    <div className="search">
      <svg
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <circle cx="11" cy="11" r="7" />
        <path d="m20 20-3.5-3.5" />
      </svg>
      <input type="search" placeholder="Search…" aria-label="Search" />
    </div>
  )
}
