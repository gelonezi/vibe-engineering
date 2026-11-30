// The Guide covers every skill, and names only real ones. Run: bash tests/app/run.sh
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, existsSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HELPERS, RULES, STEPS } from '../../app/public/guide.js'
import { SKILLS } from '../../app/public/skills.js'

const skills = join(fileURLToPath(new URL('.', import.meta.url)), '..', '..', 'skills')
const real = readdirSync(skills).filter(name => existsSync(join(skills, name, 'SKILL.md')))

test('every skill has an entry in the Guide', () => {
  const named = new Set([...STEPS, ...HELPERS].map(entry => entry.skill))
  assert.deepEqual(real.filter(skill => !named.has(skill)), [])
})

test('every entry of the Guide and the map names a real skill', () => {
  for (const entry of [...STEPS, ...HELPERS]) assert.ok(real.includes(entry.skill), `${entry.skill} is not a skill`)
  for (const skill of Object.keys(SKILLS)) assert.ok(real.includes(skill), `${skill} is not a skill`)
})

test('every step says what it picks up, writes, asks and where it ends', () => {
  const ids = new Set()
  for (const step of STEPS) {
    for (const field of ['label', 'moves', 'what', 'picks', 'writes', 'asks', 'ends', 'say']) assert.ok(step[field], `${step.id} has no ${field}`)
    assert.ok(!ids.has(step.id), `${step.id} twice`)
    ids.add(step.id)
  }
  assert.ok(RULES.length > 0)
})
