import { writeGardenSnapshot } from './garden-snapshot'

const { GARDEN_NOTION_TOKEN, GARDEN_DATA_SOURCE_ID, GARDEN_PUBLISHED_URL } = process.env

const MESSAGES = {
  stale: '::warning::The garden could not be read. The last published garden is kept.',
  none: '::warning::The garden could not be read, and there is no published garden to keep.',
}

writeGardenSnapshot({
  env: { GARDEN_NOTION_TOKEN, GARDEN_DATA_SOURCE_ID },
  output: 'out',
  publishedUrl: GARDEN_PUBLISHED_URL?.replace(/\/$/, ''),
}).then((result) => {
  if (result !== 'fresh') console.info(MESSAGES[result])
}, (error: unknown) => {
  console.error('Could not write the garden snapshot.', error instanceof Error ? error.name : '')
  process.exitCode = 1
})
