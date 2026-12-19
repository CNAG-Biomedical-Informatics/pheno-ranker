// A sandboxed frame cannot navigate back to its own blob URL with a fragment.
document.querySelectorAll('.report-nav a[href^="#"]').forEach(link => {
  link.addEventListener('click', event => {
    event.preventDefault()
    const section = document.getElementById(link.hash.slice(1))
    if (!section) return
    if (section instanceof HTMLDetailsElement) section.open = true
    section.scrollIntoView({block: 'start'})
  })
})
