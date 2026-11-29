// The page's script. It must be a file of its own: the server forbids inline scripts.
const key = new URLSearchParams(location.search).get('key') || ''
// Keep the key out of the address bar and of the history once it is read.
history.replaceState(null, '', '/')

const said = document.getElementById('said')

const list = (id, rows) => {
  const element = document.getElementById(id)
  element.replaceChildren(
    ...rows.map(row => {
      const item = document.createElement('li')
      item.textContent = JSON.stringify(row)
      return item
    }),
  )
}

for (const button of document.querySelectorAll('button[data-step]')) {
  button.addEventListener('click', async () => {
    const response = await fetch('/press', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Page-Key': key },
      body: JSON.stringify({ stepId: button.dataset.step, itemId: button.dataset.item }),
    })
    said.textContent = response.ok ? `Sent ${(await response.json()).pressId}` : `Refused: ${response.status}`
  })
}

const poll = async () => {
  try {
    const response = await fetch(`/events?key=${encodeURIComponent(key)}`)
    if (response.ok) {
      const { turns, presses } = await response.json()
      list('turns', turns)
      list('presses', presses)
    }
  } catch {
    said.textContent = 'The server is gone.'
  }
}
setInterval(poll, 1000)
poll()
