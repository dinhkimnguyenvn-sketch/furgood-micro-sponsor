import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { evaluatePet, pets } from '../src/model.js'

if (!process.argv.includes('--catalog-only')) {
  const { inputs, expected } = JSON.parse(readFileSync(0, 'utf8'))
  assert.equal(inputs.length, expected.length)
  for (const [index, input] of inputs.entries()) {
    const { probability } = evaluatePet(input)
    assert.ok(Math.abs(probability - expected[index]) < 1e-12, `LightGBM prediction mismatch at row ${index}`)
  }
  console.log(`Verified ${expected.length} LightGBM predictions.`)
}

const catalog = pets.map(pet => {
  const { risk, basket, fosterReason } = evaluatePet(pet)
  return JSON.stringify({ ...pet, risk, basket, fosterReason })
})
writeFileSync(new URL('../src/pets.json', import.meta.url), '[\n  ' + catalog.join(',\n  ') + '\n]\n')
console.log(`Precomputed ${pets.length} care baskets.`)
