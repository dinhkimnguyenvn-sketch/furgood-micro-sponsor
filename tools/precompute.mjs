import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { evaluatePet, pets } from '../src/model.js'

const { inputs, expected } = JSON.parse(readFileSync(0, 'utf8'))
for (const [index, input] of inputs.entries()) {
  const { probability } = evaluatePet(input)
  assert.ok(Math.abs(probability - expected[index]) < 1e-12, `LightGBM prediction mismatch at row ${index}`)
}

const catalog = pets.map(pet => {
  const { risk, basket } = evaluatePet(pet)
  return JSON.stringify({ ...pet, risk, basket })
})
writeFileSync(new URL('../src/pets.json', import.meta.url), '[\n  ' + catalog.join(',\n  ') + '\n]\n')
console.log(`Verified ${expected.length} LightGBM predictions and precomputed ${pets.length} care baskets.`)
