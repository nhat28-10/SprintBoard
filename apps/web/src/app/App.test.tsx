import { renderToStaticMarkup } from 'react-dom/server'
import { expect, it } from 'vitest'
import App from './App'

it('renders the SprintBoard heading inside the main content', () => {
  const markup = renderToStaticMarkup(<App />)
  const main = markup.match(/<main\b[^>]*>([\s\S]*?)<\/main>/)?.[1]

  expect(main).toBeDefined()
  expect(main).toMatch(/<h1\b[^>]*>\s*SprintBoard\s*<\/h1>/)
})
